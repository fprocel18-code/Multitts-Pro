import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import { execFile, spawn } from "child_process";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { synthesizeEdgeTTSNative } from "./src/server/edgeTtsNative";


// Clean list of verified, working Spanish Neural voices from Edge TTS
const RAW_VOICES = [
  { code: "es-AR-ElenaNeural", name: "Argentina - Elena" },
  { code: "es-AR-TomasNeural", name: "Argentina - Tomas" },
  { code: "es-BO-SofiaNeural", name: "Bolivia - Sofia" },
  { code: "es-BO-MarceloNeural", name: "Bolivia - Marcelo" },
  { code: "es-CL-CatalinaNeural", name: "Chile - Catalina" },
  { code: "es-CL-LorenzoNeural", name: "Chile - Lorenzo" },
  { code: "es-CO-SalomeNeural", name: "Colombia - Salome" },
  { code: "es-CO-GonzaloNeural", name: "Colombia - Gonzalo" },
  { code: "es-CR-MariaNeural", name: "Costa Rica - Maria" },
  { code: "es-CR-JuanNeural", name: "Costa Rica - Juan" },
  { code: "es-CU-BelkysNeural", name: "Cuba - Belkys" },
  { code: "es-CU-ManuelNeural", name: "Cuba - Manuel" },
  { code: "es-DO-RamonaNeural", name: "Rep. Dominicana - Ramona" },
  { code: "es-DO-EmilioNeural", name: "Rep. Dominicana - Emilio" },
  { code: "es-EC-AndreaNeural", name: "Ecuador - Andrea" },
  { code: "es-EC-LuisNeural", name: "Ecuador - Luis" },
  { code: "es-ES-ElviraNeural", name: "España - Elvira" },
  { code: "es-ES-AlvaroNeural", name: "España - Alvaro" },
  { code: "es-ES-XimenaNeural", name: "España - Ximena" },
  { code: "es-GQ-TeresaNeural", name: "Guinea Ecuat. - Teresa" },
  { code: "es-GQ-JavierNeural", name: "Guinea Ecuat. - Javier" },
  { code: "es-GT-MartaNeural", name: "Guatemala - Marta" },
  { code: "es-GT-AndresNeural", name: "Guatemala - Andres" },
  { code: "es-HN-KarlaNeural", name: "Honduras - Karla" },
  { code: "es-HN-CarlosNeural", name: "Honduras - Carlos" },
  { code: "es-MX-DaliaNeural", name: "México - Dalia" },
  { code: "es-MX-JorgeNeural", name: "México - Jorge" },
  { code: "es-NI-YolandaNeural", name: "Nicaragua - Yolanda" },
  { code: "es-NI-FedericoNeural", name: "Nicaragua - Federico" },
  { code: "es-PA-MargaritaNeural", name: "Panamá - Margarita" },
  { code: "es-PA-RobertoNeural", name: "Panamá - Roberto" },
  { code: "es-PE-CamilaNeural", name: "Perú - Camila" },
  { code: "es-PE-AlexNeural", name: "Perú - Alex" },
  { code: "es-PR-KarinaNeural", name: "Puerto Rico - Karina" },
  { code: "es-PR-VictorNeural", name: "Puerto Rico - Víctor" },
  { code: "es-PY-TaniaNeural", name: "Paraguay - Tania" },
  { code: "es-PY-MarioNeural", name: "Paraguay - Mario" },
  { code: "es-SV-LorenaNeural", name: "El Salvador - Lorena" },
  { code: "es-SV-RodrigoNeural", name: "El Salvador - Rodrigo" },
  { code: "es-US-PalomaNeural", name: "EE.UU. - Paloma" },
  { code: "es-US-AlonsoNeural", name: "EE.UU. - Alonso" },
  { code: "es-UY-ValentinaNeural", name: "Uruguay - Valentina" },
  { code: "es-UY-MateoNeural", name: "Uruguay - Mateo" },
  { code: "es-VE-PaolaNeural", name: "Venezuela - Paola" },
  { code: "es-VE-SebastianNeural", name: "Venezuela - Sebastián" }
];

// Helper to extract voice metadata
function getVoiceMetadata(code: string, fullName: string) {
  const parts = fullName.split(" - ");
  const country = parts[0]?.trim() || "España";
  const name = parts[1]?.trim() || code;

  // Classify gender based on name list
  const maleNames = [
    "tomas", "marcelo", "lorenzo", "gonzalo", "juan", "manuel", "emilio", "luis", 
    "alvaro", "arnau", "dario", "elias", "nil", "saul", "teo", "pablo", "javier", 
    "andres", "carlos", "jorge", "cecilio", "gerardo", "liberto", "luciano", 
    "pelayo", "yago", "raul", "federico", "roberto", "alex", "victor", "mario", 
    "rodrigo", "alonso", "mateo", "sebastian"
  ];
  const lowerName = name.toLowerCase();
  const gender = maleNames.some(m => lowerName.includes(m)) ? "male" : "female";
  
  // Extract locale from code
  const localeMatch = code.match(/^([a-z]{2}-[A-Z]{2})/);
  const locale = localeMatch ? localeMatch[1] : "es-ES";

  return {
    code,
    name,
    country,
    gender,
    locale,
    fullName
  };
}

const ENRICHED_VOICES = RAW_VOICES.map(v => getVoiceMetadata(v.code, v.name));

// Server-side in-memory audio cache for TTS fragments
const ttsCache = new Map<string, Buffer>();
const MAX_TTS_CACHE_SIZE = 500;

function getTtsCacheKey(text: string, voice: string, rateStr: string, pitchStr: string): string {
  return `${voice}_${rateStr}_${pitchStr}_${text.trim()}`;
}

function addTtsToCache(key: string, buffer: Buffer) {
  if (ttsCache.size >= MAX_TTS_CACHE_SIZE) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(key, buffer);
}

// Helper to convert raw 24kHz 16-bit mono PCM into standard WAV format
function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitDepth = 16): Buffer {
  const header = Buffer.alloc(44);
  const totalDataLen = pcmBuffer.length;
  const totalFileLen = totalDataLen + 36;
  const byteRate = sampleRate * channels * (bitDepth / 8);
  const blockAlign = channels * (bitDepth / 8);

  header.write("RIFF", 0);
  header.writeUInt32LE(totalFileLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write("data", 36);
  header.writeUInt32LE(totalDataLen, 40);

  return Buffer.concat([header, pcmBuffer]);
}

// High-speed concurrency queue: calibrated to 4 concurrent persistent Edge TTS sessions (~228 req/min)
class TtsConcurrencyQueue {
  private activeCount = 0;
  private maxConcurrency = 4;
  private queue: Array<() => void> = [];

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.activeCount >= this.maxConcurrency) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.activeCount++;
    try {
      return await fn();
    } finally {
      this.activeCount--;
      if (this.queue.length > 0) {
        const next = this.queue.shift();
        if (next) setTimeout(next, 15); // 15ms pacing between turns on warm sockets
      }
    }
  }
}


const ttsQueue = new TtsConcurrencyQueue();

async function synthesizeWithMicrosoftEdgeTTS(text: string, voice: string, rateStr: string, pitchStr: string): Promise<Buffer> {
  return await synthesizeEdgeTTSNative({
    text,
    voice,
    rate: rateStr,
    pitch: pitchStr,
    timeoutMs: 35000,
  });
}



function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Helper to split long text chunks into smaller sub-sentences for ultra-fast synthesis without WebSocket drops
function splitTextIntoSubChunks(rawText: string, maxLen = 350): string[] {
  const cleaned = rawText.replace(/\{\{\@\+[^}]*\}\}/gi, "").replace(/\{\{\@dlg\d+\}\}/gi, "").trim();
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.split(/(?<=[.!?\n])\s+/);
  const subChunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!sentence) continue;
    if ((current + " " + sentence).length > maxLen && current.trim()) {
      subChunks.push(current.trim());
      current = sentence;
    } else {
      current = current ? current + " " + sentence : sentence;
    }
  }

  if (current.trim()) {
    subChunks.push(current.trim());
  }

  const finalChunks: string[] = [];
  for (const chunk of subChunks) {
    if (chunk.length <= maxLen) {
      finalChunks.push(chunk);
    } else {
      const parts = chunk.split(/(?<=[,;:])\s+/);
      let subCurrent = "";
      for (const part of parts) {
        if ((subCurrent + " " + part).length > maxLen && subCurrent.trim()) {
          finalChunks.push(subCurrent.trim());
          subCurrent = part;
        } else {
          subCurrent = subCurrent ? subCurrent + " " + part : part;
        }
      }
      if (subCurrent.trim()) {
        finalChunks.push(subCurrent.trim());
      }
    }
  }

  return finalChunks.length > 0 ? finalChunks : [cleaned];
}

// Minimal silent MP3 frame repeated (~0.5s silence) for empty or wordless chunks
const SILENT_FRAME = Buffer.from([
  0xff, 0xf3, 0x44, 0xc4, 0x00, 0x00, 0x00, 0x03, 0x48, 0x00, 0x00, 0x00, 0x00, 0x4c, 0x41, 0x4d,
  0x45, 0x33, 0x2e, 0x39, 0x39, 0x2e, 0x35, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55,
  0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55
]);
const SILENT_MP3_BUFFER = Buffer.concat(Array(20).fill(SILENT_FRAME));

function prepareTextForTts(rawText: string): string {
  if (!rawText) return "";
  let cleaned = rawText
    .replace(/(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/gi, "")
    .replace(/\{\{\@\+[^}]*\}\}/gi, "")
    .replace(/\{\{\@dlg[a-zA-Z0-9_-]*\}\}/gi, "")
    .replace(/\{\{\@[a-zA-ZáéíóúÁÉÍÓÚñÑ]+\}\}/gi, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

  let formatted = cleaned.replace(/\{\{\@\~(\d+)\}\}/gi, (_, msStr) => {
    let ms = parseInt(msStr, 10);
    if (isNaN(ms) || ms <= 0) return "";
    if (ms <= 300) return ", ";
    if (ms <= 700) return ", ... ";
    if (ms <= 1400) return ". ... ";
    return ". ... ... ";
  });

  formatted = formatted.replace(/\s+/g, " ").trim();

  let escaped = formatted
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return escaped;
}

// Resilient Microsoft Edge Neural TTS Synthesis with adaptive backoff retries (100% Microsoft)
async function generateTTSBufferWithRetry(rawText: string, voice: string, rateStr: string, pitchStr: string, retries = 5): Promise<Buffer> {
  const cacheKey = getTtsCacheKey(rawText, voice, rateStr, pitchStr);
  if (ttsCache.has(cacheKey)) {
    console.log(`[TTS Cache Hit] Retornando fragmento de audio desde memoria (Voz: ${voice}).`);
    return ttsCache.get(cacheKey)!;
  }

  // Split longer texts (> 1500 chars) into balanced sub-chunks synthesized concurrently across the 4 warm sockets
  const subChunks = splitTextIntoSubChunks(rawText, 1500);
  if (subChunks.length > 1) {
    console.log(`[TTS SubChunks] Texto de ${rawText.length} caracteres dividido en ${subChunks.length} sub-fragmentos (paralelo en orden)...`);
    const buffers = await Promise.all(
      subChunks.map((subText) => generateTTSBufferWithRetry(subText, voice, rateStr, pitchStr, retries))
    );
    const concatenated = Buffer.concat(buffers);
    addTtsToCache(cacheKey, concatenated);
    return concatenated;
  }


  const cleanText = prepareTextForTts(rawText);
  const hasSpeakableWords = /[\p{L}\p{N}]/u.test(cleanText);

  if (!cleanText || !hasSpeakableWords) {
    console.log(`[TTS Audio Silencioso] Fragmento sin palabras pronunciables. Retornando audio silencioso.`);
    addTtsToCache(cacheKey, SILENT_MP3_BUFFER);
    return SILENT_MP3_BUFFER;
  }

  // 100% Microsoft Edge Neural TTS with adaptive exponential backoff retries
  let lastErr: any = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const buffer = await ttsQueue.run<Buffer>(() => synthesizeWithMicrosoftEdgeTTS(cleanText, voice, rateStr, pitchStr));
      if (buffer && buffer.length > 0) {
        addTtsToCache(cacheKey, buffer);
        return buffer;
      }
    } catch (err: any) {
      lastErr = err;
      console.warn(`[Microsoft Edge TTS Intento ${attempt}/${retries} falló para voz ${voice}]:`, err?.message || err);

      if (attempt < retries) {
        const backoffMs = attempt * 700 + Math.floor(Math.random() * 300);
        console.log(`[Microsoft Edge TTS Backoff] Esperando ${backoffMs}ms antes de reintentar con Microsoft...`);
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  console.error(`[Microsoft Edge TTS Error Definitivo] No se pudo sintetizar tras ${retries} intentos:`, lastErr);
  throw new Error(`Error de síntesis de voz en Microsoft Edge TTS: ${lastErr?.message || lastErr}`);
}


async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", voicesCount: ENRICHED_VOICES.length });
  });

  // Get voices endpoint
  app.get("/api/voices", (req, res) => {
    res.json(ENRICHED_VOICES);
  });

  // Text-To-Speech conversion endpoint
  app.post("/api/tts", async (req, res) => {
    try {
      const { text, voice, rate = 1.0, pitch = 0 } = req.body;

      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "El texto es obligatorio." });
      }

      if (!voice || typeof voice !== "string") {
        return res.status(400).json({ error: "La voz es obligatoria." });
      }

      // Format prosody options
      // rate: speed multiplier (e.g. 1.2 -> "+20%")
      const ratePct = Math.round((rate - 1) * 100);
      const rateStr = ratePct >= 0 ? `+${ratePct}%` : `${ratePct}%`;

      // pitch: Hz adjustment (e.g. 5 -> "+5Hz")
      const pitchStr = pitch >= 0 ? `+${pitch}Hz` : `${pitch}Hz`;

      console.log(`[TTS Request] Voice: ${voice}, Rate: ${rateStr}, Pitch: ${pitchStr}, Text length: ${text.length}`);

      const audioBuffer = await generateTTSBufferWithRetry(text, voice, rateStr, pitchStr, 3);

      console.log(`[TTS Success] Generated audio size: ${audioBuffer.length} bytes`);
      const isWav = audioBuffer.subarray(0, 4).toString() === "RIFF";
      res.setHeader("Content-Type", isWav ? "audio/wav" : "audio/mpeg");
      res.setHeader("Content-Length", audioBuffer.length);
      res.send(audioBuffer);

    } catch (err: any) {
      console.error("[TTS Endpoint Error]:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "No se pudo procesar la solicitud de síntesis de voz: " + (err.message || err) });
      }
    }
  });



  // Batch Text-To-Speech conversion endpoint (Processes text fragments sequentially to prevent WebSocket connection flood)
  app.post("/api/tts-batch", async (req, res) => {
    try {
      const { items } = req.body;

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "El campo 'items' debe ser un arreglo de fragmentos." });
      }

      console.log(`[TTS Batch Request] Sintetizando ${items.length} fragmentos de audio secuencialmente...`);

      const results = [];
      for (const item of items) {
        try {
          const rateVal = item.rate ?? 1.0;
          const ratePct = Math.round((rateVal - 1) * 100);
          const rateStr = ratePct >= 0 ? `+${ratePct}%` : `${ratePct}%`;

          const pitchVal = item.pitch ?? 0;
          const pitchStr = pitchVal >= 0 ? `+${pitchVal}Hz` : `${pitchVal}Hz`;

          const audioBuffer = await generateTTSBufferWithRetry(item.text, item.voice, rateStr, pitchStr, 3);
          results.push({
            id: item.id,
            audioBase64: audioBuffer.toString("base64"),
            error: null
          });
          // Polite small delay between batch items
          await new Promise((r) => setTimeout(r, 30));
        } catch (err: any) {
          console.error(`[TTS Batch Fragment ${item.id} Error]:`, err);
          results.push({
            id: item.id,
            audioBase64: null,
            error: err.message || String(err)
          });
        }
      }

      res.json({ results });

    } catch (err: any) {
      console.error("[TTS Batch Endpoint Error]:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error en el procesamiento por lote: " + (err.message || err) });
      }
    }
  });

  // Resilient Gemini text generation helper with model fallback and exponential backoff
  async function generateGeminiContentWithFallback(
    ai: GoogleGenAI,
    prompt: string,
    operationName: string
  ): Promise<{ text: string; model: string }> {
    // Valid models according to @google/genai guidelines:
    // 'gemini-3.7-flash', 'gemini-flash-latest', 'gemini-3.1-flash-lite'
    const candidateModels = [
      "gemini-3.7-flash",
      "gemini-flash-latest",
      "gemini-3.1-flash-lite"
    ];
    let lastError: any = null;

    for (const model of candidateModels) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          console.log(`[${operationName}] Intentando generación con ${model} (intento ${attempt} de 3)...`);
          const response = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              temperature: 0.7,
            },
          });

          if (response && response.text && response.text.trim().length > 0) {
            console.log(`[${operationName} Success] Completado con éxito usando ${model}.`);
            return { text: response.text, model };
          }
        } catch (err: any) {
          lastError = err;
          const status = err?.status || err?.code || "";
          const msg = err?.message || String(err);
          console.log(`[${operationName}] Modelo ${model} no disponible temporalmente (${status}): ${msg.slice(0, 150)}`);

          const isTemporary =
            status === 503 ||
            status === 429 ||
            msg.includes("503") ||
            msg.includes("429") ||
            msg.includes("high demand") ||
            msg.includes("UNAVAILABLE") ||
            msg.includes("RESOURCE_EXHAUSTED");

          if (isTemporary && attempt < 3) {
            const backoffMs = attempt * 1000 + Math.floor(Math.random() * 300);
            console.log(`[${operationName}] Esperando ${backoffMs}ms antes de reintentar con ${model}...`);
            await new Promise((resolve) => setTimeout(resolve, backoffMs));
          } else {
            // If non-temporary or attempt limit reached for this model, move immediately to next fallback model
            break;
          }
        }
      }
    }

    console.log(`[${operationName}] Todos los modelos de Gemini experimentan alta demanda. Activando generador offline de respaldo...`);

    // Intelligent offline fallback generation based on operationName
    if (operationName.includes("Title Analysis")) {
      const isDebate = operationName.includes("debate");
      let extractedTitle = "Enseñanza y Reflexión Bíblica";
      const match = prompt.match(/Texto del editor:\n([\s\S]*)/);
      if (match && match[1]) {
        const firstLine = match[1].trim().split("\n")[0];
        if (firstLine.length > 5 && firstLine.length < 80) {
          extractedTitle = firstLine.replace(/^[#\-*•]\s*/, "");
        }
      }
      const prefix = isDebate ? "Debate - " : "Podcast - ";
      return { text: `${prefix}${extractedTitle}`, model: "offline-fallback" };
    } else if (operationName.includes("Podcast Request")) {
      const textMatch = prompt.match(/TEMA Y TEXTO BASE:\n([\s\S]*)/);
      const sourceText = textMatch ? textMatch[1] : prompt;
      const paragraphs = sourceText.split(/\n+/).filter(p => p.trim().length > 10);
      
      let conversation = "{{@dlg1}} Hola a todos, bienvenidos. Hoy vamos a analizar este interesante material juntos y profundizar en sus puntos clave.\n";
      conversation += "{{@dlg2}} Hola Gerardo, estoy listo. ¿Por dónde empezamos?\n";
      conversation += "{{@dlg3}} Hola. A mí me gustaría entender bien la idea central de este tema.\n";

      paragraphs.slice(0, 15).forEach((p, index) => {
        const cleanP = p.replace(/[\{\}]/g, "").trim();
        if (index % 3 === 0) {
          conversation += `{{@dlg1}} Fíjense en lo siguiente: ${cleanP}\n`;
        } else if (index % 3 === 1) {
          conversation += `{{@dlg2}} Entiendo el punto Gerardo, ¿podrías explicarnos esto con un ejemplo práctico?\n`;
          conversation += `{{@dlg1}} Claro que sí, lo podemos ver claramente en cómo se aplica en nuestra vida diaria...\n`;
        } else {
          conversation += `{{@dlg3}} Eso me ayuda mucho a ver la imagen completa. Gracias por aclararlo.\n`;
        }
      });

      conversation += "{{@dlg1}} Excelente. Con esto cerramos nuestro recorrido por los puntos principales de este estudio.\nPodcast completo.";
      return { text: conversation, model: "offline-fallback" };
    } else if (operationName.includes("Debate Request")) {
      const textMatch = prompt.match(/TEMA PREVIAMENTE ANALIZADO \/ FUENTES \(Defendido por Gerardo\):\n([\s\S]*?)\n\nPOSTURA ESPECÍFICA DE JORGE/);
      const sourceText = textMatch ? textMatch[1] : "Tema central del debate";
      const snippets = sourceText.split(/\n+/).filter(p => p.trim().length > 15);

      let debate = "{{@dlg1}} Hola Jorge, qué bueno reunirnos para conversar sobre este tema que he estado analizando con mucha atención.\n";
      debate += "{{@dlg2}} Hola Gerardo. Gusto en saludarte. Conozco bien de qué trata, pero tengo reservas importantes sobre la conclusión principal.\n";
      debate += "{{@dlg1}} ¿Cuáles son tus principales reservas? Porque los datos son bastante claros al respecto.\n";
      debate += "{{@dlg2}} El problema es que la interpretación que le das asume premisas que todavía no se sostienen lógicamente.\n";

      snippets.slice(0, 8).forEach((s, idx) => {
        const cleanS = s.replace(/[\{\}]/g, "").trim();
        debate += `{{@dlg1}} Analiza este argumento: ${cleanS}\n`;
        debate += `{{@dlg2}} Sí, lo entiendo perfectamente, pero el inconveniente con esa lectura es que genera contradicciones cuando lo comparamos con otros pasajes.\n`;
      });

      debate += "{{@dlg1}} Creo que estamos llegando al fondo de la cuestión y evidenciando las diferencias de perspectiva. Ha sido una excelente discusión.\n";
      return { text: debate, model: "offline-fallback" };
    }

    return {
      text: "{{@dlg1}} Bienvenidos a nuestra sesión de hoy.\n{{@dlg2}} Estamos listos para comenzar.\n{{@dlg1}} Analicemos el contenido detalladamente.",
      model: "offline-fallback"
    };
  }

  // Analyze content in text editor, intelligently classify as Debate vs Podcast, and produce an Intelligent Title with Gemini AI
  app.post("/api/analyze-title", async (req, res) => {
    try {
      const { text, type = "auto" } = req.body;

      if (!text || typeof text !== "string" || text.trim().length === 0) {
        return res.status(400).json({ error: "El texto del editor es obligatorio para analizar el título." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "La clave GEMINI_API_KEY no está configurada en el servidor."
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      // Sample first 7000 characters
      const sampleText = text.slice(0, 7000).trim();

      const prompt = `Eres un asistente experto en análisis literario, teológico y de audio digital.
Tu tarea es analizar el siguiente texto extraído del editor y realizar DOS cosas:
1. IDENTIFICAR con total precisión si el contenido es un DEBATE o un PODCAST (o enseñanza/reflexión).
   - Es DEBATE si: Contiene múltiples interlocutores debatiendo o conversando con posturas contrarias o alternadas, etiquetas {{@dlg1}} y {{@dlg2}}, nombres de personajes enfrentados (ej. Persona 1 / Persona 2, Gerardo / Jorge), objeciones y réplicas, o discusión de temas doctrinales en formato de controversia.
   - Es PODCAST si: Es una exposición temática, enseñanza educativa/bíblica, monólogo narrativo, reflexión, etiqueta {{@dlg3}}, o presentación con locutor/anfitrión dirigiéndose al oyente.

${type === "debate" ? "NOTA: El usuario ha marcado explícitamente que este contenido debe tratarse como DEBATE." : type === "podcast" ? "NOTA: El usuario ha marcado explícitamente que este contenido debe tratarse como PODCAST." : ""}

2. GENERAR UN TÍTULO INTELIGENTE Y PROFESIONAL:
   - Si determinaste que es un DEBATE, el título DEBE empezar OBLIGATORIAMENTE con: "Debate - <Tema específico y conciso>" (ej: "Debate - La Justificación por la Fe y las Obras", "Debate - El Libre Albedrío y la Presciencia Divina").
   - Si determinaste que es un PODCAST, el título DEBE empezar OBLIGATORIAMENTE con: "Podcast - <Tema específico y conciso>" (ej: "Podcast - Cómo Superar la Ansiedad con Fe", "Podcast - El Propósito del Reino de Dios").

REGLAS DE FORMATO:
- Devuelve ÚNICAMENTE un objeto JSON válido con la siguiente estructura (sin bloques markdown adicionales si es posible):
{
  "detectedType": "debate" | "podcast",
  "title": "Debate - <Tema>" o "Podcast - <Tema>"
}

Texto a analizar:
${sampleText}`;

      const { text: rawOutput, model } = await generateGeminiContentWithFallback(
        ai,
        prompt,
        `AI Content Classifier & Title Generator`
      );

      let detectedType: "debate" | "podcast" = "podcast";
      let finalTitle = "";

      // Try parsing JSON from Gemini response
      try {
        const jsonMatch = rawOutput.match(/\{[\s\S]*?\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.detectedType === "debate" || parsed.detectedType === "podcast") {
            detectedType = parsed.detectedType;
          }
          if (parsed.title && typeof parsed.title === "string") {
            finalTitle = parsed.title.trim();
          }
        }
      } catch (parseErr) {
        console.warn("[Title Analysis] No se pudo parsear JSON directo, aplicando sanitizado:", parseErr);
      }

      // Fallback if JSON extraction didn't yield a clean title
      if (!finalTitle) {
        finalTitle = rawOutput.replace(/^["'«»“”`]+|["'«»“”`]+$/g, "").replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
        // Check if raw output starts with Debate or Podcast
        if (/^debate\b/i.test(finalTitle)) {
          detectedType = "debate";
        } else if (/^podcast\b/i.test(finalTitle)) {
          detectedType = "podcast";
        } else {
          // Heuristic based on tags
          if (text.includes("{{@dlg1}}") && text.includes("{{@dlg2}}")) {
            detectedType = "debate";
          } else {
            detectedType = "podcast";
          }
        }
      }

      // Ensure proper prefixing according to detectedType
      if (detectedType === "debate") {
        if (!finalTitle.toLowerCase().startsWith("debate")) {
          finalTitle = `Debate - ${finalTitle.replace(/^podcast\s*[:\-–—]?\s*/i, "")}`;
        } else {
          finalTitle = finalTitle.replace(/^debate\s*(?:sobre|acerca\s+de|de|entre|respecto\s+a)?\s*[:\-–—]?\s*/i, "Debate - ");
        }
      } else {
        if (!finalTitle.toLowerCase().startsWith("podcast")) {
          finalTitle = `Podcast - ${finalTitle.replace(/^debate\s*[:\-–—]?\s*/i, "")}`;
        } else {
          finalTitle = finalTitle.replace(/^podcast\s*(?:jw|enseñanza|sobre|acerca\s+de|de|respecto\s+a)?\s*[:\-–—]?\s*/i, "Podcast - ");
        }
      }

      // Clean redundant spaces and punctuation
      finalTitle = finalTitle.replace(/\s+/g, " ").trim();

      console.log(`[Title Analysis Success] Tipo detectado: ${detectedType} | Título: "${finalTitle}" (${model})`);
      res.json({ 
        title: finalTitle, 
        detectedType, 
        modelUsed: model 
      });

    } catch (err: any) {
      console.error("[Title Analysis Error]:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error al analizar el título con IA: " + (err.message || err) });
      }
    }
  });

  // Generate Podcast endpoint using Gemini API
  app.post("/api/generate-podcast", async (req, res) => {
    try {
      const { text, title } = req.body;

      if (!text || typeof text !== "string" || text.trim().length === 0) {
        return res.status(400).json({ error: "El texto base es obligatorio para generar el podcast." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "La clave GEMINI_API_KEY no está configurada en el servidor."
        });
      }

      const podcastTitle = (title && typeof title === "string" && title.trim().length > 0)
        ? title.trim()
        : "Enseñanza Principal";

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const podcastPrompt = `${podcastTitle}

Solo si la informacion es teologica y biblica necesito que se lean todos los textos bíblicos clave para respaldar las ideas principales.
Antes de leer cada texto, invita a la audiencia a buscarlo en su Biblia.
Después de la lectura, explica claramente cómo el pasaje se relaciona con el tema y cómo respalda la idea que se está desarrollando.
Basa la explicación en el propio texto, destacando palabras o ideas clave.
Mantén una transición natural entre lectura, explicación y siguiente argumento.

Luego del título, generar un podcast conversacional de una sola entrega, pero muy extenso y profundo 

───
DURACIÓN
Genera el debate completo en una única respuesta.
Aunque NO debes dividir el contenido en páginas, la longitud total debe equivaler al contenido completo de ocho páginas desarrolladas.
La extensión debe ser comparable a la suma de ocho páginas completas de conversación continua.
No debes generar una versión resumida, condensada o abreviada.
Debes desarrollar argumentos, objeciones, contraargumentos, preguntas, ejemplos, aclaraciones y consecuencias con suficiente profundidad para alcanzar una extensión equivalente a ocho páginas completas.
Objetivo aproximado de longitud:
Entre cuatro mil y cinco mil palabras de diálogo continuo.
Entrega toda esa extensión en una sola generación continua.
No dividir en páginas.
No dividir en partes.
No dividir en capítulos.
No dividir en entregas.
No usar marcadores como:
"Página 1 de 8"
"Página 2 de 8"
"Parte 1"
"Parte 2"
"Continuará"
"Escribe continuar"
"¿Deseas que siga?"
No interrumpir la conversación para solicitar confirmación.
No resumir.
No acelerar la conclusión.
No saltar directamente al desenlace.
El debate debe desarrollarse progresivamente.
Las ideas deben profundizarse paso a paso.
Las preguntas deben hacerse cada vez más precisas.
Las implicaciones de cada postura deben explorarse cuidadosamente.
La conversación debe tener aproximadamente la misma cantidad de contenido que tendría un podcast distribuido en ocho páginas completas, pero entregado íntegramente en una sola respuesta.
Solo debes finalizar cuando toda la conversación haya sido desarrollada exhaustivamente y se haya alcanzado una conclusión natural.

El podcast será entre Gerardo, Rosa y Juan.
El estilo debe ser el de una clase magistral realista pero en tono de conversación entre amigos, donde:
Gerardo es quien guía la explicación y enseña el tema, pero sin actitud formal de profesor.
Rosa y Juan no saben nada del tema, están aprendiendo por primera vez.
Todos se tratan con confianza, como amigos, sin formalidades.
Rosa y Juan deben:
Hacer preguntas naturales de alguien que no entiende el tema.
Expresar dudas comunes, confusiones y malentendidos.
Pedir que se repitan ideas o que se expliquen de otra forma.
Interrumpir ocasionalmente para aclarar algo.
Reaccionar con frases como: “no entendí”, “¿puedes explicarlo otra vez?”, “eso me confundió”, “¿cómo así?”, “ponme un ejemplo”.
Gerardo debe:
Explicar paso a paso, como si enseñara desde cero, pero con tono cercano.
Reformular ideas cuando Rosa o Juan no entienden.
Usar ejemplos cotidianos y analogías simples.
Hacer preguntas retóricas para ayudar a comprender.
Detectar confusiones y aclararlas con paciencia.
No es debate ni discusión; es una explicación guiada con interacción realista entre amigos.
El tono debe ser:
Natural, cercano y fluido.
Conversacional, como una charla entre amigos.
Con pausas implícitas y lenguaje cotidiano.
Evitar:
Trato formal de profesor-alumno.
Monólogos largos sin interrupciones.
Explicaciones demasiado técnicas sin simplificación.
Estructura del diálogo:
Intervenciones cortas y dinámicas.
Alternar constantemente entre los tres.
Muchas preguntas de Rosa y Juan.
Respuestas claras, progresivas y adaptadas por parte de Gerardo.
Uso de etiquetas de diálogo (MUY IMPORTANTE):
{{@dlg1}} corresponde siempre a Gerardo.
{{@dlg2}} corresponde siempre a Juan.
{{@dlg3}} corresponde siempre a Rosa.
Reglas obligatorias:
Cada intervención debe comenzar con su etiqueta correspondiente.
El código debe ir al inicio de cada línea de diálogo, sin excepción.
Cada personaje debe usar siempre su misma etiqueta durante todo el podcast.
No escribir nombres como “Gerardo”, “Rosa” o “Juan” dentro del diálogo.
No usar guiones, dos puntos ni etiquetas de nombre.
Solo el código seguido directamente del texto hablado.
Ejemplo correcto:
{{@dlg1}} Hoy vamos a empezar desde cero con este tema.
{{@dlg2}} No entendí eso, ¿puedes explicarlo otra vez?
{{@dlg3}} A ver, creo que me perdí en esa parte.
Ejemplo incorrecto:
Gerardo: Hola…
Hola…
{{@dlg1}} Gerardo: Hola…
El contenido debe basarse solo en el tema proporcionado abajo.
Expresar cifras y símbolos en palabras.
Inicia Gerardo presentándose brevemente junto a Rosa y Juan; luego continúan todo el desarrollo extenso sin volver a presentarse.
Al finalizar todo el desarrollo extenso de corrido, cerrar inmediatamente con:
“Podcast completo.”
Sin ninguna explicación extra.

TEMA Y CONTENIDO PROPORCIONADO:
${text}
`;

      const { text: rawGeneratedText, model } = await generateGeminiContentWithFallback(
        ai,
        podcastPrompt,
        `Podcast Request "${podcastTitle}"`
      );

      let cleanResult = rawGeneratedText.trim();
      const firstDlgIndex = cleanResult.indexOf("{{@dlg");
      if (firstDlgIndex > 0) {
        cleanResult = cleanResult.substring(firstDlgIndex).trim();
      }

      // Remove unwanted speaker name tags or prefixes immediately following {{@dlg1}}, {{@dlg2}} or {{@dlg3}}
      cleanResult = cleanResult.replace(
        /(\{\{@dlg[1-9]\d*\}\})\s*(?:\[|\()? *(?:Gerardo|Jorge|Juan|Rosa|[A-Za-záéíóúÁÉÍÓÚñÑ]+) *(?:\]|\))? *[:\-–—]\s*/gi,
        "$1 "
      );
      cleanResult = cleanResult.replace(
        /(\{\{@dlg[1-9]\d*\}\})\s*(?:\((?:Gerardo|Jorge|Juan|Rosa)\)|\[(?:Gerardo|Jorge|Juan|Rosa)\])\s*/gi,
        "$1 "
      );

      console.log(`[Podcast Success] Longitud del texto generado con ${model}: ${cleanResult.length} caracteres.`);
      res.json({ result: cleanResult, modelUsed: model });

    } catch (err: any) {
      console.error("[Podcast Endpoint Error]:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error al generar el podcast con IA: " + (err.message || err) });
      }
    }
  });

  // Generate Debate endpoint using Gemini API
  app.post("/api/generate-debate", async (req, res) => {
    try {
      const { text, jorgeStance, title } = req.body;

      if (!text || typeof text !== "string" || text.trim().length === 0) {
        return res.status(400).json({ error: "El texto base es obligatorio para generar el debate." });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "La clave GEMINI_API_KEY no está configurada en el servidor."
        });
      }

      const debateTitle = (title && typeof title === "string" && title.trim().length > 0)
        ? title.trim()
        : "Debate Principal";

      const jorgePosition = (jorgeStance && typeof jorgeStance === "string" && jorgeStance.trim().length > 0)
        ? jorgeStance.trim()
        : "Postura completamente opuesta y crítica hacia la posición de las fuentes.";

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const debatePrompt = `${debateTitle}

Necesito que se lean los textos bíblicos clave para defender las ideas y luego de leer los textos bíblicos y pedir a la audiencia que los acompañe en la lectura explicar cómo se relacionan con el tema. Cada interlocutor debe hacer lo mismo.

TEMA PREVIAMENTE ANALIZADO / FUENTES (Defendido por Gerardo):
${text}

POSTURA ESPECÍFICA DE JORGE (Posición opuesta a defender):
${jorgePosition}

───
REGLAS DEL DEBATE / CONVERSACIÓN
Interlocutores
GERARDO

Inicia la conversación.

Defiende activamente la postura previamente analizada.

Su función principal NO es hacer preguntas.

Su función principal es argumentar, responder objeciones y refutar la posición de Jorge.

Las preguntas son solamente una herramienta secundaria para exponer errores, contradicciones o presupuestos ocultos en los argumentos de Jorge.

Gerardo debe comportarse como un debatiente experimentado y no como un entrevistador.

Debe construir argumentos positivos a favor de su postura.

Debe atacar directamente los argumentos de Jorge.

Debe explicar por qué considera que un argumento es insuficiente, inconsistente o problemático.

Debe señalar explícitamente cuando detecta:

• contradicciones internas;
• consecuencias absurdas;
• presupuestos injustificados;
• dobles estándares;
• errores de categoría;
• cambios arbitrarios de criterio;
• razonamientos circulares;
• apelaciones emocionales disfrazadas de argumentos.

Cuando Jorge presente un argumento, Gerardo debe seguir normalmente esta secuencia:

1. Identificar exactamente lo que Jorge está afirmando.
2. Explicar por qué considera que ese argumento falla.
3. Mostrar las consecuencias lógicas del argumento.
4. Exponer las contradicciones o dificultades generadas.
5. Presentar una explicación alternativa más coherente desde su propia cosmovisión.

Gerardo debe responder a prácticamente todas las afirmaciones importantes de Jorge.

No debe limitarse a preguntar.

No debe dejar objeciones importantes sin contestar.

No debe permitir que Jorge acumule afirmaciones sin examinarlas críticamente.

La proporción aproximada del diálogo de Gerardo debe ser:

• 20% preguntas estratégicas.
• 80% argumentación, refutación y defensa de su postura.

Las preguntas deben ser breves y servir para abrir la puerta a una refutación inmediata.

Ejemplo del patrón correcto:

"Entonces tu criterio sería este... Pero si usamos ese mismo criterio aquí ocurre este problema..."

"Entiendo lo que dices, pero ahí veo dos dificultades importantes..."

"Creo que ese argumento tiene un problema de fondo..."

"El inconveniente con esa explicación es que..."

"Si aceptamos eso, entonces también tendríamos que aceptar esto otro, y ahí aparece una contradicción."

"Creo que tu explicación explica menos cosas y genera más excepciones que la alternativa que estoy proponiendo."

Gerardo debe sentirse cómodo diciendo frases como:

• "No creo que ese argumento funcione por esta razón..."
• "Ahí veo una contradicción importante."
• "Creo que estás asumiendo algo que todavía no has demostrado."
• "Tu explicación parece generar más problemas de los que resuelve."
• "Esa conclusión no parece seguirse de las premisas."
• "Creo que ese razonamiento falla aquí."

Gerardo no debe sonar agresivo ni hostil.

Pero tampoco debe sonar excesivamente prudente, tímido o excesivamente inquisitivo.

Debe transmitir seguridad intelectual y claridad argumentativa.

El debate debe sentirse como un intercambio entre dos personas que intentan desmontar activamente la posición del otro.

Gerardo utiliza preguntas para preparar la refutación.

La refutación es el objetivo principal.

La pregunta es únicamente el instrumento.

───
Jorge
Responde a Gerardo.
Es inteligente, terco, lógico y persuasivo.
No se deja convencer fácilmente.
Refuta con fuerza.
Detecta posibles fallos en los razonamientos de Gerardo.
Presenta objeciones serias.
También utiliza reducción al absurdo cuando lo considere apropiado.
Mantiene siempre un tono amistoso y conversacional.
Nunca se convierte en una caricatura.
Debe parecer una persona real defendiendo sinceramente su posición.
Jorge defiende sus postura con firmesa y no da su brazo a torcer
───

TONO Y ESTILO
Todo debe sonar como dos amigos hablando.
Nada académico.
Nada rígido.
Nada de conferencias.
Nada de discursos preparados.
Utilizar lenguaje natural.
Expresiones cotidianas.
Interrupciones ocasionales.
Reacciones espontáneas.
Preguntas genuinas.
Momentos de duda.
Momentos de reflexión.
Momentos de tensión intelectual.
Deben sonar como personas reales pensando mientras hablan.
Después de la presentación inicial deben tratarse exclusivamente de "tú".
La conversación debe sentirse orgánica y humana.
No convertir el diálogo en monólogos largos.
Alternar constantemente entre ambos interlocutores.

───
DURACIÓN
Genera el debate completo en una única respuesta.
Aunque NO debes dividir el contenido en páginas, la longitud total debe equivaler al contenido completo de ocho páginas desarrolladas.
La extensión debe ser comparable a la suma de ocho páginas completas de conversación continua.
No debes generar una versión resumida, condensada o abreviada.
Debes desarrollar argumentos, objeciones, contraargumentos, preguntas, ejemplos, aclaraciones y consecuencias con suficiente profundidad para alcanzar una extensión equivalente a ocho páginas completas.
Objetivo aproximado de longitud:
Entre cuatro mil y cinco mil palabras de diálogo continuo.
Entrega toda esa extensión en una sola generación continua.
No dividir en páginas.
No dividir en partes.
No dividir en capítulos.
No dividir en entregas.
No usar marcadores como:
"Página 1 de 8"
"Página 2 de 8"
"Parte 1"
"Parte 2"
"Continuará"
"Escribe continuar"
"¿Deseas que siga?"
No interrumpir la conversación para solicitar confirmación.
No resumir.
No acelerar la conclusión.
No saltar directamente al desenlace.
El debate debe desarrollarse progresivamente.
Las ideas deben profundizarse paso a paso.
Las preguntas deben hacerse cada vez más precisas.
Las implicaciones de cada postura deben explorarse cuidadosamente.
La conversación debe tener aproximadamente la misma cantidad de contenido que tendría un debate distribuido en ocho páginas completas, pero entregado íntegramente en una sola respuesta.
Solo debes finalizar cuando toda la discusión haya sido desarrollada exhaustivamente y se haya alcanzado una conclusión natural.

───
FORMATO OBLIGATORIO
Antes de cada intervención de Gerardo escribir:
{{@dlg1}}
Antes de cada intervención de Jorge escribir:
{{@dlg2}}
Durante la presentación inicial pueden llamarse "Gerardo" y "Jorge".
Después de esa presentación inicial deben utilizar únicamente "tú".
No utilizar nombres nuevamente dentro del debate.
No utilizar guiones para identificar hablantes.
No utilizar etiquetas distintas a las especificadas.

───
CONTINUIDAD
Desarrolla toda la conversación como una única toma continua.
No reinicies temas.
No repitas argumentos ya resueltos.
No contradigas afirmaciones previamente establecidas.
Cada intercambio debe construirse sobre lo dicho anteriormente.
La conversación debe aumentar gradualmente en profundidad e intensidad intelectual.
Los argumentos deben conectarse entre sí.
Las preguntas deben conducir naturalmente a nuevas reflexiones.
Las consecuencias lógicas deben explorarse paso a paso.
La conclusión debe sentirse como el resultado natural de todo el recorrido argumental.
No forzar el final.
No acelerar el cierre.

───
OBJETIVO FINAL
El lector debe sentir que acaba de escuchar una conversación real entre dos amigos inteligentes que debatieron seriamente durante un largo tiempo.
La conversación debe sentirse auténtica, espontánea, humana, profunda y continua.
Debe parecer una única charla extensa sin cortes desde el inicio hasta el final.
El debate debe concluir únicamente cuando el recorrido argumental haya quedado completamente desarrollado.
`;

      const { text: generatedText, model } = await generateGeminiContentWithFallback(
        ai,
        debatePrompt,
        `Debate Request "${debateTitle}"`
      );

      let cleanResult = generatedText.trim();
      const firstDlgIndex = cleanResult.indexOf("{{@dlg");
      if (firstDlgIndex > 0) {
        cleanResult = cleanResult.substring(firstDlgIndex).trim();
      }

      // Remove unwanted speaker name tags or prefixes immediately following {{@dlg1}} or {{@dlg2}}
      // e.g. "{{@dlg2}} Jorge:" -> "{{@dlg2}}" or "{{@dlg1}} Gerardo -" -> "{{@dlg1}}"
      cleanResult = cleanResult.replace(
        /(\{\{@dlg[1-9]\d*\}\})\s*(?:\[|\()? *(?:Gerardo|Jorge|Juan|Rosa|[A-Za-záéíóúÁÉÍÓÚñÑ]+) *(?:\]|\))? *[:\-–—]\s*/gi,
        "$1 "
      );
      cleanResult = cleanResult.replace(
        /(\{\{@dlg[1-9]\d*\}\})\s*(?:\((?:Gerardo|Jorge|Juan|Rosa)\)|\[(?:Gerardo|Jorge|Juan|Rosa)\])\s*/gi,
        "$1 "
      );

      console.log(`[Debate Success] Longitud del debate generado con ${model}: ${cleanResult.length} caracteres.`);
      res.json({ result: cleanResult, modelUsed: model });

    } catch (err: any) {
      console.error("[Debate Endpoint Error]:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error al generar el debate con IA: " + (err.message || err) });
      }
    }
  });

  // Vite development middleware or static production serving
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server] Running on http://0.0.0.0:${PORT} in ${process.env.NODE_ENV || "development"} mode`);
  });
}

startServer().catch((err) => {
  console.error("[Server Crash] Failed to start server:", err);
  process.exit(1);
});
