import { useState, useEffect, useRef } from "react";
import { 
  Volume2, 
  HelpCircle, 
  Play, 
  Pause, 
  Sparkles, 
  RefreshCw, 
  X, 
  VolumeX, 
  Sliders, 
  FileAudio,
  AlertCircle,
  CheckCircle2,
  Users,
  Copy,
  Check,
  Sun,
  Moon
} from "lucide-react";
import { Voice, HistoryItem, splitIntoChunks } from "./types";
import { parseDialogueSegmentsForSynthesis, removeMultiTTSHeaderTags, removeImageTags, cleanPastedOrEnteredText } from "./utils/dialogue";
import { extractTopicFromContent, formatDebateTitle, formatPodcastTitle, sanitizeFileName } from "./utils/titleUtils";
import VoiceSelector from "./components/VoiceSelector";
import HistoryPanel from "./components/HistoryPanel";
import AudioVisualizer from "./components/AudioVisualizer";
import RealTimeReader from "./components/RealTimeReader";
import EpubChapterPanel, { LoadedDocument } from "./components/EpubChapterPanel";
import TextReplaceTool from "./components/TextReplaceTool";
import DialogueVoiceManagerModal, { DEFAULT_DIALOGUE_CHARACTER_NAMES } from "./components/DialogueVoiceManagerModal";
import BatchFragmentsSynthesizer from "./components/BatchFragmentsSynthesizer";

export default function App() {
  // Theme & Reading Font Size Persistence States
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    return (localStorage.getItem("multitts_theme") as "dark" | "light") || "dark";
  });
  const [fontSize, setFontSize] = useState<"sm" | "md" | "lg" | "xl" | "2xl">(() => {
    return (localStorage.getItem("multitts_font_size") as "sm" | "md" | "lg" | "xl" | "2xl") || "lg";
  });

  useEffect(() => {
    localStorage.setItem("multitts_theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("multitts_font_size", fontSize);
  }, [fontSize]);

  const isLight = theme === "light";

  // Voice & Service States
  const [voices, setVoices] = useState<Voice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<Voice | null>(null);
  const [isLoadingVoices, setIsLoadingVoices] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Tabs / Reader Modes
  const [activeTab, setActiveTab] = useState<"editor" | "reader" | "batch">("editor");
  const [isReadingActive, setIsReadingActive] = useState(false);

  // Loaded EPUB/PDF Document Persistence States
  const [loadedDoc, setLoadedDoc] = useState<LoadedDocument | null>(null);
  const [selectedChapterIndex, setSelectedChapterIndex] = useState<number>(0);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [isSchemeOpen, setIsSchemeOpen] = useState<boolean>(true);

  // Synthesis Parameters
  const [text, setText] = useState("");
  const [omitParenthesesAndSymbols, setOmitParenthesesAndSymbols] = useState<boolean>(true); // Active by default
  const [rate, setRate] = useState<number>(1.10); // Speed: 0.5x to 2.0x (default 1.10x)
  const [pitch, setPitch] = useState<number>(0); // Pitch shift: -15Hz to +15Hz
  const [volume, setVolume] = useState<number>(0.8); // Client side playback volume
  const [isMuted, setIsMuted] = useState(false);

  // Active Playback States
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthesisProgress, setSynthesisProgress] = useState<string | null>(null);
  const [currentAudioUrl, setCurrentAudioUrl] = useState<string | null>(null);
  const [currentlyPlayingId, setCurrentlyPlayingId] = useState<string | null>(null);
  const [customFileName, setCustomFileName] = useState("");
  const [isCopied, setIsCopied] = useState(false);
  const [autoPlayRealTime, setAutoPlayRealTime] = useState(false);

  // Automatic Cleaning Feedback Notice
  const [cleanNotice, setCleanNotice] = useState<string | null>(null);

  // Text Replace & Delete Tool Drawer State
  const [showReplaceTool, setShowReplaceTool] = useState<boolean>(false);

  // Dialogue Voice Mappings & Character Names State
  const [showDialogueVoiceModal, setShowDialogueVoiceModal] = useState<boolean>(false);
  const [customTagMap, setCustomTagMap] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("multitts_dialogue_custom_mappings");
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const [characterNames, setCharacterNames] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("multitts_character_names");
      return saved ? JSON.parse(saved) : DEFAULT_DIALOGUE_CHARACTER_NAMES;
    } catch (e) {
      return DEFAULT_DIALOGUE_CHARACTER_NAMES;
    }
  });

  const handleUpdateCustomTagMap = (mappings: Record<string, string>) => {
    setCustomTagMap(mappings);
    localStorage.setItem("multitts_dialogue_custom_mappings", JSON.stringify(mappings));
  };

  const handleUpdateCharacterNames = (names: Record<string, string>) => {
    setCharacterNames(names);
    localStorage.setItem("multitts_character_names", JSON.stringify(names));
  };

  const handleCopyText = async () => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error("Error al copiar al portapapeles:", err);
    }
  };

  // History & Storage
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // DOM Refs
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Word & Character count
  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  // 1. Fetch voices list from server on mount with auto-retry
  const fetchVoices = async (retries = 3, delay = 1000) => {
    try {
      setIsLoadingVoices(true);
      setApiError(null);
      const res = await fetch("/api/voices");
      if (!res.ok) throw new Error("No se pudo obtener la lista de voces del servidor.");
      const data: Voice[] = await res.json();
      setVoices(data);
      
      // Select Jorge from Mexico as default voice
      const defaultVoice = 
        data.find(v => v.code === "es-MX-JorgeNeural") || 
        data.find(v => v.name.toLowerCase().includes("jorge")) ||
        data.find(v => v.code === "es-ES-ElviraNeural") || 
        data[0] || 
        null;
      
      setSelectedVoice(defaultVoice);
      setApiError(null);
    } catch (err: any) {
      console.error("Error fetching voices:", err);
      if (retries > 0) {
        setTimeout(() => fetchVoices(retries - 1, delay * 1.5), delay);
      } else {
        setApiError("El servidor tardó en responder. Por favor haz clic en 'Reintentar' para cargar las voces.");
      }
    } finally {
      setIsLoadingVoices(false);
    }
  };

  useEffect(() => {
    fetchVoices();
  }, []);

  // 2. Load History from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem("tts_history");
    if (saved) {
      try {
        const parsed: HistoryItem[] = JSON.parse(saved);
        const cleaned = parsed.map(item => ({
          ...item,
          audioUrl: ""
        }));
        setHistory(cleaned);
      } catch (e) {
        console.error("Error parsing history:", e);
      }
    }
  }, []);

  // 3. Keep audio volume synced with state
  useEffect(() => {
    if (audioRef.current) {
      try {
        const targetVol = Math.max(0, Math.min(1, isMuted ? 0 : volume));
        audioRef.current.volume = targetVol;
      } catch (e) {}
    }
  }, [volume, isMuted]);

  // Set up audio listeners safely
  const initAudioListeners = (audio: HTMLAudioElement, idToSync: string | null) => {
    audio.onplay = () => {
      setIsPlaying(true);
      if (idToSync) setCurrentlyPlayingId(idToSync);
    };
    audio.onpause = () => {
      setIsPlaying(false);
      setCurrentlyPlayingId(null);
    };
    audio.onended = () => {
      setIsPlaying(false);
      setCurrentlyPlayingId(null);
    };
    audio.onerror = (e) => {
      if (audio.src && audio.src.startsWith("blob:")) {
        console.warn("Audio playback issue:", e);
        setIsPlaying(false);
        setCurrentlyPlayingId(null);
        setApiError("Error de reproducción de audio.");
      }
    };
  };

  // Helper to handle text updates and automatically strip [IMAGEN: ...] image tags and MultiTTS header code
  const handleTextChange = (rawText: string) => {
    const hasImageTags = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/i.test(rawText);
    const cleaned = cleanPastedOrEnteredText(rawText);
    setText(cleaned);
    if (hasImageTags) {
      setCleanNotice("🗑️ Se eliminaron automáticamente las etiquetas [IMAGEN: ...]");
      setTimeout(() => setCleanNotice(null), 3500);
    }
  };

  // EPUB Chapter Selection Handler
  const handleSelectEpubChapterText = (chapterText: string, chapterTitle: string, bookTitle: string) => {
    handleTextChange(chapterText);
    if (chapterTitle && bookTitle) {
      setCustomFileName(`${bookTitle} - ${chapterTitle}`);
    }
    if (activeTab === "reader") {
      setAutoPlayRealTime(true);
    }
  };

  // Play a specific history item
  const handlePlayHistory = async (item: HistoryItem) => {
    try {
      setApiError(null);
      
      if (audioRef.current) {
        audioRef.current.onplay = null;
        audioRef.current.onpause = null;
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
      }

      let playUrl = item.audioUrl;
      if (!playUrl) {
        setIsSynthesizing(true);
        setSynthesisProgress("Preparando re-síntesis...");
        
        const itemDefaultVoice = voices.find(v => v.code === item.voiceCode) || selectedVoice;
        const segments = parseDialogueSegmentsForSynthesis(item.text, voices, itemDefaultVoice, omitParenthesesAndSymbols, customTagMap, characterNames);
        const blobs: Blob[] = [];
        for (let index = 0; index < segments.length; index++) {
          const seg = segments[index];
          setSynthesisProgress(`Sintetizando parte ${index + 1} de ${segments.length} (${seg.voiceName})...`);

          const response = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: seg.text,
              voice: seg.voiceCode,
              rate: item.rate,
              pitch: item.pitch,
            }),
          });

          if (!response.ok) throw new Error(`No se pudo re-sintetizar la parte ${index + 1} del audio.`);
          blobs.push(await response.blob());
          await new Promise((r) => setTimeout(r, 50)); // Polite escalonado delay
        }
        const combinedBlob = new Blob(blobs, { type: "audio/mpeg" });
        playUrl = URL.createObjectURL(combinedBlob);
        
        const updated = history.map(h => h.id === item.id ? { ...h, audioUrl: playUrl } : h);
        setHistory(updated);
      }

      const audio = new Audio(playUrl);
      audio.setAttribute("playsinline", "true");
      audio.setAttribute("webkit-playsinline", "true");
      audioRef.current = audio;
      audio.volume = isMuted ? 0 : volume;
      initAudioListeners(audio, item.id);

      if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
        try {
          const voiceObj = voices.find(v => v.code === item.voiceCode);
          navigator.mediaSession.metadata = new MediaMetadata({
            title: item.title || "Audio Histórico",
            artist: voiceObj?.name || "Voz Neural",
            album: "MultiTTS Pro",
            artwork: [{ src: "/favicon.ico", sizes: "96x96", type: "image/x-icon" }]
          });
          navigator.mediaSession.playbackState = "playing";
        } catch (_) {}
      }
      
      try {
        await audio.play();
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          console.warn("History playback notice:", err);
        }
      }
    } catch (err: any) {
      console.error("History playback error:", err);
      setApiError("No se pudo reproducir este elemento histórico: " + err.message);
    } finally {
      setIsSynthesizing(false);
      setSynthesisProgress(null);
    }
  };

  const handlePauseHistory = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const handleDeleteHistory = (id: string) => {
    const item = history.find(h => h.id === id);
    if (item && item.audioUrl) {
      URL.revokeObjectURL(item.audioUrl);
    }
    const filtered = history.filter(h => h.id !== id);
    setHistory(filtered);
    localStorage.setItem("tts_history", JSON.stringify(filtered));

    if (currentlyPlayingId === id) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setCurrentlyPlayingId(null);
    }
  };

  const handleClearAllHistory = () => {
    history.forEach(item => {
      if (item.audioUrl) URL.revokeObjectURL(item.audioUrl);
    });
    setHistory([]);
    localStorage.removeItem("tts_history");

    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setCurrentlyPlayingId(null);
  };

  const handleLoadText = (newText: string) => {
    handleTextChange(newText);
  };

  const handleSaveToHistory = (item: HistoryItem) => {
    setHistory(prev => {
      const updated = [item, ...prev.filter(h => h.id !== item.id)];
      try {
        localStorage.setItem("tts_history", JSON.stringify(updated.map(i => ({ ...i, audioUrl: "" }))));
      } catch (e) {}
      return updated;
    });
  };

  return (
    <div className={`min-h-screen flex flex-col font-sans transition-colors duration-200 ${
      isLight ? "bg-slate-100 text-slate-900 selection:bg-sky-200" : "bg-slate-950 text-slate-100 selection:bg-sky-500/30 selection:text-sky-200"
    }`}>
      
      {/* Background visual accent */}
      <div className={`absolute top-0 left-1/4 w-[500px] h-[500px] rounded-full blur-[120px] pointer-events-none ${
        isLight ? "bg-sky-200/40" : "bg-sky-500/10"
      }`} />

      {/* Header Bar */}
      <header className={`border-b sticky top-0 z-40 px-4 py-3 sm:px-6 backdrop-blur-md transition-colors ${
        isLight ? "bg-white/90 border-slate-200 text-slate-900 shadow-sm" : "bg-slate-950/80 border-slate-900/80 text-slate-100"
      }`}>
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 shadow-md shadow-sky-950/20">
              <FileAudio className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className={`text-base font-bold tracking-tight flex items-center gap-2 ${
                isLight ? "text-slate-900" : "text-white"
              }`}>
                MultiTTS <span className="text-[10px] uppercase font-semibold bg-sky-500/20 text-sky-600 dark:text-sky-400 px-1.5 py-0.5 rounded-md border border-sky-500/20">PRO</span>
              </h1>
              <p className={`text-[10px] ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                Lector de Voz Neuronal Hispano
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Font size adjuster */}
            <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-mono font-bold ${
              isLight ? "bg-slate-100 border-slate-200 text-slate-800" : "bg-slate-900 border-slate-800 text-slate-200"
            }`}>
              <span className="text-[10px] text-slate-400 mr-1 hidden sm:inline font-sans font-medium">Letra:</span>
              <button
                onClick={() => {
                  const sizes: Array<"sm" | "md" | "lg" | "xl" | "2xl"> = ["sm", "md", "lg", "xl", "2xl"];
                  const curIdx = sizes.indexOf(fontSize);
                  if (curIdx > 0) setFontSize(sizes[curIdx - 1]);
                }}
                disabled={fontSize === "sm"}
                className="px-1.5 py-0.5 rounded hover:bg-sky-500/20 text-sky-500 disabled:opacity-30 cursor-pointer transition-colors"
                title="Reducir tamaño de letra del lector"
              >
                A-
              </button>
              <span className="px-1 text-[11px] text-sky-500">{fontSize.toUpperCase()}</span>
              <button
                onClick={() => {
                  const sizes: Array<"sm" | "md" | "lg" | "xl" | "2xl"> = ["sm", "md", "lg", "xl", "2xl"];
                  const curIdx = sizes.indexOf(fontSize);
                  if (curIdx < sizes.length - 1) setFontSize(sizes[curIdx + 1]);
                }}
                disabled={fontSize === "2xl"}
                className="px-1.5 py-0.5 rounded hover:bg-sky-500/20 text-sky-500 disabled:opacity-30 cursor-pointer transition-colors"
                title="Aumentar tamaño de letra del lector"
              >
                A+
              </button>
            </div>

            {/* Theme Toggle Button */}
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                isLight
                  ? "bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200"
                  : "bg-slate-900 border-slate-800 text-amber-300 hover:bg-slate-800"
              }`}
              title={theme === "dark" ? "Cambiar a Tema Claro" : "Cambiar a Tema Oscuro"}
            >
              {theme === "dark" ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Tema Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Tema Oscuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 relative z-10">
        
        {/* Error Notification Alert */}
        {apiError && (
          <div className={`lg:col-span-12 p-3.5 border rounded-xl flex items-start sm:items-center justify-between gap-3 text-sm animate-fade-in shadow-sm ${
            isLight
              ? "bg-rose-50/90 border-rose-200 text-rose-900"
              : "bg-rose-950/40 border-rose-800/60 text-rose-200"
          }`}>
            <div className="flex items-center gap-3">
              <AlertCircle className={`w-5 h-5 shrink-0 ${isLight ? "text-rose-600" : "text-rose-400"}`} />
              <div>
                <span className="font-semibold">Estado de Conexión:</span> {apiError}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => fetchVoices()}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isLight
                    ? "bg-white border-rose-300 text-rose-800 hover:bg-rose-100"
                    : "bg-rose-900/40 border-rose-700/60 text-rose-200 hover:bg-rose-800/60"
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reintentar
              </button>
              <button 
                onClick={() => setApiError(null)}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  isLight ? "text-rose-700 hover:bg-rose-200/60" : "text-rose-400 hover:bg-rose-900/40"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Left Bento Column (Document + Reader / Editor) */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          
          {/* EPUB / PDF Book Upload & Persistent Chapter Index Panel */}
          <EpubChapterPanel
            doc={loadedDoc}
            setDoc={setLoadedDoc}
            selectedChapterIndex={selectedChapterIndex}
            setSelectedChapterIndex={setSelectedChapterIndex}
            selectedIndices={selectedIndices}
            setSelectedIndices={setSelectedIndices}
            isMultiSelectMode={isMultiSelectMode}
            setIsMultiSelectMode={setIsMultiSelectMode}
            isSchemeOpen={isSchemeOpen}
            setIsSchemeOpen={setIsSchemeOpen}
            onSelectChapterText={handleSelectEpubChapterText}
            currentText={text}
            theme={theme}
          />

          {/* Persistent Quick Action Bar: Replace & Delete Words Tool Toggle */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setShowReplaceTool(!showReplaceTool)}
              className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer shadow-sm ${
                showReplaceTool
                  ? isLight ? "bg-sky-50 border-sky-300 text-sky-950" : "bg-sky-950/60 border-sky-700/80 text-sky-200"
                  : isLight ? "bg-white border-slate-200 text-slate-800 hover:bg-slate-100" : "bg-slate-900/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/80"
              }`}
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-500" />
                <span>🔍 Reemplazar y Eliminar Palabras en el Texto</span>
              </div>
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                showReplaceTool
                  ? isLight ? "bg-sky-200 border-sky-300 text-sky-900" : "bg-sky-900 text-sky-200 border-sky-700"
                  : isLight ? "bg-slate-100 text-slate-600 border-slate-200" : "bg-slate-800 text-slate-400 border-slate-700"
              }`}>
                {showReplaceTool ? "Ocultar Herramienta ▲" : "Abrir Herramienta ▼"}
              </span>
            </button>
          </div>

          {/* Text Replace & Delete Drawer */}
          {showReplaceTool && (
            <TextReplaceTool
              text={text}
              onTextChange={handleTextChange}
              theme={theme}
            />
          )}

          {/* Streamlined Navigation Tabs */}
          <div className={`flex flex-col sm:flex-row p-1.5 rounded-2xl border shadow-md gap-1 ${
            isLight ? "bg-white border-slate-200" : "bg-slate-900/60 border-slate-800/60"
          }`}>
            <button
              onClick={() => {
                setActiveTab("editor");
                setAutoPlayRealTime(false);
                if (isReadingActive) {
                  setIsReadingActive(false);
                }
              }}
              className={`flex-1 py-3 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === "editor"
                  ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-slate-950 font-bold shadow-md"
                  : isLight ? "text-slate-600 hover:text-slate-900" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              ✍️ Editor y Diálogos
            </button>
            <button
              onClick={() => {
                setActiveTab("reader");
                if (isReadingActive) {
                  setIsReadingActive(false);
                }
              }}
              className={`flex-1 py-3 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === "reader"
                  ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-slate-950 font-bold shadow-md"
                  : isLight ? "text-slate-600 hover:text-slate-900" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🗣️ Modo Lectura y Escucha
            </button>
            <button
              onClick={() => {
                setActiveTab("batch");
                setAutoPlayRealTime(false);
                if (isReadingActive) {
                  setIsReadingActive(false);
                }
              }}
              className={`flex-1 py-3 text-xs sm:text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === "batch"
                  ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-slate-950 font-bold shadow-md"
                  : isLight ? "text-slate-600 hover:text-slate-900" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              📦 Fragmentos (A, B, C...)
            </button>
          </div>

          {activeTab === "editor" ? (
            /* Rich Editor Panel */
            <div className={`rounded-2xl border p-5 space-y-4 flex flex-col justify-between ${
              isLight ? "bg-white border-slate-200 shadow-sm" : "bg-slate-900/40 border-slate-800/60"
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-500" />
                  <h2 className={`font-semibold text-sm uppercase tracking-wider ${
                    isLight ? "text-slate-800" : "text-slate-200"
                  }`}>
                    Editor de Texto
                  </h2>
                </div>
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <button
                    onClick={() => setShowDialogueVoiceModal(true)}
                    className="text-xs text-purple-600 dark:text-purple-300 hover:text-purple-700 transition-colors flex items-center gap-1.5 bg-purple-500/10 hover:bg-purple-500/20 px-2.5 py-1 rounded-lg border border-purple-500/30 cursor-pointer font-semibold shadow-sm"
                    title="Configurar qué voces leen cada personaje (Jorge, Gerardo, etc.) y etiquetas de diálogo"
                  >
                    <Users className="w-3.5 h-3.5 text-purple-500" />
                    <span>Voces de Diálogo</span>
                  </button>
                  <button
                    onClick={handleCopyText}
                    disabled={!text.trim()}
                    className="text-xs text-sky-500 hover:text-sky-600 transition-colors flex items-center gap-1 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1 rounded-lg border border-sky-500/20 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    title="Copiar texto al portapapeles"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-300 font-semibold">¡Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar texto</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => setText("")}
                    className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    Limpiar Editor
                  </button>
                </div>
              </div>

              {/* Automatic Cleaning Notification Alert */}
              {cleanNotice && (
                <div className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in ${
                  isLight 
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800" 
                    : "bg-emerald-950/60 border-emerald-800/80 text-emerald-200"
                }`}>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{cleanNotice}</span>
                  </div>
                  <button 
                    onClick={() => setCleanNotice(null)}
                    className="p-1 hover:opacity-75 transition-opacity cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Main Textarea */}
              <div className="relative group">
                <textarea
                  value={text}
                  onChange={(e) => handleTextChange(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text");
                    if (!pasted) return;

                    const hasImageTags = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/i.test(pasted);
                    const hasHeaderTags = /\{\{\@\+[^}]*\}\}/i.test(pasted);

                    if (hasImageTags || hasHeaderTags) {
                      e.preventDefault();
                      const cleanedPasted = cleanPastedOrEnteredText(pasted);
                      const target = e.currentTarget;
                      const start = target.selectionStart ?? 0;
                      const end = target.selectionEnd ?? 0;
                      const currentVal = target.value;
                      const newVal = currentVal.substring(0, start) + cleanedPasted + currentVal.substring(end);
                      handleTextChange(newVal);

                      if (hasImageTags) {
                        setCleanNotice("🗑️ Se eliminaron automáticamente las etiquetas [IMAGEN: ...] del texto pegado");
                        setTimeout(() => setCleanNotice(null), 3500);
                      }

                      setTimeout(() => {
                        if (target) {
                          target.selectionStart = target.selectionEnd = start + cleanedPasted.length;
                        }
                      }, 0);
                    }
                  }}
                  placeholder="Pega o escribe tu texto aquí para comenzar la lectura..."
                  className={`w-full h-48 sm:h-56 resize-none rounded-xl border p-4 transition-all text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 ${
                    isLight
                      ? "bg-slate-50 text-slate-900 border-slate-200 placeholder:text-slate-400"
                      : "bg-slate-950/60 text-slate-200 border-slate-800/80 placeholder:text-slate-600"
                  }`}
                />
                <div className={`absolute bottom-3 right-3 text-[10px] font-mono px-2 py-0.5 rounded border shadow-sm ${
                  isLight ? "bg-white text-slate-600 border-slate-200" : "bg-slate-900/80 text-slate-500 border-slate-800/60"
                }`}>
                  {wordCount} palabras | {charCount.toLocaleString()} caracteres <span className="text-emerald-500 font-semibold">(Sin límite)</span>
                </div>
              </div>

              {/* Checkbox: Omit Parentheses, Symbols & Emojis */}
              <label className={`flex items-center gap-3 cursor-pointer group select-none text-xs border px-3.5 py-2.5 rounded-xl transition-all shadow-sm w-full ${
                isLight ? "bg-slate-50 border-slate-200 hover:bg-slate-100" : "bg-slate-950/80 border-slate-800/80 hover:bg-slate-950"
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

              {/* Streamlined Single Primary Action Button */}
              <div className="pt-2">
                <button
                  onClick={() => {
                    setAutoPlayRealTime(true);
                    setActiveTab("reader");
                  }}
                  disabled={!text.trim()}
                  className="w-full py-3.5 rounded-xl font-bold bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-slate-950 shadow-lg shadow-sky-500/20 active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2 text-sm cursor-pointer"
                  title="Sintetiza y pasa al modo de lectura guiada con resaltado en tiempo real"
                >
                  <Sparkles className="w-4 h-4 fill-current" />
                  <span>🗣️ Sintetizar y Comenzar Lectura ⚡</span>
                </button>
              </div>
            </div>
          ) : activeTab === "reader" ? (
            /* Immersive Real-Time Reader */
            <RealTimeReader
              text={text}
              voices={voices}
              selectedVoice={selectedVoice}
              rate={rate}
              pitch={pitch}
              volume={volume}
              isMuted={isMuted}
              onSetApiError={setApiError}
              isReadingActive={isReadingActive}
              setIsReadingActive={setIsReadingActive}
              omitParenthesesAndSymbols={omitParenthesesAndSymbols}
              setOmitParenthesesAndSymbols={setOmitParenthesesAndSymbols}
              customFileName={customFileName}
              setCustomFileName={setCustomFileName}
              autoPlayOnMount={autoPlayRealTime}
              theme={theme}
              fontSize={fontSize}
              setFontSize={setFontSize}
              customTagMap={customTagMap}
              characterNames={characterNames}
              onOpenDialogueVoiceModal={() => setShowDialogueVoiceModal(true)}
            />
          ) : (
            /* Batch Multiple Fragments Synthesizer */
            <BatchFragmentsSynthesizer
              voices={voices}
              selectedVoice={selectedVoice}
              rate={rate}
              pitch={pitch}
              omitParenthesesAndSymbols={omitParenthesesAndSymbols}
              customTagMap={customTagMap}
              characterNames={characterNames}
              theme={theme}
              onSetApiError={setApiError}
              onSaveToHistory={handleSaveToHistory}
              onOpenDialogueVoiceModal={() => setShowDialogueVoiceModal(true)}
            />
          )}

          {/* Speech Fine-Tuning Controls Panel */}
          <div className={`rounded-2xl border p-5 space-y-5 ${
            isLight ? "bg-white border-slate-200 shadow-sm text-slate-900" : "bg-slate-900/40 border-slate-800/60 text-slate-100"
          }`}>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-500" />
              <h2 className={`font-semibold text-sm uppercase tracking-wider ${
                isLight ? "text-slate-800" : "text-slate-200"
              }`}>
                Ajustes de Prosodia Neuronal
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Speed Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-medium ${isLight ? "text-slate-700" : "text-slate-300"}`}>Velocidad de Lectura</span>
                  <span className="font-mono text-sky-500 font-semibold">{rate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={rate}
                  onChange={(e) => setRate(parseFloat(e.target.value))}
                  className={`w-full accent-sky-500 h-1.5 cursor-pointer rounded-lg appearance-none border ${
                    isLight ? "bg-slate-100 border-slate-200" : "bg-slate-950 border-slate-900"
                  }`}
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Lento (0.5x)</span>
                  <button onClick={() => setRate(1.10)} className="hover:text-sky-500 transition-colors cursor-pointer">
                    Predeterminado (1.10x)
                  </button>
                  <span>Rápido (2.0x)</span>
                </div>
              </div>

              {/* Pitch Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-medium ${isLight ? "text-slate-700" : "text-slate-300"}`}>Tono de Voz</span>
                  <span className="font-mono text-sky-500 font-semibold">
                    {pitch > 0 ? `+${pitch}` : pitch} Hz
                  </span>
                </div>
                <input
                  type="range"
                  min="-15"
                  max="15"
                  step="1"
                  value={pitch}
                  onChange={(e) => setPitch(parseInt(e.target.value))}
                  className={`w-full accent-sky-500 h-1.5 cursor-pointer rounded-lg appearance-none border ${
                    isLight ? "bg-slate-100 border-slate-200" : "bg-slate-950 border-slate-900"
                  }`}
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Grave (-15Hz)</span>
                  <button onClick={() => setPitch(0)} className="hover:text-sky-500 transition-colors cursor-pointer">
                    Normal (0Hz)
                  </button>
                  <span>Agudo (+15Hz)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Dynamic Waves Visualizer */}
          <AudioVisualizer isPlaying={isPlaying || isReadingActive} theme={theme} />
        </section>

        {/* Right Bento Column (Voices Selection panel & Saved History logs) */}
        <section className="lg:col-span-5 flex flex-col gap-6">
          
          {/* Main voices list selection */}
          <div className="h-full">
            {isLoadingVoices ? (
              <div className={`h-[400px] rounded-2xl border flex flex-col justify-center items-center text-slate-500 ${
                isLight ? "bg-white border-slate-200" : "bg-slate-900/40 border-slate-800/60"
              }`}>
                <RefreshCw className="w-8 h-8 animate-spin mb-3 text-sky-500" />
                <p className="text-sm">Cargando catálogo de voces...</p>
                <p className="text-xs text-slate-500 mt-1">Conectando con el servicio Microsoft Cloud</p>
              </div>
            ) : voices.length === 0 ? (
              <div className={`h-[400px] rounded-2xl border flex flex-col justify-center items-center text-center p-6 ${
                isLight ? "bg-white border-slate-200 text-slate-600" : "bg-slate-900/40 border-slate-800/60 text-slate-400"
              }`}>
                <AlertCircle className="w-10 h-10 mb-3 text-amber-500 opacity-80" />
                <p className="text-sm font-semibold">No se cargaron las voces</p>
                <p className="text-xs mt-1 mb-4 opacity-75">El servidor proxy se encuentra listo.</p>
                <button
                  onClick={() => fetchVoices()}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold border flex items-center gap-2 transition-all cursor-pointer shadow-sm ${
                    isLight
                      ? "bg-slate-900 text-white border-slate-800 hover:bg-slate-800"
                      : "bg-sky-600 text-white border-sky-500 hover:bg-sky-500"
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Cargar Voces Ahora
                </button>
              </div>
            ) : (
              <VoiceSelector
                voices={voices}
                selectedVoice={selectedVoice}
                onSelectVoice={setSelectedVoice}
                theme={theme}
                customTagMap={customTagMap}
              />
            )}
          </div>

          {/* History records */}
          <HistoryPanel
            history={history}
            currentlyPlayingId={currentlyPlayingId}
            onPlayHistory={handlePlayHistory}
            onPauseHistory={handlePauseHistory}
            onDeleteHistory={handleDeleteHistory}
            onLoadText={handleLoadText}
            onClearAll={handleClearAllHistory}
            theme={theme}
          />
        </section>

      </main>

      {/* Footer information bar */}
      <footer className={`border-t py-6 mt-12 transition-colors ${
        isLight ? "bg-white border-slate-200 text-slate-500" : "bg-slate-950/40 border-slate-900 text-slate-600"
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <p>© 2026 MultiTTS Lector Inteligente. Desarrollado con Microsoft Cognitive Services Proxy.</p>
          <div className="flex items-center gap-4">
            <span>Privacidad local al 100%</span>
            <span>•</span>
            <span>Soporte SSML</span>
          </div>
        </div>
      </footer>

      {/* Dialogue Voice Mapping & Character Management Modal */}
      <DialogueVoiceManagerModal
        isOpen={showDialogueVoiceModal}
        onClose={() => setShowDialogueVoiceModal(false)}
        voices={voices}
        customTagMap={customTagMap}
        onUpdateCustomTagMap={handleUpdateCustomTagMap}
        characterNames={characterNames}
        onUpdateCharacterNames={handleUpdateCharacterNames}
        theme={theme}
        onInsertExampleDialogue={(example) => {
          handleTextChange(example);
        }}
      />
    </div>
  );
}
