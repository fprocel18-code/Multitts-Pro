import WebSocket from "ws";
import crypto from "crypto";
import { execSync } from "child_process";

// Cache for DRM token to avoid re-running python sub-process unnecessarily
let cachedToken: string | null = null;
let tokenExpiresAt = 0;

const PYTHON_TOKEN_SCRIPT = `
import struct, secrets
from datetime import datetime as dt, timezone as tz
TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
WIN_EPOCH = 11644473600
S_TO_NS = 1e9
_SHA256_INITIAL = (0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19)
_SHA256_STATE = (0xFD9FBEA2, 0x91243CE7, 0xBE499094, 0xCD2E1E0A, 0x6C006F49, 0x04BD35AB, 0xFEB0A7E4, 0x03EFFBD2)
_SHA256_SCHEDULE = (0xEB24BF9E, 0x1558691F, 0xA0C09EE2, 0x0CFA32BA, 0xA622EE8C, 0xD1DD9491, 0xC0DD25A0, 0xF9E70AB6, 0xF0C31573, 0x7058CE4E, 0x7188E606, 0x00E5AB33, 0xD258B060, 0x72766564)
_SHA256_ROUND_CONSTANTS = (0x428A2F98, 0x71374491, 0xB5C0FBCF, 0xE9B5DBA5, 0x3956C25B, 0x59F111F1, 0x923F82A4, 0xAB1C5ED5, 0xD807AA98, 0x12835B01, 0x243185BE, 0x550C7DC3, 0x72BE5D74, 0x80DEB1FE, 0x9BDC06A7, 0xC19BF174, 0xE49B69C1, 0xEFBE4786, 0x0FC19DC6, 0x240CA1CC, 0x2DE92C6F, 0x4A7484AA, 0x5CB0A9DC, 0x76F988DA, 0x983E5152, 0xA831C66D, 0xB00327C8, 0xBF597FC7, 0xC6E00BF3, 0xD5A79147, 0x06CA6351, 0x14292967, 0x27B70A85, 0x2E1B2138, 0x4D2C6DFC, 0x53380D13, 0x650A7354, 0x766A0ABB, 0x81C2C92E, 0x92722C85, 0xA2BFE8A1, 0xA81A664B, 0xC24B8B70, 0xC76C51A3, 0xD192E819, 0xD6990624, 0xF40E3585, 0x106AA070, 0x19A4C116, 0x1E376C08, 0x2748774C, 0x34B0BCB5, 0x391C0CB3, 0x4ED8AA4A, 0x5B9CCA4F, 0x682E6FF3, 0x748F82EE, 0x78A5636F, 0x84C87814, 0x8CC70208, 0x90BEFFFA, 0xA4506CEB, 0xBEF9A3F7, 0xC67178F2)
_SHA256_ADJUSTMENT = 0xC9DC06A7
_SHA256_BLOCK_CONSTANTS = (_SHA256_ROUND_CONSTANTS[:14] + (_SHA256_ADJUSTMENT,) + _SHA256_ROUND_CONSTANTS[15:])
_SHA256_SIGMA0_ADJUSTMENT = 0x059C0B80
_SHA256_SIGMA1_ADJUSTMENT = 0x000B92C0
_CS64_COEFFICIENTS = ((0xE82E91B1, 0xB32700D0), (0x44DE24C6, 0x88DFF51D), (0x3BEB65BC, 0x29514038), (0xC89C5933, 0xB328CBDF), (0x8D1EC211, 0xD405B4D5), (0x314EF5D5, 0x26E55F3C), (0xE92491B1, 0x607801C6), (0xF0A5B9D5, 0x82B2C1FB), (0x06064CF3, 0xFA51A3DA), (0xDA79FA60, 0x207CC464), (0xBED20560, 0x3C3C74F3), (0x89F9C9F8, 0xD2D14B61), (0x35FA38C6, 0xBB04A2C1), (0xCB49E3C6, 0xC5626167))
_CS64_FACTOR = 0x82893933
_CS64_ADJUSTMENT0 = 0xF2F90B1A
_CS64_ADJUSTMENT1 = 0x0B1A0000
_U32_MASK = 0xFFFFFFFF
def _rol16(v): return ((v << 16) | (v >> 16)) & _U32_MASK
def _words_le4_even(data):
    p = data + b"\\x00" * ((-len(data)) % 4)
    if not p: return []
    w = list(struct.unpack(f"<{len(p) // 4}I", p))
    if len(w) % 2: w.append(0)
    return w
def _sigma0(v): return ((v >> 7) ^ (v << 25) ^ (v >> 18) ^ (v << 14) ^ (v >> 3)) & _U32_MASK
def _sigma1(v): return ((v >> 17) ^ (v << 15) ^ (v >> 19) ^ (v << 13) ^ (v >> 10)) & _U32_MASK
def _sha256_rounds(state, words, first_round=0):
    a, b, c, d, e, f, g, h = state
    mask = _U32_MASK
    constants = _SHA256_BLOCK_CONSTANTS if first_round == 14 else _SHA256_ROUND_CONSTANTS
    aligned = min(64, ((first_round + 7) // 8) * 8)
    for i in range(first_round, aligned):
        re, ra = e * 0x100000001, a * 0x100000001
        t1 = (h + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (g ^ (e & (f ^ g))) + constants[i] + words[i])
        t2 = ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((a & b) | (c & (a | b)))
        a, b, c, d, e, f, g, h = (t1 + t2) & mask, a, b, c, (d + t1) & mask, e, f, g
    for i in range(aligned, 64, 8):
        re, ra = e * 0x100000001, a * 0x100000001
        t1 = (h + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (g ^ (e & (f ^ g))) + constants[i] + words[i])
        d, h = (d + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((a & b) | (c & (a | b)))) & mask
        re, ra = d * 0x100000001, h * 0x100000001
        t1 = (g + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (f ^ (d & (e ^ f))) + constants[i+1] + words[i+1])
        c, g = (c + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((h & a) | (b & (h | a)))) & mask
        re, ra = c * 0x100000001, g * 0x100000001
        t1 = (f + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (e ^ (c & (d ^ e))) + constants[i+2] + words[i+2])
        b, f = (b + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((g & h) | (a & (g | h)))) & mask
        re, ra = b * 0x100000001, f * 0x100000001
        t1 = (e + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (d ^ (b & (c ^ d))) + constants[i+3] + words[i+3])
        a, e = (a + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((f & g) | (h & (f | g)))) & mask
        re, ra = a * 0x100000001, e * 0x100000001
        t1 = (d + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (c ^ (a & (b ^ c))) + constants[i+4] + words[i+4])
        h, d = (h + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((e & f) | (g & (e | f)))) & mask
        re, ra = h * 0x100000001, d * 0x100000001
        t1 = (c + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (b ^ (h & (a ^ b))) + constants[i+5] + words[i+5])
        g, c = (g + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((d & e) | (f & (d | e)))) & mask
        re, ra = g * 0x100000001, c * 0x100000001
        t1 = (b + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (a ^ (g & (h ^ a))) + constants[i+6] + words[i+6])
        f, b = (f + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((c & d) | (e & (c | d)))) & mask
        re, ra = f * 0x100000001, b * 0x100000001
        t1 = (a + ((re >> 6) ^ (re >> 11) ^ (re >> 25)) + (h ^ (f & (g ^ h))) + constants[i+7] + words[i+7])
        e, a = (e + t1) & mask, (t1 + ((ra >> 2) ^ (ra >> 13) ^ (ra >> 22)) + ((b & c) | (d & (b | c)))) & mask
    return a, b, c, d, e, f, g, h
def _expand(w, start=16):
    m = _U32_MASK
    for i in range(start, 64):
        x, y = w[i-2], w[i-15]
        s1 = (x >> 17) ^ (x << 15) ^ (x >> 19) ^ (x << 13) ^ (x >> 10)
        s0 = (y >> 7) ^ (y << 25) ^ (y >> 18) ^ (y << 14) ^ (y >> 3)
        w.append((s1 + w[i-7] + s0 + w[i-16]) & m)
def _sha256_init(data):
    m = _U32_MASK
    w = [0]*14 + [int.from_bytes(data[:3], "big")] + [int.from_bytes(data[3:7], "big")]
    for i in range(16, 30):
        v = _SHA256_SCHEDULE[i-16]
        if i-2 >= 14: v += ((_sigma1(w[i-2]) ^ _SHA256_SIGMA1_ADJUSTMENT) if i==16 else _sigma1(w[i-2]))
        if i-7 >= 14: v += w[i-7]
        if i-15 >= 14: v += ((_sigma0(w[i-15]) ^ _SHA256_SIGMA0_ADJUSTMENT) if i==29 else _sigma0(w[i-15]))
        w.append(v & m)
    w.append((_sigma1(w[28]) + w[23] + _sigma0(w[15]) + w[14] + _SHA256_ADJUSTMENT - _SHA256_ROUND_CONSTANTS[14]) & m)
    _expand(w, 31)
    work = _sha256_rounds(_SHA256_STATE, w, 14)
    return tuple((x + y) & m for x, y in zip(_SHA256_INITIAL, work))
def _sha256_digest(data):
    m = _U32_MASK
    length = 57 + len(data)
    padded = data[7:] + b"\\x80" + b"\\x00" * ((55 - length) % 64) + struct.pack(">Q", length * 8)
    state = _sha256_init(data[:7])
    for off in range(0, len(padded), 64):
        w = list(struct.unpack(">16I", padded[off : off+64]))
        _expand(w)
        work = _sha256_rounds(state, w)
        state = tuple((x + y) & m for x, y in zip(state, work))
    return struct.pack(">8I", *state)
def _cs64_digest(data, digest):
    m = _U32_MASK
    ka, kb = struct.unpack_from("<II", digest)
    ka |= 1; kb |= 1
    fac = ((ka * _CS64_FACTOR) & m, (kb * _CS64_FACTOR) & m)
    terms = [(c * fac[i % 2]) & m for i, (c, _) in enumerate(_CS64_COEFFICIENTS)]
    offsets = [o for _, o in _CS64_COEFFICIENTS]
    for i, w in enumerate(_words_le4_even(b"\\x00" + data)):
        term = w * (ka if i % 2 == 0 else kb)
        offset = _rol16(w) * (0xEF0569FB if i % 2 == 0 else 0xC31713DB)
        if i == 0:
            term += _CS64_ADJUSTMENT0 * fac[0]
            offset += _CS64_ADJUSTMENT1
        terms.append(term & m)
        offsets.append(offset & m)
    sa = sl = state = acc = 0
    for i in range(0, len(terms), 2):
        x, y = terms[i], terms[i+1]
        t = _rol16((offsets[i] + x) & m)
        q = (t * 0x76F50F34) & m
        sa += (_rol16(q) * 0xC3EFEA97 + q) & m
        t = _rol16((offsets[i+1] + y) & m)
        q = (t * 0x1881CE3C) & m
        sl = (_rol16(q) * 0x35BD1EC9 + q) & m
        sa = (sa + sl) & m
        state = (state * ka + x) & m
        state = (_rol16(state) * 0xCF98B111) & m
        state = (_rol16(state) * 0x87085B9F) & m
        state = (_rol16(state) * 0x12CEB96D) & m
        state = (_rol16(state) * 0x257E1D83) & m
        acc += state
        t = (state * kb + y) & m
        t = (_rol16(t) * 0xA27416F5) & m
        t = (_rol16(t) * 0xD38396FF) & m
        state = (_rol16((_rol16(t) * 0x7C932B89) & m) * 0xBFA49F69) & m
        acc = (acc + state) & m
    return sl ^ state, sa ^ acc
ticks = dt.now(tz.utc).timestamp() + WIN_EPOCH
ticks -= ticks % 300
ticks *= S_TO_NS / 100
str_to_hash = f"{ticks:.0f}{TRUSTED_CLIENT_TOKEN}".encode("ascii")
dig = _sha256_digest(str_to_hash)
cs64 = struct.pack("<II", *_cs64_digest(str_to_hash, dig)).hex().upper()
print(f"{cs64}-{dig.hex().upper()}")
`;

export function getSecMsGecToken(): string {
  const now = Date.now();
  if (cachedToken && now < tokenExpiresAt) {
    return cachedToken;
  }
  try {
    cachedToken = execSync("python3", { input: PYTHON_TOKEN_SCRIPT, timeout: 5000 }).toString().trim();
    tokenExpiresAt = now + 4 * 60 * 1000; // cache for 4 minutes
    return cachedToken;
  } catch (err) {
    console.error("Error computing Sec-MS-GEC v2 token:", err);
    if (cachedToken) return cachedToken;
    throw err;
  }
}

export interface SynthesizeOptions {
  text: string;
  voice: string;
  rate?: string;
  pitch?: string;
  timeoutMs?: number;
}

const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const CHROMIUM_MAJOR_VERSION = "143";
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";

interface ActiveTurn {
  reqId: string;
  chunks: Buffer[];
  resolve: (buf: Buffer) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class WarmEdgeSocket {
  private ws: WebSocket | null = null;
  private connectingPromise: Promise<void> | null = null;
  private activeTurn: ActiveTurn | null = null;
  private idleTimeoutTimer: NodeJS.Timeout | null = null;
  public isBusy = false;
  private createdAt = 0;

  private resetIdleTimer() {
    if (this.idleTimeoutTimer) clearTimeout(this.idleTimeoutTimer);
    // Keep connection alive for 50 seconds of inactivity before gracefully closing
    this.idleTimeoutTimer = setTimeout(() => {
      if (!this.isBusy) {
        this.close();
      }
    }, 50000);
  }

  public isAlive(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public close() {
    if (this.idleTimeoutTimer) {
      clearTimeout(this.idleTimeoutTimer);
      this.idleTimeoutTimer = null;
    }
    if (this.activeTurn) {
      clearTimeout(this.activeTurn.timer);
      this.activeTurn.reject(new Error("Socket cerrado mientras se sintetizaba"));
      this.activeTurn = null;
    }
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close();
        }
      } catch (_) {}
      this.ws = null;
    }
    this.connectingPromise = null;
    this.isBusy = false;
  }

  public async connect(): Promise<void> {
    if (this.isAlive()) return;
    if (this.connectingPromise) return this.connectingPromise;

    this.connectingPromise = new Promise<void>((resolve, reject) => {
      try {
        const token = getSecMsGecToken();
        const connId = crypto.randomUUID().replace(/-/g, "");
        const muid = crypto.randomBytes(16).toString("hex").toUpperCase();

        const url = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${token}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

        const headers = {
          Pragma: "no-cache",
          "Cache-Control": "no-cache",
          Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
          "Sec-WebSocket-Version": "13",
          "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR_VERSION}.0.0.0`,
          "Accept-Encoding": "gzip, deflate, br, zstd",
          "Accept-Language": "en-US,en;q=0.9",
          Cookie: `muid=${muid};`,
        };

        const ws = new WebSocket(url, { headers });
        this.ws = ws;
        this.createdAt = Date.now();

        const connectTimeout = setTimeout(() => {
          this.close();
          reject(new Error("Timeout conectando con Microsoft Edge TTS"));
        }, 12000);

        ws.on("open", () => {
          clearTimeout(connectTimeout);
          const now = new Date().toUTCString();
          const configMsg = `X-Timestamp:${now}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;
          ws.send(configMsg);
          this.resetIdleTimer();
          resolve();
        });

        ws.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
          if (!this.activeTurn) return;

          if (isBinary) {
            const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
            if (buf.length >= 2) {
              const headerLen = buf.readUInt16BE(0);
              if (buf.length > 2 + headerLen) {
                const audioPiece = buf.subarray(2 + headerLen);
                this.activeTurn.chunks.push(audioPiece);
              }
            }
          } else {
            const str = data.toString();
            if (str.includes("Path:turn.end") && str.includes(`X-RequestId:${this.activeTurn.reqId}`)) {
              const turn = this.activeTurn;
              this.activeTurn = null;
              clearTimeout(turn.timer);
              const combined = Buffer.concat(turn.chunks);
              this.isBusy = false;
              this.resetIdleTimer();
              turn.resolve(combined);
            }
          }
        });

        ws.on("error", (err) => {
          if (this.activeTurn) {
            const turn = this.activeTurn;
            this.activeTurn = null;
            clearTimeout(turn.timer);
            this.isBusy = false;
            turn.reject(new Error(`Edge TTS WebSocket error: ${err.message}`));
          }
          this.close();
        });

        ws.on("close", (code, reason) => {
          if (this.activeTurn) {
            const turn = this.activeTurn;
            this.activeTurn = null;
            clearTimeout(turn.timer);
            this.isBusy = false;
            if (turn.chunks.length > 0) {
              turn.resolve(Buffer.concat(turn.chunks));
            } else {
              turn.reject(new Error(`WebSocket cerrado prematuramente (código: ${code}, motivo: ${reason?.toString()})`));
            }
          }
          this.close();
        });

      } catch (err) {
        this.close();
        reject(err);
      }
    }).finally(() => {
      this.connectingPromise = null;
    });

    return this.connectingPromise;
  }

  public async synthesize(text: string, voice: string, rate: string, pitch: string, timeoutMs: number): Promise<Buffer> {
    // If connection is older than 8 minutes, refresh it to avoid token expiry
    if (this.isAlive() && Date.now() - this.createdAt > 8 * 60 * 1000) {
      this.close();
    }

    if (!this.isAlive()) {
      await this.connect();
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("No hay conexión activa con Edge TTS");
    }

    if (this.idleTimeoutTimer) clearTimeout(this.idleTimeoutTimer);
    this.isBusy = true;

    return new Promise<Buffer>((resolve, reject) => {
      const reqId = crypto.randomUUID().replace(/-/g, "");
      const timer = setTimeout(() => {
        if (this.activeTurn && this.activeTurn.reqId === reqId) {
          this.activeTurn = null;
          this.isBusy = false;
          this.close();
          reject(new Error("Timeout esperando respuesta de audio de Edge TTS"));
        }
      }, timeoutMs);

      this.activeTurn = {
        reqId,
        chunks: [],
        resolve,
        reject,
        timer,
      };

      const now = new Date().toUTCString();
      const safeText = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");

      const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><voice name="${voice}"><prosody pitch="${pitch}" rate="${rate}" volume="+0%">${safeText}</prosody></voice></speak>`;
      const ssmlMsg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${now}Z\r\nPath:ssml\r\n\r\n${ssml}`;
      this.ws?.send(ssmlMsg);
    });
  }
}

// Warm Pool maintaining 4 persistent parallel sessions (calibrated for ~228 req/min without IP throttling)
class EdgeTtsPool {
  private sockets: WarmEdgeSocket[] = [
    new WarmEdgeSocket(),
    new WarmEdgeSocket(),
    new WarmEdgeSocket(),
    new WarmEdgeSocket(),
  ];
  private waitQueue: Array<() => void> = [];
  private lastConnectTime = 0;

  private async getAvailableSocket(): Promise<WarmEdgeSocket> {
    // 1. Prefer an already open & warm idle socket
    for (const s of this.sockets) {
      if (!s.isBusy && s.isAlive()) {
        s.isBusy = true;
        return s;
      }
    }
    // 2. Otherwise take any free socket and stagger initial handshake slightly
    for (const s of this.sockets) {
      if (!s.isBusy) {
        s.isBusy = true;
        const now = Date.now();
        const sinceLast = now - this.lastConnectTime;
        if (sinceLast < 50) {
          await new Promise((r) => setTimeout(r, 50 - sinceLast));
        }
        this.lastConnectTime = Date.now();
        return s;
      }
    }
    // 3. Wait for a socket to finish its current turn
    await new Promise<void>((resolve) => this.waitQueue.push(resolve));
    return this.getAvailableSocket();
  }

  private releaseSocket(sock: WarmEdgeSocket) {
    sock.isBusy = false;
    if (this.waitQueue.length > 0) {
      const next = this.waitQueue.shift();
      if (next) next();
    }
  }

  public async synthesize(opts: SynthesizeOptions): Promise<Buffer> {
    const timeout = opts.timeoutMs || 35000;
    const sock = await this.getAvailableSocket();
    try {
      return await sock.synthesize(
        opts.text,
        opts.voice,
        opts.rate || "+0%",
        opts.pitch || "+0Hz",
        timeout
      );
    } catch (err: any) {
      sock.close();
      console.warn("[Edge TTS Pool] Reconectando sesión tras error:", err?.message || err);
      // Wait briefly before reopening to respect WAF cooldown, reusing the same slot
      await new Promise((r) => setTimeout(r, 120));
      return await sock.synthesize(
        opts.text,
        opts.voice,
        opts.rate || "+0%",
        opts.pitch || "+0Hz",
        timeout
      );
    } finally {
      this.releaseSocket(sock);
    }
  }
}

const edgeTtsPool = new EdgeTtsPool();

export async function synthesizeEdgeTTSNative(opts: SynthesizeOptions): Promise<Buffer> {
  return await edgeTtsPool.synthesize(opts);
}
