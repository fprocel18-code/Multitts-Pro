import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { 
  Play, 
  Pause, 
  Square, 
  SkipForward, 
  SkipBack, 
  Loader2, 
  BookOpen, 
  CheckCircle,
  FileAudio,
  SlidersHorizontal,
  Zap,
  Users,
  Copy,
  Check,
  Sparkles,
  Download,
  Tag,
  Radio,
  MessageSquare,
  X,
  AlertCircle,
  Gauge
} from "lucide-react";
import { Voice } from "../types";
import { parseDialogueChunks, buildDialogueVoiceMappings } from "../utils/dialogue";
import { 
  extractTopicFromContent, 
  formatDebateTitle, 
  formatPodcastTitle, 
  detectContentType,
  ContentFormatType,
  sanitizeFileName
} from "../utils/titleUtils";

interface RealTimeReaderProps {
  text: string;
  voices: Voice[];
  selectedVoice: Voice | null;
  rate: number;
  pitch: number;
  volume: number;
  isMuted: boolean;
  onSetApiError: (error: string | null) => void;
  isReadingActive: boolean;
  setIsReadingActive: (active: boolean) => void;
  omitParenthesesAndSymbols?: boolean;
  setOmitParenthesesAndSymbols?: (omit: boolean) => void;
  customFileName?: string;
  setCustomFileName?: (name: string) => void;
  autoPlayOnMount?: boolean;
  theme?: "dark" | "light";
  fontSize?: "sm" | "md" | "lg" | "xl" | "2xl";
  setFontSize?: (size: "sm" | "md" | "lg" | "xl" | "2xl") => void;
  customTagMap?: Record<string, string>;
  characterNames?: Record<string, string>;
  onOpenDialogueVoiceModal?: () => void;
}

interface ChunkAudioState {
  blob: Blob | null;
  url: string;
  loading: boolean;
  error: boolean;
}

export default function RealTimeReader({
  text,
  voices,
  selectedVoice,
  rate,
  pitch,
  volume,
  isMuted,
  onSetApiError,
  isReadingActive,
  setIsReadingActive,
  omitParenthesesAndSymbols: propOmit,
  setOmitParenthesesAndSymbols: propSetOmit,
  customFileName,
  setCustomFileName,
  autoPlayOnMount,
  theme = "dark",
  fontSize = "lg",
  setFontSize,
  customTagMap,
  characterNames,
  onOpenDialogueVoiceModal,
}: RealTimeReaderProps) {
  const isLight = theme === "light";

  const getFontSizeClass = () => {
    switch (fontSize) {
      case "sm": return "text-xs sm:text-sm leading-relaxed";
      case "md": return "text-sm sm:text-base leading-relaxed";
      case "lg": return "text-base sm:text-lg leading-relaxed";
      case "xl": return "text-lg sm:text-xl leading-loose";
      case "2xl": return "text-xl sm:text-2xl leading-loose font-medium";
      default: return "text-base sm:text-lg leading-relaxed";
    }
  };
  // Config state: Sentences sent per server request (1 to 5, default 5)
  const [sentencesPerChunk, setSentencesPerChunk] = useState<number>(5);
  const [localOmit, setLocalOmit] = useState<boolean>(true);

  const omitParenthesesAndSymbols = propOmit !== undefined ? propOmit : localOmit;
  const setOmitParenthesesAndSymbols = propSetOmit !== undefined ? propSetOmit : setLocalOmit;

  // Title for synthesized debate, podcast or audio file download
  const [titleInput, setTitleInput] = useState<string>(() => {
    if (customFileName && customFileName.trim()) return customFileName.trim();
    const detected = detectContentType(text);
    if (detected === "debate") {
      return formatDebateTitle(extractTopicFromContent(text) || "Discusión");
    } else if (detected === "podcast") {
      return formatPodcastTitle(extractTopicFromContent(text) || "Enseñanza");
    } else {
      const topic = extractTopicFromContent(text);
      return topic ? `Audio - ${topic}` : "";
    }
  });

  const [isGeneratingTitle, setIsGeneratingTitle] = useState<boolean>(false);
  const [titleSuccessBadge, setTitleSuccessBadge] = useState<string | null>(null);
  const [formatMode, setFormatMode] = useState<"auto" | "debate" | "podcast">("auto");
  

  // Real-time heuristic format detection
  const detectedFormat = useMemo<ContentFormatType>(() => {
    return detectContentType(text);
  }, [text]);

  // Synchronize when customFileName prop changes
  useEffect(() => {
    if (customFileName && customFileName.trim() && customFileName !== titleInput) {
      setTitleInput(customFileName.trim());
    }
  }, [customFileName]);

  // Format Switcher Helper (Converts title between Debate, Podcast, and Audio prefix)
  const handleApplyFormatToTitle = (newFormat: "debate" | "podcast") => {
    setFormatMode(newFormat);
    // Strip existing prefix
    let coreTopic = titleInput
      .replace(/^debate\s*(?:sobre|acerca\s+de|de|entre|respecto\s+a)?\s*[:\-–—]?\s*/i, "")
      .replace(/^podcast\s*(?:jw|enseñanza|sobre|acerca\s+de|de|respecto\s+a)?\s*[:\-–—]?\s*/i, "")
      .replace(/^audio\s*(?:de|del)?\s*[:\-–—]?\s*/i, "")
      .trim();

    if (!coreTopic) {
      coreTopic = extractTopicFromContent(text) || (newFormat === "debate" ? "Discusión Doctrinal" : "Enseñanza y Reflexión");
    }

    const updated = newFormat === "debate" ? formatDebateTitle(coreTopic) : formatPodcastTitle(coreTopic);
    setTitleInput(updated);
    if (setCustomFileName) {
      setCustomFileName(updated);
    }
    setTitleSuccessBadge(newFormat === "debate" ? "⚔️ Formato Debate aplicado" : "🎙️ Formato Podcast aplicado");
    setTimeout(() => setTitleSuccessBadge(null), 3000);
  };

  // Intelligent Title Generation with Gemini AI
  const handleGenerateSmartTitle = async (overrideType?: "auto" | "debate" | "podcast") => {
    if (!text || !text.trim()) {
      onSetApiError("El editor está vacío. Ingresa texto para analizar y generar un título.");
      return;
    }

    const targetType = overrideType || formatMode;
    setIsGeneratingTitle(true);
    onSetApiError(null);
    setTitleSuccessBadge(null);

    try {
      const res = await fetch("/api/analyze-title", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, type: targetType }),
      });

      const data = await res.json();
      if (res.ok && data.title) {
        setTitleInput(data.title);
        if (setCustomFileName) {
          setCustomFileName(data.title);
        }
        const detected = data.detectedType === "debate" ? "⚔️ Debate identificado" : "🎙️ Podcast identificado";
        setTitleSuccessBadge(`${detected}: Título generado`);
        setTimeout(() => setTitleSuccessBadge(null), 4000);
        return;
      }
      throw new Error(data.error || "No se pudo generar un título con IA.");
    } catch (err: any) {
      console.warn("Fallo al generar título con IA, aplicando extracción heurística:", err);
      const detected = targetType === "auto" ? detectedFormat : targetType;
      let fallback = "";
      if (detected === "debate") {
        fallback = formatDebateTitle(extractTopicFromContent(text) || "Discusión Doctrinal");
      } else if (detected === "podcast") {
        fallback = formatPodcastTitle(extractTopicFromContent(text) || "Enseñanza y Reflexión");
      } else {
        const topic = extractTopicFromContent(text);
        fallback = topic ? `Audio - ${topic}` : `Audio_${Date.now()}`;
      }
      setTitleInput(fallback);
      if (setCustomFileName) {
        setCustomFileName(fallback);
      }
      const badgeText = detected === "debate" ? "⚔️ Debate (Heurístico)" : "🎙️ Podcast (Heurístico)";
      setTitleSuccessBadge(`${badgeText}: Título asignado`);
      setTimeout(() => setTitleSuccessBadge(null), 4000);
    } finally {
      setIsGeneratingTitle(false);
    }
  };

  const [showTagGuide, setShowTagGuide] = useState<boolean>(false);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  // Build tag-to-voice mapping for the guide
  const dialogueMappings = useMemo(() => {
    return buildDialogueVoiceMappings(voices, selectedVoice, customTagMap, characterNames);
  }, [voices, selectedVoice, customTagMap, characterNames]);

  // Group sentences into dialogue-aware chunks based on slider setting (1..5) and clean reading setting
  const chunks = useMemo(() => {
    return parseDialogueChunks(text, voices, selectedVoice, sentencesPerChunk, omitParenthesesAndSymbols, customTagMap, characterNames);
  }, [text, voices, selectedVoice, sentencesPerChunk, omitParenthesesAndSymbols, customTagMap, characterNames]);

  // Audio queue and caching states
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const currentIndexRef = useRef<number>(0);
  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const [playbackState, setPlaybackState] = useState<"idle" | "playing" | "paused">("idle");
  const playbackStateRef = useRef<"idle" | "playing" | "paused">("idle");
  const [chunkAudios, setChunkAudios] = useState<Record<number, ChunkAudioState>>({});

  const updatePlaybackState = (state: "idle" | "playing" | "paused") => {
    playbackStateRef.current = state;
    setPlaybackState(state);
  };
  
  // Audio playback metrics & client playback speed (independent from TTS synthesis rate)
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const playbackRateRef = useRef<number>(1.0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0.1);
  const [isLoadingActiveChunk, setIsLoadingActiveChunk] = useState<boolean>(false);

  // Sync client playback rate with both dual audio players
  useEffect(() => {
    playbackRateRef.current = playbackRate;
    const rateToApply = playbackRate;
    const { activeAudio, inactiveAudio } = getPlayers();
    if (activeAudio) {
      try {
        activeAudio.defaultPlaybackRate = rateToApply;
        activeAudio.playbackRate = rateToApply;
      } catch (e) {}
    }
    if (inactiveAudio) {
      try {
        inactiveAudio.defaultPlaybackRate = rateToApply;
        inactiveAudio.playbackRate = rateToApply;
      } catch (e) {}
    }
  }, [playbackRate]);

  // Helper to force both players to adopt current rate
  const applyPlaybackRateToBoth = () => {
    const currentRate = playbackRateRef.current;
    if (audioRefA.current) {
      try {
        audioRefA.current.defaultPlaybackRate = currentRate;
        audioRefA.current.playbackRate = currentRate;
      } catch (e) {}
    }
    if (audioRefB.current) {
      try {
        audioRefB.current.defaultPlaybackRate = currentRate;
        audioRefB.current.playbackRate = currentRate;
      } catch (e) {}
    }
  };

  // Background synthesis state & completion notification banner
  const [allReadyBanner, setAllReadyBanner] = useState<boolean>(false);
  const hasNotifiedAllSynthesizedRef = useRef<boolean>(false);
  const syncEpochRef = useRef<number>(0);

  // Buffer assembly downloading state
  const [downloadProgress, setDownloadProgress] = useState<{
    isActive: boolean;
    current: number;
    total: number;
    phase: "fetching" | "merging" | "done";
  } | null>(null);

  // References to Dual Audio Players (Ping-Pong) for 100% click-free transitions
  const audioRefA = useRef<HTMLAudioElement | null>(null);
  const audioRefB = useRef<HTMLAudioElement | null>(null);
  const activePlayerIndexRef = useRef<0 | 1>(0);

  const activeChunkRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const audioCacheRef = useRef<Map<number, ChunkAudioState>>(new Map());
  const activeFetchesRef = useRef<Map<number, Promise<ChunkAudioState | null>>>(new Map());

  // Calculated metrics
  const synthesizedChunksCount = useMemo(() => {
    return chunks.filter((_, i) => {
      const c = chunkAudios[i];
      return c && c.blob && !c.error;
    }).length;
  }, [chunks, chunkAudios]);

  const isAllSynthesized = chunks.length > 0 && synthesizedChunksCount === chunks.length;
  const synthesisProgressPct = chunks.length > 0 ? Math.round((synthesizedChunksCount / chunks.length) * 100) : 0;

  // Helper to lazily initialize player A and player B with mobile & background playback attributes
  const getPlayers = () => {
    const currentRate = playbackRateRef.current;
    if (!audioRefA.current) {
      audioRefA.current = new Audio();
      audioRefA.current.preload = "auto";
      audioRefA.current.setAttribute("playsinline", "true");
      audioRefA.current.setAttribute("webkit-playsinline", "true");
      (audioRefA.current as any).disableRemotePlayback = false;
      audioRefA.current.defaultPlaybackRate = currentRate;
      audioRefA.current.playbackRate = currentRate;
    }
    if (!audioRefB.current) {
      audioRefB.current = new Audio();
      audioRefB.current.preload = "auto";
      audioRefB.current.setAttribute("playsinline", "true");
      audioRefB.current.setAttribute("webkit-playsinline", "true");
      (audioRefB.current as any).disableRemotePlayback = false;
      audioRefB.current.defaultPlaybackRate = currentRate;
      audioRefB.current.playbackRate = currentRate;
    }

    const activeAudio = activePlayerIndexRef.current === 0 ? audioRefA.current : audioRefB.current;
    const inactiveAudio = activePlayerIndexRef.current === 0 ? audioRefB.current : audioRefA.current;

    return { activeAudio, inactiveAudio };
  };

  // Background Audio Keep-Alive: Dual-engine (Silent HTMLAudio loop + Web Audio AudioContext)
  // Ensures iOS Safari, Android Chrome, and desktop browsers maintain active audio priority in background
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const keepAliveSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const startKeepAlive = () => {
    // 1. Looping silent HTML Audio element
    if (!keepAliveAudioRef.current) {
      const silentWavUri = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      const audio = new Audio(silentWavUri);
      audio.loop = true;
      audio.volume = 0.001; // Non-zero volume registers tab as active media session
      audio.setAttribute("playsinline", "true");
      audio.setAttribute("webkit-playsinline", "true");
      keepAliveAudioRef.current = audio;
    }
    try {
      keepAliveAudioRef.current.play().catch(() => {});
    } catch (_) {}

    // 2. Active Web Audio Context silent buffer loop (prevents OS from putting audio thread to sleep)
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        if (!audioContextRef.current || audioContextRef.current.state === "closed") {
          audioContextRef.current = new AudioCtx();
        }
        if (audioContextRef.current.state === "suspended") {
          audioContextRef.current.resume().catch(() => {});
        }
        if (!keepAliveSourceRef.current && audioContextRef.current) {
          const buffer = audioContextRef.current.createBuffer(1, audioContextRef.current.sampleRate * 2, audioContextRef.current.sampleRate);
          const source = audioContextRef.current.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          const gain = audioContextRef.current.createGain();
          gain.gain.value = 0.0001;
          source.connect(gain);
          gain.connect(audioContextRef.current.destination);
          source.start();
          keepAliveSourceRef.current = source;
        }
      }
    } catch (_) {}
  };

  const stopKeepAlive = () => {
    if (keepAliveAudioRef.current) {
      try {
        keepAliveAudioRef.current.pause();
        keepAliveAudioRef.current.currentTime = 0;
      } catch (_) {}
    }
    if (keepAliveSourceRef.current) {
      try {
        keepAliveSourceRef.current.stop();
        keepAliveSourceRef.current.disconnect();
      } catch (_) {}
      keepAliveSourceRef.current = null;
    }
  };

  // Screen Wake Lock API to prevent device screen from sleeping while actively listening
  const wakeLockRef = useRef<any>(null);

  const requestWakeLock = async () => {
    if (typeof navigator !== "undefined" && "wakeLock" in navigator && !wakeLockRef.current) {
      try {
        wakeLockRef.current = await (navigator as any).wakeLock.request("screen");
        wakeLockRef.current.addEventListener("release", () => {
          wakeLockRef.current = null;
        });
      } catch (_) {}
    }
  };

  const releaseWakeLock = () => {
    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch (_) {}
      wakeLockRef.current = null;
    }
  };

  // Helper to safely clamp volume values between 0 and 1
  const safeVolume = (v: number): number => {
    if (isNaN(v) || !isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  };

  // Clean up Blob URLs to prevent memory leaks and reset audio sources safely
  const clearAudioCache = () => {
    if (audioRefA.current) {
      audioRefA.current.onplay = null;
      audioRefA.current.onpause = null;
      audioRefA.current.onended = null;
      audioRefA.current.ontimeupdate = null;
      audioRefA.current.onerror = null;
      audioRefA.current.pause();
      audioRefA.current.removeAttribute("src");
    }
    if (audioRefB.current) {
      audioRefB.current.onplay = null;
      audioRefB.current.onpause = null;
      audioRefB.current.onended = null;
      audioRefB.current.ontimeupdate = null;
      audioRefB.current.onerror = null;
      audioRefB.current.pause();
      audioRefB.current.removeAttribute("src");
    }
    audioCacheRef.current.forEach((item) => {
      if (item.url) {
        try {
          URL.revokeObjectURL(item.url);
        } catch (e) {}
      }
    });
    audioCacheRef.current.clear();
    activeFetchesRef.current.clear();
  };

  // Sync volume with parent settings
  useEffect(() => {
    const targetVolume = safeVolume(isMuted ? 0 : volume);
    if (audioRefA.current) {
      try { audioRefA.current.volume = targetVolume; } catch (e) {}
    }
    if (audioRefB.current) {
      try { audioRefB.current.volume = targetVolume; } catch (e) {}
    }
  }, [volume, isMuted]);

  // Stop reading session completely
  const stopReading = () => {
    stopKeepAlive();
    releaseWakeLock();
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
      } catch (_) {}
    }
    if (audioRefA.current) {
      audioRefA.current.onplay = null;
      audioRefA.current.onpause = null;
      audioRefA.current.onended = null;
      audioRefA.current.ontimeupdate = null;
      audioRefA.current.onerror = null;
      audioRefA.current.pause();
      try { audioRefA.current.currentTime = 0; } catch (e) {}
    }
    if (audioRefB.current) {
      audioRefB.current.onplay = null;
      audioRefB.current.onpause = null;
      audioRefB.current.onended = null;
      audioRefB.current.ontimeupdate = null;
      audioRefB.current.onerror = null;
      audioRefB.current.pause();
      try { audioRefB.current.currentTime = 0; } catch (e) {}
    }
    updatePlaybackState("idle");
    setIsReadingActive(false);
    setCurrentTime(0);
    setDuration(0.1);
  };

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      stopReading();
      clearAudioCache();
      if (audioRefA.current) {
        audioRefA.current.pause();
        audioRefA.current = null;
      }
      if (audioRefB.current) {
        audioRefB.current.pause();
        audioRefB.current = null;
      }
      if (keepAliveAudioRef.current) {
        keepAliveAudioRef.current.pause();
        keepAliveAudioRef.current = null;
      }
    };
  }, []);

  // Smooth scroll to active chunk
  useEffect(() => {
    if (activeChunkRef.current && scrollContainerRef.current) {
      activeChunkRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [currentIndex, isReadingActive]);

  // Fetch audio for a single chunk from API with retries
  const fetchChunkAudio = useCallback((index: number, forceRetry = false): Promise<ChunkAudioState | null> => {
    if (index < 0 || index >= chunks.length) return Promise.resolve(null);

    // 1. Check in-memory cache (unless forcing a retry)
    if (!forceRetry && audioCacheRef.current.has(index)) {
      const cached = audioCacheRef.current.get(index)!;
      if (cached.url || cached.loading) {
        return Promise.resolve(cached);
      }
    }

    // 2. Check active pending fetch
    if (activeFetchesRef.current.has(index) && !forceRetry) {
      return activeFetchesRef.current.get(index)!;
    }

    // 3. Start fetching from backend with retries
    const loadingState: ChunkAudioState = { blob: null, url: "", loading: true, error: false };
    audioCacheRef.current.set(index, loadingState);
    setChunkAudios((prev) => ({ ...prev, [index]: loadingState }));

    const targetVoiceCode = chunks[index].voice ? chunks[index].voice.code : (selectedVoice?.code || "es-MX-JorgeNeural");

    const fetchPromise = (async () => {
      let retries = 5;
      let lastErr: any = null;

      for (let attempt = 1; attempt <= retries; attempt++) {
        try {
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: chunks[index].text,
              voice: targetVoiceCode,
              rate,
              pitch,
            }),
          });

          if (!res.ok) throw new Error(`HTTP error ${res.status}`);

          const blob = await res.blob();
          if (blob.size === 0) throw new Error("Audio blob is empty");
          const url = URL.createObjectURL(blob);

          const successState: ChunkAudioState = { blob, url, loading: false, error: false };
          audioCacheRef.current.set(index, successState);
          setChunkAudios((prev) => ({ ...prev, [index]: successState }));

          // Check if this chunk completes all chunks
          const completedCount = chunks.filter((_, i) => {
            const c = audioCacheRef.current.get(i);
            return c && c.blob && !c.error;
          }).length;

          if (completedCount === chunks.length && !hasNotifiedAllSynthesizedRef.current) {
            hasNotifiedAllSynthesizedRef.current = true;
            setAllReadyBanner(true);
          }

          return successState;
        } catch (err: any) {
          lastErr = err;
          console.log(`[Fragmento ${index + 1}] Reintento ${attempt}:`, err?.message || err);
          if (attempt < retries) {
            const backoffMs = Math.min(5000, 500 * Math.pow(1.6, attempt - 1) + Math.floor(Math.random() * 200));
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }
      }

      console.log(`[Fragmento ${index + 1}] No disponible tras ${retries} intentos:`, lastErr);
      const errorState: ChunkAudioState = { blob: null, url: "", loading: false, error: true };
      audioCacheRef.current.set(index, errorState);
      setChunkAudios((prev) => ({ ...prev, [index]: errorState }));
      return errorState;
    })().finally(() => {
      activeFetchesRef.current.delete(index);
    });

    activeFetchesRef.current.set(index, fetchPromise);
    return fetchPromise;
  }, [chunks, selectedVoice, rate, pitch]);

  // Priority queue calculation for full text synthesis:
  // Prioritizes immediate upcoming chunks first, then future, then preceding
  const getPriorityQueue = useCallback((): number[] => {
    const cur = currentIndexRef.current;
    const list: number[] = [];

    // 1. Current and immediate next chunks (highest priority for seamless listening)
    for (let i = 0; i <= 3; i++) {
      const idx = cur + i;
      if (idx < chunks.length) list.push(idx);
    }
    // 2. All subsequent forward chunks till the end
    for (let i = cur + 4; i < chunks.length; i++) {
      list.push(i);
    }
    // 3. Preceding chunks (from 0 to cur - 1)
    for (let i = 0; i < cur; i++) {
      list.push(i);
    }

    // Filter to only items not yet fetched and not actively in flight
    return list.filter((idx) => {
      const cached = audioCacheRef.current.get(idx);
      return !cached || (!cached.blob && !cached.loading);
    });
  }, [chunks.length]);

  // Escalonado (Staggered) single-worker lock: guarantees strictly one fragment processed at a time
  const isSynthesizingQueueRef = useRef<boolean>(false);

  const processNextEscalonado = useCallback(async () => {
    if (isSynthesizingQueueRef.current || chunks.length === 0) return;

    const queue = getPriorityQueue();
    if (queue.length === 0) {
      // Check if all chunks completed
      const allDone = chunks.every((_, i) => {
        const c = audioCacheRef.current.get(i);
        return c && c.blob && !c.error;
      });
      if (allDone && !hasNotifiedAllSynthesizedRef.current) {
        hasNotifiedAllSynthesizedRef.current = true;
        setAllReadyBanner(true);
      }
      return;
    }

    const nextIdx = queue[0];
    isSynthesizingQueueRef.current = true;

    try {
      await fetchChunkAudio(nextIdx);
    } catch (_) {
      await new Promise((r) => setTimeout(r, 400));
    } finally {
      // Calibrated high-speed pacing leveraging warm WebSocket connection pool:
      // Urgent chunks are fetched almost instantaneously (30ms),
      // and buffer chunks stream smoothly (60ms) without triggering handshakes or 429 errors
      const isUrgent = nextIdx <= currentIndexRef.current + 1;
      const staggerDelay = isUrgent ? 30 : 60;
      await new Promise((r) => setTimeout(r, staggerDelay));
      isSynthesizingQueueRef.current = false;
      // Continue orderly to next fragment
      processNextEscalonado();
    }
  }, [chunks, getPriorityQueue, fetchChunkAudio]);

  // Background Web Worker Ticker: Guarantees continuous rendering & synthesis in background tabs
  // Web Workers run in a dedicated background thread that is NOT throttled or suspended by browsers when the tab is hidden
  useEffect(() => {
    if (chunks.length === 0 || isAllSynthesized) return;

    let worker: Worker | null = null;
    let workerUrl = "";

    try {
      const workerCode = `
        let timer = null;
        self.onmessage = function(e) {
          if (e.data === 'start') {
            if (!timer) {
              timer = setInterval(function() {
                self.postMessage('tick');
              }, 250);
            }
          } else if (e.data === 'stop') {
            if (timer) {
              clearInterval(timer);
              timer = null;
            }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: "application/javascript" });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);

      worker.onmessage = (e) => {
        if (e.data === "tick") {
          // Heartbeat keeps escalonado synthesis queue active even when tab is minimized or phone is locked
          if (!isSynthesizingQueueRef.current) {
            processNextEscalonado();
          }
        }
      };

      worker.postMessage("start");
    } catch (err) {
      console.warn("Background Worker ticker fallback:", err);
    }

    return () => {
      if (worker) {
        try {
          worker.postMessage("stop");
          worker.terminate();
        } catch (_) {}
      }
      if (workerUrl) {
        try {
          URL.revokeObjectURL(workerUrl);
        } catch (_) {}
      }
    };
  }, [chunks.length, isAllSynthesized, processNextEscalonado]);

  // Continuous Full-Text Background Synthesis Engine (Staggered / Escalonado)
  useEffect(() => {
    stopReading();
    clearAudioCache();
    setChunkAudios({});
    setCurrentIndex(0);
    setAllReadyBanner(false);
    hasNotifiedAllSynthesizedRef.current = false;
    isSynthesizingQueueRef.current = false;

    if (chunks.length === 0) return;

    if (autoPlayOnMount) {
      playChunk(0);
    }

    // Launch orderly escalonado pipeline
    processNextEscalonado();
  }, [text, selectedVoice, rate, pitch, sentencesPerChunk, omitParenthesesAndSymbols, chunks, processNextEscalonado]);

  // Staggered prefetch: prioritizes immediate next chunk and wakes up escalonado runner
  const triggerPrefetch = (idx: number) => {
    const nextIdx = idx + 1;
    if (nextIdx < chunks.length) {
      const cached = audioCacheRef.current.get(nextIdx);
      if (!cached || (!cached.blob && !cached.loading)) {
        fetchChunkAudio(nextIdx);
      }
    }
    processNextEscalonado();
  };

  // Play a specific chunk using Dual Audio Players (Ping-Pong) + Pre-buffering + Micro Crossfade
  const playChunk = async (index: number) => {
    if (index < 0 || index >= chunks.length) {
      stopReading();
      return;
    }

    onSetApiError(null);
    setCurrentIndex(index);
    updatePlaybackState("playing");
    setIsReadingActive(true);
    startKeepAlive();
    requestWakeLock();

    // Media Session API: Connect with OS lockscreen, notification controls, headphones, & Bluetooth
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        const curChunk = chunks[index];
        const speakerName = curChunk?.voice?.name || selectedVoice?.name || "Lector MultiTTS";
        const displayTitle = titleInput.trim() || "Lectura en Tiempo Real";

        navigator.mediaSession.metadata = new MediaMetadata({
          title: displayTitle,
          artist: speakerName,
          album: `Fragmento ${index + 1} de ${chunks.length}`,
          artwork: [
            { src: "/favicon.ico", sizes: "96x96", type: "image/x-icon" }
          ]
        });
        navigator.mediaSession.playbackState = "playing";
      } catch (e) {}
    }

    triggerPrefetch(index);

    const targetVolume = isMuted ? 0 : volume;
    const { activeAudio, inactiveAudio } = getPlayers();

    const cached = audioCacheRef.current.get(index);

    const executePlayback = (url: string) => {
      let currentPlayingObj: HTMLAudioElement;
      let previousPlayingObj: HTMLAudioElement;

      // Check if inactive player was already preloaded with this URL
      if (inactiveAudio.src === url || (url && inactiveAudio.src.endsWith(url))) {
        // Switch active player (Ping-Pong switch)
        currentPlayingObj = inactiveAudio;
        previousPlayingObj = activeAudio;
        activePlayerIndexRef.current = activePlayerIndexRef.current === 0 ? 1 : 0;
      } else {
        currentPlayingObj = activeAudio;
        previousPlayingObj = inactiveAudio;
        if (currentPlayingObj.src !== url) {
          currentPlayingObj.pause();
          currentPlayingObj.src = url;
          currentPlayingObj.load();
        }
      }

      // Stop previous player cleanly
      if (!previousPlayingObj.paused) {
        previousPlayingObj.pause();
      }

      // Guarantee current rate on both players
      const currentRate = playbackRateRef.current;
      try {
        currentPlayingObj.defaultPlaybackRate = currentRate;
        currentPlayingObj.playbackRate = currentRate;
        previousPlayingObj.defaultPlaybackRate = currentRate;
        previousPlayingObj.playbackRate = currentRate;
      } catch (e) {}

      // Re-apply rate on play start to prevent browser reset
      currentPlayingObj.onplay = () => {
        try {
          currentPlayingObj.defaultPlaybackRate = playbackRateRef.current;
          currentPlayingObj.playbackRate = playbackRateRef.current;
        } catch (e) {}
      };

      let nextTriggered = false;

      const triggerNext = () => {
        if (nextTriggered) return;
        nextTriggered = true;
        if (index + 1 < chunks.length) {
          const pauseMatch = chunks[index]?.text?.match(/\{\{@\~(\d+)\}\}/);
          const pauseMs = pauseMatch ? parseInt(pauseMatch[1], 10) : 0;

          // In background tabs (document.hidden === true), avoid long setTimeout delays that browsers throttle!
          const effectivePause = typeof document !== "undefined" && document.hidden ? 0 : pauseMs;
          if (effectivePause > 0) {
            setTimeout(() => {
              if (playbackStateRef.current === "playing") {
                playChunk(index + 1);
              }
            }, effectivePause);
          } else {
            playChunk(index + 1);
          }
        } else {
          stopReading();
        }
      };

      currentPlayingObj.ontimeupdate = () => {
        if (getPlayers().activeAudio === currentPlayingObj) {
          setCurrentTime(currentPlayingObj.currentTime);
          setDuration(currentPlayingObj.duration || 0.1);

          // Fast dialogue handover: only attempt early handover if document is visible!
          // In background tabs / screen locked, ontimeupdate is throttled by the OS so onended takes over reliably.
          if (typeof document !== "undefined" && !document.hidden && currentPlayingObj.duration && currentPlayingObj.duration > 0.4 && !nextTriggered) {
            if (currentPlayingObj.currentTime >= currentPlayingObj.duration - 0.08) {
              triggerNext();
            }
          }
        }
      };

      currentPlayingObj.onended = () => {
        if (getPlayers().activeAudio === currentPlayingObj) {
          triggerNext();
        }
      };

      currentPlayingObj.onerror = () => {
        if (getPlayers().activeAudio === currentPlayingObj && currentPlayingObj.src && currentPlayingObj.src.startsWith("blob:")) {
          console.warn("Audio playback issue detected on chunk:", index + 1);
          setIsLoadingActiveChunk(false);
          onSetApiError("Error al reproducir el fragmento " + (index + 1));
          updatePlaybackState("paused");
        }
      };

      // Set volume and playback rate immediately before play to guarantee clear sound and correct speed
      try {
        currentPlayingObj.volume = targetVolume;
        currentPlayingObj.defaultPlaybackRate = playbackRateRef.current;
        currentPlayingObj.playbackRate = playbackRateRef.current;
      } catch (e) {}

      // Start playback immediately at full target volume
      currentPlayingObj.play().then(() => {
        setIsLoadingActiveChunk(false);
        updatePlaybackState("playing");
        applyPlaybackRateToBoth();

        // Immediately preload next chunk (index + 1) onto the now-inactive player!
        const nextIdx = index + 1;
        if (nextIdx < chunks.length) {
          fetchChunkAudio(nextIdx).then((nextCached) => {
            if (nextCached && nextCached.url && nextCached.url.startsWith("blob:")) {
              const { inactiveAudio: futureInactive } = getPlayers();
              if (futureInactive && futureInactive.src !== nextCached.url) {
                futureInactive.onerror = null;
                futureInactive.src = nextCached.url;
                futureInactive.load(); // Pre-fetches byte 0 and decodes audio header in background!
                try {
                  futureInactive.defaultPlaybackRate = playbackRateRef.current;
                  futureInactive.playbackRate = playbackRateRef.current;
                } catch (e) {}
              }
            }
          });
          // Also prefetch future chunks into memory reservoir
          triggerPrefetch(nextIdx);
        }
      }).catch((err) => {
        if (err?.name !== "AbortError") {
          console.warn("Playback start notice:", err?.message || err);
          setIsLoadingActiveChunk(false);
          updatePlaybackState("paused");
        }
      });
    };

    if (cached && cached.url && !cached.loading && !cached.error) {
      setIsLoadingActiveChunk(false);
      executePlayback(cached.url);
    } else {
      setIsLoadingActiveChunk(true);
      try {
        const fetched = await fetchChunkAudio(index, cached?.error ? true : false);
        if (fetched && fetched.url) {
          executePlayback(fetched.url);
        } else {
          throw new Error("No URL available");
        }
      } catch (err) {
        setIsLoadingActiveChunk(false);
        onSetApiError("No se pudo cargar el audio para el fragmento " + (index + 1));
        updatePlaybackState("paused");
      }
    }
  };

  // Pause reading
  const pauseReading = () => {
    stopKeepAlive();
    releaseWakeLock();
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "paused";
      } catch (_) {}
    }
    const { activeAudio, inactiveAudio } = getPlayers();
    activeAudio.pause();
    inactiveAudio.pause();
    updatePlaybackState("paused");
  };

  // Toggle Play / Pause
  const togglePlayPause = () => {
    const targetVolume = isMuted ? 0 : volume;
    const { activeAudio } = getPlayers();

    if (playbackState === "idle") {
      playChunk(0);
    } else if (playbackState === "playing") {
      pauseReading();
    } else if (playbackState === "paused") {
      const hasValidSrc = activeAudio && activeAudio.src && activeAudio.src.startsWith("blob:");
      if (hasValidSrc) {
        try {
          activeAudio.volume = targetVolume;
          applyPlaybackRateToBoth();
        } catch (e) {}
        startKeepAlive();
        requestWakeLock();
        activeAudio.play().then(() => {
          updatePlaybackState("playing");
          if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
            navigator.mediaSession.playbackState = "playing";
          }
        }).catch((err) => {
          if (err?.name !== "AbortError") {
            playChunk(currentIndex);
          }
        });
      } else {
        playChunk(currentIndex);
      }
    }
  };

  // Skip Forward
  const handleNext = () => {
    if (currentIndex < chunks.length - 1) {
      playChunk(currentIndex + 1);
    }
  };

  // Skip Backward
  const handlePrev = () => {
    if (currentIndex > 0) {
      playChunk(currentIndex - 1);
    }
  };

  // Media Session Action Handlers Hook: Enables Lockscreen, Headphone, & Bluetooth control
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    try {
      navigator.mediaSession.setActionHandler("play", () => {
        togglePlayPause();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        pauseReading();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        handlePrev();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        handleNext();
      });
      navigator.mediaSession.setActionHandler("stop", () => {
        stopReading();
      });
      navigator.mediaSession.setActionHandler("seekforward", () => {
        handleNext();
      });
      navigator.mediaSession.setActionHandler("seekbackward", () => {
        handlePrev();
      });
    } catch (e) {
      console.warn("MediaSession action handler notice:", e);
    }
  }, [chunks.length, currentIndex, playbackState]);

  // Re-acquire wake lock if page visibility changes back to visible while playing
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && playbackStateRef.current === "playing") {
        requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      releaseWakeLock();
    };
  }, []);

  // Copy tag helper
  const handleCopyTag = (tag: string) => {
    navigator.clipboard.writeText(tag);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 1500);
  };

  // Concatenate all chunk audio files sequentially and trigger download
  const handleDownloadFullAudio = async () => {
    if (chunks.length === 0) return;
    onSetApiError(null);
    
    setDownloadProgress({
      isActive: true,
      current: 0,
      total: chunks.length,
      phase: "fetching",
    });

    try {
      // Escalonado (Staggered / Sequential) rendering of missing chunks with live progress
      const finalBlobs: Blob[] = [];
      for (let i = 0; i < chunks.length; i++) {
        setDownloadProgress({
          isActive: true,
          current: i + 1,
          total: chunks.length,
          phase: "fetching",
        });

        let cached = audioCacheRef.current.get(i);
        if (!cached || !cached.blob || cached.error) {
          cached = await fetchChunkAudio(i);
        }

        if (cached && cached.blob) {
          finalBlobs.push(cached.blob);
        } else {
          throw new Error(`No se pudo obtener el audio del fragmento ${i + 1}`);
        }

        // Minimal delay between chunk downloads with warm socket pool
        await new Promise((r) => setTimeout(r, 40));
      }

      setDownloadProgress((prev) => prev ? { ...prev, phase: "merging" } : null);
      
      const arrayBuffers = await Promise.all(finalBlobs.map((b) => b.arrayBuffer()));
      const totalLength = arrayBuffers.reduce((acc, ab) => acc + ab.byteLength, 0);
      
      const combinedBuffer = new Uint8Array(totalLength);
      let offset = 0;
      for (const ab of arrayBuffers) {
        combinedBuffer.set(new Uint8Array(ab), offset);
        offset += ab.byteLength;
      }

      const mergedBlob = new Blob([combinedBuffer], { type: "audio/mpeg" });
      const mergedUrl = URL.createObjectURL(mergedBlob);

      // Determine proper file name for download
      let resolvedName = titleInput.trim() || customFileName?.trim() || "";
      if (!resolvedName) {
        if (text.includes("{{@dlg1}}") && text.includes("{{@dlg2}}")) {
          resolvedName = formatDebateTitle(extractTopicFromContent(text) || "Discusión");
        } else if (text.includes("{{@dlg3}}")) {
          resolvedName = formatPodcastTitle(extractTopicFromContent(text) || "Enseñanza");
        } else {
          const topic = extractTopicFromContent(text);
          resolvedName = topic ? `Audio - ${topic}` : `Audio_Dialogo_${Date.now()}`;
        }
        setTitleInput(resolvedName);
        if (setCustomFileName) {
          setCustomFileName(resolvedName);
        }
      }

      const safeName = sanitizeFileName(resolvedName, "Audio_Completo");

      const link = document.createElement("a");
      link.href = mergedUrl;
      link.download = `${safeName}.mp3`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setDownloadProgress((prev) => prev ? { ...prev, phase: "done" } : null);
      setTimeout(() => setDownloadProgress(null), 1500);
    } catch (err: any) {
      console.error("Concatenation failed:", err);
      onSetApiError("Error al generar el archivo de descarga completo: " + err.message);
      setDownloadProgress(null);
    }
  };



  if (chunks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 bg-slate-900/20 rounded-2xl border border-dashed border-slate-800/60 text-slate-500 text-center">
        <BookOpen className="w-10 h-10 mb-3 opacity-30 text-sky-500" />
        <p className="font-semibold text-sm">El lector en tiempo real está vacío</p>
        <p className="text-xs text-slate-600 mt-1 max-w-sm">
          Por favor, escribe o pega algún texto en la pestaña del Editor para comenzar.
        </p>
      </div>
    );
  }

  const renderTextWithBadges = (rawText: string) => {
    const parts = rawText.split(/(\{\{\@\~\d+\}\})/g);
    if (parts.length === 1) return rawText;

    return parts.map((part, index) => {
      const match = part.match(/^\{\{\@\~(\d+)\}\}$/);
      if (match) {
        const ms = parseInt(match[1], 10);
        const sec = (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 });
        return (
          <span
            key={index}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-1 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 select-none align-middle"
            title={`Pausa programada de ${ms} ms (${sec} s)`}
          >
            ⏱️ {ms}ms
          </span>
        );
      }
      return part;
    });
  };

  return (
    <div className={`flex flex-col h-full rounded-2xl border overflow-hidden space-y-0 ${
      isLight ? "bg-white border-slate-200 text-slate-900 shadow-sm" : "bg-slate-900/40 border-slate-800/60 text-slate-100"
    }`}>
      
      {/* Title Header bar */}
      <div className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isLight ? "border-slate-200 bg-slate-50/90" : "border-slate-800/60 bg-slate-900/60"
      }`}>
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-sky-500 animate-pulse" />
          <h3 className={`text-sm font-semibold uppercase tracking-wider ${
            isLight ? "text-slate-800" : "text-slate-300"
          }`}>
            Lectura en Tiempo Real (Streaming Continuo Multivoz)
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Background Playback & Rendering Mode Badge */}
          <div className={`hidden sm:flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border shadow-sm ${
            isLight
              ? "bg-slate-100 text-emerald-800 border-slate-300"
              : "bg-slate-950/80 text-emerald-300 border-slate-800"
          }`} title="Reproducción continua y renderizado garantizado en segundo plano con soporte para controles de bloqueo y auriculares">
            <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
            <span>2° Plano Activo</span>
          </div>

          {/* Continuous Synthesis Live Status Badge */}
          {isAllSynthesized ? (
            <div className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-md border shadow-sm animate-in fade-in ${
              isLight
                ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                : "bg-emerald-950/80 text-emerald-300 border-emerald-800/70"
            }`}>
              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              <span>100% Sintetizado ({chunks.length}/{chunks.length})</span>
            </div>
          ) : (
            <div className={`flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border shadow-sm ${
              isLight
                ? "bg-sky-50 text-sky-800 border-sky-200"
                : "bg-sky-950/80 text-sky-300 border-sky-800/60"
            }`}>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
              <span>Sintetizando {synthesizedChunksCount}/{chunks.length} ({synthesisProgressPct}%)</span>
            </div>
          )}

          <button
            onClick={() => {
              if (onOpenDialogueVoiceModal) {
                onOpenDialogueVoiceModal();
              } else {
                setShowTagGuide(!showTagGuide);
              }
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
              showTagGuide 
                ? isLight ? "bg-purple-100 border-purple-300 text-purple-900" : "bg-purple-950/80 border-purple-700/80 text-purple-300"
                : isLight ? "bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-700" : "bg-purple-950/40 border-purple-900/60 text-purple-300 hover:bg-purple-900/60"
            }`}
            title="Configurar y ver qué voz corresponde a cada etiqueta de diálogo (Jorge, Gerardo...)"
          >
            <Users className="w-3.5 h-3.5 text-purple-500" />
            <span>Voces de Diálogo</span>
          </button>

          <div className={`text-[11px] font-mono px-2.5 py-1 rounded-md border ${
            isLight ? "bg-slate-100 text-slate-700 border-slate-300" : "text-slate-400 bg-slate-950/80 border-slate-800"
          }`}>
            Fragmento {playbackState === "idle" ? 0 : currentIndex + 1} de {chunks.length}
          </div>
        </div>
      </div>

      {/* Global Background Synthesis Progress Bar */}
      <div className="w-full bg-slate-950/80 h-1 overflow-hidden relative border-b border-slate-800/40">
        <div 
          className={`h-full transition-all duration-300 ${
            isAllSynthesized 
              ? "bg-gradient-to-r from-emerald-500 to-teal-400 shadow-sm shadow-emerald-500/50" 
              : "bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500"
          }`}
          style={{ width: `${synthesisProgressPct}%` }}
        />
      </div>

      {/* All Synthesized Ready Toast Banner */}
      {allReadyBanner && isAllSynthesized && (
        <div className={`mx-4 mt-3 p-3.5 rounded-xl border shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${
          isLight
            ? "bg-emerald-50/90 border-emerald-300 text-emerald-950"
            : "bg-emerald-950/80 border-emerald-800/80 text-emerald-200"
        }`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg border shrink-0 ${
              isLight ? "bg-emerald-100 border-emerald-300 text-emerald-800" : "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
            }`}>
              <CheckCircle className="w-5 h-5 text-emerald-500" />
            </div>
            <div>
              <h4 className={`text-xs font-bold flex items-center gap-2 ${
                isLight ? "text-slate-900" : "text-emerald-100"
              }`}>
                ¡Todos los {chunks.length} fragmentos sintetizados con éxito!
                <span className={`text-[10px] px-2 py-0.5 rounded-full border font-mono font-bold ${
                  isLight ? "bg-emerald-100 text-emerald-900 border-emerald-300" : "bg-emerald-900/80 text-emerald-300 border-emerald-700/60"
                }`}>100%</span>
              </h4>
              <p className={`text-[11px] mt-0.5 ${isLight ? "text-slate-700" : "text-emerald-200/80"}`}>
                {titleInput ? `Listo para descargar "${titleInput}" como MP3 instantáneamente.` : "Ya puedes escuchar sin ningún retraso y descargar el audio completo en MP3 instantáneamente."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            <button
              onClick={handleDownloadFullAudio}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all active:scale-[0.97] cursor-pointer shadow-sm ${
                isLight
                  ? "bg-slate-900 hover:bg-slate-800 text-white"
                  : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
              }`}
              title="Descargar audio concatenado en formato MP3"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar MP3</span>
            </button>

            <button
              onClick={() => setAllReadyBanner(false)}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                isLight ? "text-slate-500 hover:text-slate-800 hover:bg-slate-200/60" : "text-emerald-400/70 hover:text-emerald-200 hover:bg-emerald-900/40"
              }`}
              title="Ocultar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Dialogue Tag Mappings Drawer */}
      {showTagGuide && (
        <div className="p-4 bg-purple-950/20 border-b border-purple-900/40 space-y-4 animate-in fade-in duration-200">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-300 uppercase tracking-wider flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-400" />
                Guía de Etiquetas de Diálogo (Personajes)
              </span>
              <div className="flex items-center gap-2">
                {onOpenDialogueVoiceModal && (
                  <button
                    onClick={onOpenDialogueVoiceModal}
                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-sm transition-all cursor-pointer flex items-center gap-1"
                  >
                    <span>⚙️ Personalizar Voces</span>
                  </button>
                )}
                <span className="text-[10px] text-purple-400/80 hidden sm:inline">
                  Escribe estas etiquetas para cambiar de voz automáticamente
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {Array.from(dialogueMappings.entries())
                .filter(([tag]) => /^\{\{\@dlg\d+\}\}$/.test(tag) && parseInt(tag.replace(/\D/g, ""), 10) <= 6)
                .map(([tag, voice]) => {
                  const charName = characterNames?.[tag] || (tag === "{{@dlg1}}" ? "Jorge" : tag === "{{@dlg2}}" ? "Gerardo" : tag === "{{@dlg3}}" ? "Dalia" : "");
                  return (
                    <div 
                      key={tag}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-950/80 border border-purple-900/40 text-xs"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <code className="px-2 py-0.5 rounded bg-purple-900/40 text-purple-300 font-mono text-[11px] font-bold border border-purple-800/40 shrink-0">
                          {tag}
                        </code>
                        <span className="text-slate-300 font-medium truncate">
                          {charName ? <strong className="text-purple-300 font-bold">{charName}: </strong> : null}
                          {voice?.name} ({voice?.country})
                        </span>
                      </div>
                      <button
                        onClick={() => handleCopyTag(tag)}
                        className="p-1 rounded text-purple-400 hover:text-purple-200 hover:bg-purple-900/50 transition-all ml-1 shrink-0 cursor-pointer"
                        title="Copiar etiqueta"
                      >
                        {copiedTag === tag ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Pause / Silence Tag Section */}
          <div className="pt-2 border-t border-purple-900/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-2">
                <span>⏱️</span> Etiquetas de Pausa y Silencio
              </span>
              <span className="text-[10px] text-amber-400/80">
                Pausas en milisegundos (ej. {`{{@~2000}}`} = 2.0 segundos de silencio)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { tag: "{{@~500}}", label: "Pausa 0.5s" },
                { tag: "{{@~1000}}", label: "Pausa 1.0s" },
                { tag: "{{@~2000}}", label: "Pausa 2.0s" },
                { tag: "{{@~3000}}", label: "Pausa 3.0s" },
              ].map(({ tag, label }) => (
                <div 
                  key={tag}
                  className="flex items-center justify-between p-2 rounded-xl bg-slate-950/80 border border-amber-900/40 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    <code className="px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 font-mono text-[11px] font-bold border border-amber-800/50">
                      {tag}
                    </code>
                    <span className="text-slate-400 text-[10px]">{label}</span>
                  </div>
                  <button
                    onClick={() => handleCopyTag(tag)}
                    className="p-1 rounded text-amber-400 hover:text-amber-200 hover:bg-amber-900/50 transition-all shrink-0"
                    title="Copiar etiqueta de silencio"
                  >
                    {copiedTag === tag ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Title & Metadata Management Bar for Real-Time Synthesized Audio */}
      <div className={`px-4 py-3 border-b flex flex-col gap-2.5 transition-colors ${
        isLight ? "bg-slate-100/80 border-slate-200" : "bg-slate-950/70 border-slate-800/60"
      }`}>
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className={`flex items-center gap-1.5 text-xs font-bold shrink-0 ${
              isLight ? "text-slate-800" : "text-slate-300"
            }`}>
              <Tag className="w-3.5 h-3.5 text-sky-500" />
              <span>Título del Archivo:</span>
            </div>

            <div className="relative flex-1">
              <input
                type="text"
                value={titleInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setTitleInput(val);
                  if (setCustomFileName) {
                    setCustomFileName(val);
                  }
                }}
                placeholder="ej. Debate - El Libre Albedrío o Podcast - La Fe..."
                className={`w-full border rounded-xl px-3.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-sky-500/40 transition-all font-medium pr-8 ${
                  isLight
                    ? "bg-white text-slate-900 border-slate-300 placeholder:text-slate-400 focus:border-sky-500"
                    : "bg-slate-900/90 border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:border-sky-500"
                }`}
                title="Título asignado para la descarga del archivo MP3"
              />
              {titleSuccessBadge && (
                <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-semibold flex items-center gap-1 px-2 py-0.5 rounded border animate-in fade-in shadow-sm ${
                  isLight ? "bg-emerald-100 text-emerald-900 border-emerald-300" : "bg-emerald-950/95 text-emerald-300 border-emerald-700/80"
                }`}>
                  <Check className="w-3 h-3 text-emerald-500" /> {titleSuccessBadge}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleGenerateSmartTitle("auto")}
              disabled={isGeneratingTitle || !text.trim()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-700 hover:from-purple-600 hover:to-indigo-600 text-white border border-purple-500 shadow-sm transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0 cursor-pointer active:scale-95"
              title="Analiza automáticamente si el texto es un Debate o un Podcast y genera el título correspondiente con IA"
            >
              {isGeneratingTitle ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-200" />
                  <span>Analizando con IA...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-purple-200" />
                  <span>Generar Título con IA</span>
                </>
              )}
            </button>


          </div>

          <div className={`text-[10px] font-mono flex items-center gap-1.5 shrink-0 px-2.5 py-1.5 rounded-lg border justify-between sm:justify-start ${
            isLight ? "bg-white text-slate-700 border-slate-300" : "bg-slate-900/90 text-slate-400 border-slate-800/90"
          }`}>
            <div className="flex items-center gap-1.5">
              <FileAudio className="w-3.5 h-3.5 text-sky-500" />
              <span className={isLight ? "text-slate-500" : "text-slate-500"}>Descargará como:</span>
            </div>
            <span className={`font-medium truncate max-w-[200px] ${isLight ? "text-slate-900" : "text-slate-200"}`} title={`${sanitizeFileName(titleInput || "Audio_Completo")}.mp3`}>
              {sanitizeFileName(titleInput || "Audio_Completo")}.mp3
            </span>
          </div>
        </div>

        {/* Sub-bar: Format Type Detection & Quick Format Toggles */}
        <div className={`flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t text-[11px] ${
          isLight ? "border-slate-200" : "border-slate-800/60"
        }`}>
          <div className="flex items-center gap-1.5">
            <span className={`text-[10px] ${isLight ? "text-slate-600 font-medium" : "text-slate-400"}`}>Tipo detectado:</span>
            {detectedFormat === "debate" ? (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                isLight ? "bg-amber-100 text-amber-900 border-amber-300" : "bg-amber-950/80 text-amber-300 border-amber-800/70"
              }`}>
                <MessageSquare className="w-2.5 h-2.5" /> Debate (Múltiples voces / Diálogo)
              </span>
            ) : detectedFormat === "podcast" ? (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                isLight ? "bg-sky-100 text-sky-900 border-sky-300" : "bg-sky-950/80 text-sky-300 border-sky-800/70"
              }`}>
                <Radio className="w-2.5 h-2.5" /> Podcast (Enseñanza / Locución)
              </span>
            ) : (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                isLight ? "bg-slate-200 text-slate-800 border-slate-300" : "bg-slate-800/80 text-slate-300 border-slate-700/70"
              }`}>
                <BookOpen className="w-2.5 h-2.5" /> Lectura General
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className={`text-[10px] ${isLight ? "text-slate-500 font-medium" : "text-slate-500"}`}>Formatear prefijo:</span>
            <button
              type="button"
              onClick={() => handleApplyFormatToTitle("debate")}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-all flex items-center gap-1 cursor-pointer border ${
                titleInput.toLowerCase().startsWith("debate")
                  ? isLight ? "bg-amber-100 text-amber-900 border-amber-300 font-bold shadow-sm" : "bg-amber-900/80 text-amber-200 border-amber-700 shadow-sm"
                  : isLight ? "bg-white hover:bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-800"
              }`}
              title="Aplica formato 'Debate - <Tema>' al título"
            >
              <MessageSquare className="w-2.5 h-2.5" /> Debate - ...
            </button>
            <button
              type="button"
              onClick={() => handleApplyFormatToTitle("podcast")}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-all flex items-center gap-1 cursor-pointer border ${
                titleInput.toLowerCase().startsWith("podcast")
                  ? isLight ? "bg-sky-100 text-sky-900 border-sky-300 font-bold shadow-sm" : "bg-sky-900/80 text-sky-200 border-sky-700 shadow-sm"
                  : isLight ? "bg-white hover:bg-slate-100 text-slate-700 border-slate-300" : "bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-800"
              }`}
              title="Aplica formato 'Podcast - <Tema>' al título"
            >
              <Radio className="w-2.5 h-2.5" /> Podcast - ...
            </button>
          </div>
        </div>
      </div>

      {/* Options Control Bar: Checkbox & Slider */}
      <div className={`px-4 py-3 border-b flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 transition-colors ${
        isLight ? "bg-slate-50/90 border-slate-200" : "bg-slate-950/40 border-slate-800/50"
      }`}>
        {/* Checkbox: Omit Parentheses, Symbols & Emojis */}
        <label className={`flex items-center gap-3 cursor-pointer group select-none text-xs border px-3.5 py-2 rounded-xl transition-all shadow-sm w-full lg:w-auto ${
          isLight
            ? "bg-white border-slate-200 hover:bg-slate-100/80"
            : "bg-slate-950/80 hover:bg-slate-950 border-slate-800/80 hover:border-slate-700/80"
        }`}>
          <input
            type="checkbox"
            checked={omitParenthesesAndSymbols}
            onChange={(e) => setOmitParenthesesAndSymbols(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-sky-500 focus:ring-sky-500/30 bg-white dark:bg-slate-900 cursor-pointer accent-sky-500 shrink-0"
          />
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
            <span className={`font-semibold group-hover:text-sky-500 transition-colors ${
              isLight ? "text-slate-800" : "text-slate-200"
            }`}>
              Omitir paréntesis, símbolos y emojis
            </span>
            <span className={`text-[10px] font-mono ${isLight ? "text-slate-500" : "text-slate-400"}`}>
              (Omite (...) @ # $ & * / € £ ¥ ^ &lt; &gt; \ ¶ | y emojis)
            </span>
          </div>
        </label>

        {/* Slider Control: Sentences per Request */}
        <div className="flex items-center justify-between sm:justify-end gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-sky-500 shrink-0" />
            <span className={`text-xs font-semibold whitespace-nowrap ${
              isLight ? "text-slate-800" : "text-slate-300"
            }`}>
              Lote:
            </span>
            <span className={`text-xs font-bold font-mono px-2 py-0.5 rounded-md border shadow-sm whitespace-nowrap ${
              isLight ? "text-sky-900 bg-sky-100 border-sky-300" : "text-sky-300 bg-sky-950/80 border-sky-800/60"
            }`}>
              {sentencesPerChunk} {sentencesPerChunk === 1 ? "oración" : "oraciones"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-500 font-mono font-semibold">1</span>
            <input
              type="range"
              min="1"
              max="5"
              step="1"
              value={sentencesPerChunk}
              onChange={(e) => setSentencesPerChunk(parseInt(e.target.value, 10))}
              className={`w-24 sm:w-32 accent-sky-500 h-1.5 rounded-lg appearance-none cursor-pointer border ${
                isLight ? "bg-slate-200 border-slate-300" : "bg-slate-800 border-slate-700"
              }`}
              title="Ajusta cuántas oraciones se empaquetan y envían por cada solicitud al servidor"
            />
            <span className="text-[10px] text-slate-500 font-mono font-semibold">5</span>
          </div>
        </div>
      </div>

      {/* Main Teleprompter Scroll Screen */}
      <div 
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto p-5 space-y-3 max-h-[380px] min-h-[280px] scroll-smooth custom-scrollbar ${
          isLight ? "bg-slate-50/60" : "bg-slate-950/20"
        }`}
      >
        {chunks.map((chunk, idx) => {
          const isActive = idx === currentIndex && playbackState !== "idle";
          const isRead = idx < currentIndex && playbackState !== "idle";
          const chunkState = chunkAudios[idx];
          const isBuffered = chunkState && chunkState.blob && !chunkState.loading && !chunkState.error;
          const isFetching = chunkState && chunkState.loading;

          return (
            <div
              key={idx}
              ref={isActive ? activeChunkRef : null}
              onClick={() => playChunk(idx)}
              className={`p-4 rounded-xl border text-left cursor-pointer transition-all duration-300 relative group ${
                isActive
                  ? isLight
                    ? "bg-sky-50 border-sky-400 shadow-md shadow-sky-100 ring-2 ring-sky-300"
                    : "bg-sky-950/30 border-sky-500/60 shadow-lg shadow-sky-950/30 ring-1 ring-sky-500/30"
                  : isRead
                  ? "bg-transparent border-transparent"
                  : isLight
                  ? "bg-white border-slate-200 text-slate-800 hover:bg-slate-100/80 hover:border-slate-300"
                  : "bg-slate-900/20 border-slate-800/40 text-slate-300 hover:bg-slate-900/40 hover:border-slate-800/80"
              }`}
            >
              {/* Header meta line inside block */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-mono font-semibold tracking-wider ${
                    isActive ? "text-sky-500 font-bold" : isRead ? "text-slate-400" : isLight ? "text-slate-500" : "text-slate-500"
                  }`}>
                    {chunk.startSentence === chunk.endSentence
                      ? `Oración ${chunk.startSentence}`
                      : `Oraciones ${chunk.startSentence} - ${chunk.endSentence}`}
                  </span>

                  {/* Character Voice Badge */}
                  {(() => {
                    const charName = chunk.tag && characterNames ? characterNames[chunk.tag] : (chunk.tag === "{{@dlg1}}" ? "Jorge" : chunk.tag === "{{@dlg2}}" ? "Gerardo" : chunk.tag === "{{@dlg3}}" ? "Dalia" : "");
                    return (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1.5 ${
                        isActive
                          ? isLight ? "bg-purple-100 border-purple-300 text-purple-900" : "bg-purple-950/80 border-purple-700/80 text-purple-300"
                          : isLight ? "bg-slate-100 border-slate-200 text-slate-700" : "bg-slate-950/80 border-slate-800 text-slate-400"
                      }`}>
                        <span>🎭</span>
                        {charName && <strong className="font-bold text-purple-600 dark:text-purple-300">{charName} •</strong>}
                        <span>{chunk.voice.name} ({chunk.voice.country})</span>
                        {chunk.tag && (
                          <code className="ml-1 text-[9px] text-purple-500 font-mono font-bold bg-purple-100 dark:bg-purple-900/40 px-1 rounded">
                            {chunk.tag}
                          </code>
                        )}
                      </span>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-2">
                  {isActive && (
                    <span className={`flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isLight ? "text-sky-800 bg-sky-100 border-sky-300" : "text-sky-400 bg-sky-900/50 border-sky-700/50"
                    }`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
                      Reproduciendo fragmento
                    </span>
                  )}

                  {!isActive && isBuffered && (
                    <span className={`flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      isLight ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-emerald-400/90 bg-emerald-950/40 border-emerald-800/40"
                    }`}>
                      <CheckCircle className="w-3 h-3 text-emerald-500" />
                      Sintetizado
                    </span>
                  )}

                  {!isActive && isFetching && (
                    <span className={`flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      isLight ? "text-amber-700 bg-amber-50 border-amber-200" : "text-amber-400/90 bg-amber-950/40 border-amber-800/40"
                    }`}>
                      <Loader2 className="w-3 h-3 animate-spin text-amber-500" />
                      Sintetizando...
                    </span>
                  )}

                  {!isActive && chunkState?.error && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fetchChunkAudio(idx, true);
                      }}
                      className="flex items-center gap-1 text-[10px] font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 px-2.5 py-0.5 rounded-full border border-rose-200 shadow-sm transition-all"
                      title="Haz clic para reintentar la síntesis de este fragmento"
                    >
                      <AlertCircle className="w-3 h-3 text-rose-500" />
                      <span>Reintentar</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clean segment text with dynamic font size and badges */}
              <p className={`transition-all ${getFontSizeClass()} ${
                isActive 
                  ? isLight ? "text-slate-950 font-semibold" : "text-slate-100 font-medium" 
                  : isRead 
                  ? isLight ? "text-slate-400 line-through decoration-slate-300 font-normal" : "text-slate-500 line-through decoration-slate-700/60 font-normal" 
                  : isLight ? "text-slate-800 font-normal" : "text-slate-300 font-normal"
              }`}>
                {renderTextWithBadges(chunk.text)}
              </p>
            </div>
          );
        })}
      </div>

      {/* Dynamic Teleprompter Audio Status Indicator */}
      {isLoadingActiveChunk && (
        <div className={`border-y px-4 py-2 flex items-center justify-center gap-2 text-xs transition-colors ${
          isLight ? "bg-sky-50 border-sky-200 text-sky-900" : "bg-sky-950/40 border-sky-900/40 text-sky-300"
        }`}>
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
          <span>Sintetizando fragmento actual en tiempo real...</span>
        </div>
      )}

      {/* Central control deck */}
      <div className={`p-4 border-t flex flex-col gap-4 transition-colors ${
        isLight
          ? "bg-slate-100/95 border-slate-200 text-slate-900 shadow-inner"
          : "bg-slate-900/60 border-slate-800/60 text-slate-100"
      }`}>
        
        {/* Playback Progress Indicator */}
        <div className="flex items-center gap-3">
          <span className={`text-[10px] font-mono font-medium ${isLight ? "text-slate-600" : "text-slate-500"}`}>
            {playbackState === "idle" ? "0:00" : `${Math.floor(currentTime / 60)}:${String(Math.floor(currentTime % 60)).padStart(2, "0")}`}
          </span>
          <div className={`flex-1 h-1.5 rounded-full overflow-hidden relative border ${
            isLight ? "bg-slate-200 border-slate-300" : "bg-slate-950 border-slate-900"
          }`}>
            <div 
              className={`absolute left-0 top-0 h-full rounded-full transition-all duration-100 ${
                isLight ? "bg-sky-500" : "bg-gradient-to-r from-sky-500 to-indigo-500"
              }`}
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />
          </div>
          <span className={`text-[10px] font-mono font-medium ${isLight ? "text-slate-600" : "text-slate-500"}`}>
            {playbackState === "idle" ? "0:00" : `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}`}
          </span>
        </div>

        {/* Action Controls deck */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          
          {/* Deck 1: Playback buttons + Client Playback Speed Changer */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              {/* Prev Chunk */}
              <button
                onClick={handlePrev}
                disabled={currentIndex === 0 || playbackState === "idle"}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer disabled:opacity-30 disabled:pointer-events-none active:scale-[0.96] ${
                  isLight
                    ? "bg-white text-slate-700 hover:text-slate-900 border-slate-300 hover:bg-slate-200/80 shadow-sm"
                    : "bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800 hover:bg-slate-900"
                }`}
                title="Fragmento anterior"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>

              {/* Play / Pause Toggle */}
              <button
                onClick={togglePlayPause}
                className={`p-3.5 rounded-2xl font-bold shadow-md transition-all duration-200 active:scale-[0.96] cursor-pointer ${
                  playbackState === "playing"
                    ? "bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-amber-500/10"
                    : isLight
                    ? "bg-slate-900 text-white hover:bg-slate-800 shadow-slate-900/20"
                    : "bg-sky-500 text-slate-950 hover:bg-sky-400 shadow-sky-500/10"
                }`}
                title={playbackState === "playing" ? "Pausar" : "Reproducir"}
              >
                {playbackState === "playing" ? (
                  <Pause className="w-5 h-5 stroke-[2.5px]" />
                ) : (
                  <Play className="w-5 h-5 stroke-[2.5px] fill-current" />
                )}
              </button>

              {/* Stop Button */}
              <button
                onClick={stopReading}
                disabled={playbackState === "idle"}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer disabled:opacity-30 disabled:pointer-events-none active:scale-[0.96] ${
                  isLight
                    ? "bg-white text-slate-700 hover:text-red-600 border-slate-300 hover:bg-rose-50 shadow-sm"
                    : "bg-slate-950 text-slate-400 hover:text-red-400 border-slate-850 hover:bg-slate-900"
                }`}
                title="Detener lectura"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>

              {/* Next Chunk */}
              <button
                onClick={handleNext}
                disabled={currentIndex === chunks.length - 1 || playbackState === "idle"}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer disabled:opacity-30 disabled:pointer-events-none active:scale-[0.96] ${
                  isLight
                    ? "bg-white text-slate-700 hover:text-slate-900 border-slate-300 hover:bg-slate-200/80 shadow-sm"
                    : "bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-850 hover:bg-slate-900"
                }`}
                title="Siguiente fragmento"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>

            {/* Separator */}
            <div className={`h-6 w-px hidden sm:block ${isLight ? "bg-slate-300" : "bg-slate-800/80"}`} />

            {/* Playback Rate Control Widget (Exclusivo del Reproductor en Vivo) */}
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border shadow-sm ${
              isLight ? "bg-white border-slate-300 text-slate-800" : "bg-slate-950/90 border-slate-800 text-slate-100"
            }`} title="Ajusta la velocidad de reproducción del audio ya generado sin re-sintetizarlo">
              <div className={`flex items-center gap-1.5 text-xs font-semibold ${
                isLight ? "text-slate-800" : "text-slate-300"
              }`}>
                <Gauge className="w-4 h-4 text-sky-500 shrink-0" />
                <span className={`hidden sm:inline text-[11px] font-medium ${
                  isLight ? "text-slate-600" : "text-slate-400"
                }`}>
                  Vel. Reproductor:
                </span>
              </div>

              {/* Dropdown Selector */}
              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                className={`font-mono text-xs font-bold rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer border transition-all ${
                  isLight
                    ? "bg-slate-100 border-slate-300 text-slate-900 hover:bg-slate-200"
                    : "bg-slate-900 border-slate-700/80 text-sky-300 hover:bg-slate-850"
                }`}
                title="Selecciona la velocidad de reproducción del cliente (0.5x a 3.0x). Es ajeno a la velocidad de síntesis del servidor."
              >
                <option value={0.5}>0.50x</option>
                <option value={0.75}>0.75x</option>
                <option value={1.0}>1.00x (Normal)</option>
                <option value={1.15}>1.15x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.50x</option>
                <option value={1.75}>1.75x</option>
                <option value={2.0}>2.00x</option>
                <option value={2.25}>2.25x</option>
                <option value={2.5}>2.50x</option>
                <option value={3.0}>3.00x</option>
              </select>

              {/* Quick Preset Speed Pills */}
              <div className={`hidden lg:flex items-center gap-1 ml-1 border-l pl-2 ${
                isLight ? "border-slate-300" : "border-slate-800/80"
              }`}>
                {[0.75, 1.0, 1.25, 1.5, 2.0].map((rateVal) => (
                  <button
                    key={rateVal}
                    type="button"
                    onClick={() => setPlaybackRate(rateVal)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                      playbackRate === rateVal
                        ? isLight
                          ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                          : "bg-sky-500 text-slate-950 border-sky-400 shadow-sm"
                        : isLight
                        ? "bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-300"
                        : "bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border-slate-800/60"
                    }`}
                    title={`Establecer velocidad de reproducción a ${rateVal}x`}
                  >
                    {rateVal === 1 ? "1x" : `${rateVal}x`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Deck 2: Actions - Merged Audio Download button with live synthesis state */}
          <div className="w-full sm:w-auto">
            {downloadProgress ? (
              <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs w-full justify-center ${
                isLight ? "bg-white border-slate-300 text-slate-800 shadow-sm" : "bg-slate-950/80 border-slate-800 text-slate-200"
              }`}>
                {downloadProgress.phase === "fetching" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
                    <span className="font-medium">
                      Verificando fragmentos: {downloadProgress.current} de {downloadProgress.total}...
                    </span>
                  </>
                ) : downloadProgress.phase === "merging" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                    <span className="font-medium animate-pulse">
                      Uniendo y empaquetando MP3 final...
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span className="text-emerald-600 font-semibold">
                      ¡Descarga completada con éxito!
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <button
                  onClick={handleDownloadFullAudio}
                  className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold border shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
                    isLight
                      ? "bg-slate-900 hover:bg-slate-800 text-white border-slate-800 shadow-slate-900/10"
                      : isAllSynthesized
                      ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400 font-bold"
                      : "bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-400 font-bold"
                  }`}
                  title={
                    isAllSynthesized 
                      ? "Descargar inmediatamente (todos los fragmentos ya están sintetizados en memoria)" 
                      : `Descargar audio completo (${synthesizedChunksCount} de ${chunks.length} listos)`
                  }
                >
                  <Download className="w-4 h-4" />
                  <span>{isAllSynthesized ? "Descargar MP3 (100%)" : `Descargar MP3 (${synthesisProgressPct}%)`}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

