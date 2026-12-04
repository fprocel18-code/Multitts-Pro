import { HistoryItem } from "../types";
import { COUNTRY_FLAGS } from "./VoiceSelector";
import { History, Play, Pause, Trash2, Download, Copy, RefreshCw, Swords, Radio, Sparkles } from "lucide-react";
import { sanitizeFileName } from "../utils/titleUtils";

interface HistoryPanelProps {
  history: HistoryItem[];
  currentlyPlayingId: string | null;
  onPlayHistory: (item: HistoryItem) => void;
  onPauseHistory: () => void;
  onDeleteHistory: (id: string) => void;
  onLoadText: (text: string) => void;
  onClearAll: () => void;
  theme?: "dark" | "light";
}

export default function HistoryPanel({
  history,
  currentlyPlayingId,
  onPlayHistory,
  onPauseHistory,
  onDeleteHistory,
  onLoadText,
  onClearAll,
  theme = "dark",
}: HistoryPanelProps) {
  const isLight = theme === "light";

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <div className={`rounded-2xl border p-5 space-y-4 ${
      isLight ? "bg-white border-slate-200 text-slate-900 shadow-sm" : "bg-slate-900/40 border-slate-800/60 text-slate-100"
    }`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-sky-500" />
          <h3 className={`font-semibold text-sm uppercase tracking-wider ${
            isLight ? "text-slate-800" : "text-slate-200"
          }`}>
            Historial de Lectura ({history.length})
          </h3>
        </div>
        {history.length > 0 && (
          <button
            onClick={onClearAll}
            className="text-[11px] font-medium text-slate-500 hover:text-red-400 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Limpiar todo
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className={`py-12 text-center rounded-xl border border-dashed ${
          isLight
            ? "bg-slate-50 border-slate-300 text-slate-500"
            : "bg-slate-950/20 border-slate-800/60 text-slate-500"
        }`}>
          <History className="w-8 h-8 mx-auto mb-2 opacity-20" />
          <p className="text-sm font-medium">El historial está vacío</p>
          <p className="text-xs opacity-75 mt-1">Genera lecturas para verlas aquí</p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
          {history.map((item) => {
            const isPlaying = currentlyPlayingId === item.id;
            const flag = COUNTRY_FLAGS[item.country] || "🏳️";
            const isDebate = item.title?.toLowerCase().startsWith("debate") || (item.text.includes("{{@dlg1}}") && item.text.includes("{{@dlg2}}"));
            const isPodcast = item.title?.toLowerCase().startsWith("podcast") || item.text.includes("{{@dlg3}}");
            const downloadFileName = sanitizeFileName(item.title || `LectorTTS_${item.voiceName}_${item.id}`, "Audio_TTS");

            return (
              <div
                key={item.id}
                className={`p-3.5 rounded-xl border transition-all ${
                  isPlaying
                    ? isLight
                      ? "bg-sky-50/80 border-sky-300 shadow-sm"
                      : "bg-sky-500/5 border-sky-500/30"
                    : isLight
                    ? "bg-slate-50/80 border-slate-200/90 hover:bg-slate-100/80 hover:border-slate-300"
                    : "bg-slate-950/40 border-slate-800/60 hover:border-slate-700/80"
                }`}
              >
                {/* Title and Category Tag if available */}
                {item.title && (
                  <div className="flex items-center gap-2 mb-2">
                    {isDebate ? (
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                        isLight ? "bg-amber-100 text-amber-900 border-amber-300" : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      }`}>
                        <Swords className="w-3 h-3" /> DEBATE
                      </span>
                    ) : isPodcast ? (
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                        isLight ? "bg-purple-100 text-purple-900 border-purple-300" : "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                      }`}>
                        <Radio className="w-3 h-3" /> PODCAST
                      </span>
                    ) : (
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                        isLight ? "bg-sky-100 text-sky-900 border-sky-300" : "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                      }`}>
                        <Sparkles className="w-3 h-3" /> AUDIO
                      </span>
                    )}
                    <h4 className={`text-xs font-semibold truncate ${
                      isLight ? "text-slate-900" : "text-slate-200"
                    }`} title={item.title}>
                      {item.title}
                    </h4>
                  </div>
                )}

                {/* Text Line */}
                <p className={`text-sm line-clamp-2 leading-relaxed mb-3 ${
                  isLight ? "text-slate-700" : "text-slate-300"
                }`}>
                  "{item.text}"
                </p>

                {/* Meta details & Actions Row */}
                <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t text-xs ${
                  isLight ? "border-slate-200 text-slate-600" : "border-slate-800/40 text-slate-400"
                }`}>
                  {/* Voice details */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg">{flag}</span>
                    <span className={`font-semibold ${isLight ? "text-slate-800" : "text-slate-300"}`}>{item.voiceName}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                      isLight ? "bg-slate-200/80 text-slate-700 font-medium" : "bg-slate-900/80 text-slate-500"
                    }`}>
                      Voz {item.gender === "male" ? "Masc" : "Fem"}
                    </span>
                    <span className="opacity-40">•</span>
                    <span className="opacity-80">Vel: {item.rate}x</span>
                    <span className="opacity-40">•</span>
                    <span className="opacity-80">Tono: {item.pitch > 0 ? `+${item.pitch}` : item.pitch}Hz</span>
                    <span className="opacity-40 sm:inline hidden">•</span>
                    <span className="opacity-80 sm:inline hidden">{formatTime(item.timestamp)}</span>
                  </div>

                  {/* Play & action buttons */}
                  <div className="flex items-center gap-1.5 self-end sm:self-auto">
                    {/* Re-load text to editor */}
                    <button
                      onClick={() => onLoadText(item.text)}
                      title="Cargar texto en el editor"
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isLight
                          ? "bg-white text-slate-700 hover:text-slate-900 border-slate-300 hover:bg-slate-100"
                          : "bg-slate-900 text-slate-400 hover:text-slate-200 border-slate-800"
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    {/* Copy text */}
                    <button
                      onClick={() => handleCopy(item.text)}
                      title="Copiar texto"
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isLight
                          ? "bg-white text-slate-700 hover:text-slate-900 border-slate-300 hover:bg-slate-100"
                          : "bg-slate-900 text-slate-400 hover:text-slate-200 border-slate-800"
                      }`}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>

                    {/* Download Audio with appropriate file name */}
                    <a
                      href={item.audioUrl}
                      download={`${downloadFileName}.mp3`}
                      title={`Descargar: ${downloadFileName}.mp3`}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer flex items-center ${
                        isLight
                          ? "bg-white text-slate-700 hover:text-emerald-600 border-slate-300 hover:bg-emerald-50"
                          : "bg-slate-900 text-slate-400 hover:text-emerald-400 border-slate-800"
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>

                    {/* Delete item */}
                    <button
                      onClick={() => onDeleteHistory(item.id)}
                      title="Eliminar del historial"
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isLight
                          ? "bg-white text-slate-700 hover:text-red-600 border-slate-300 hover:bg-rose-50"
                          : "bg-slate-900 text-slate-400 hover:text-red-400 border-slate-800"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {/* Play/Pause */}
                    <button
                      onClick={() => (isPlaying ? onPauseHistory() : onPlayHistory(item))}
                      className={`ml-1.5 px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-all text-xs cursor-pointer shadow-sm ${
                        isPlaying
                          ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                          : "bg-sky-500 text-slate-950 hover:bg-sky-400"
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-3 h-3 stroke-[2.5px]" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 stroke-[2.5px] fill-current" />
                          Escuchar
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
