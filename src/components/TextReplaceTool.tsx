import React, { useState } from "react";
import { Search, Replace, Trash2, RotateCcw, Sparkles, Check, AlertCircle, Wand2, Image as ImageIcon } from "lucide-react";
import { removeImageTags } from "../utils/dialogue";

interface TextReplaceToolProps {
  text: string;
  onTextChange: (newText: string) => void;
  theme?: "dark" | "light";
}

export default function TextReplaceTool({
  text,
  onTextChange,
  theme = "dark",
}: TextReplaceToolProps) {
  const isLight = theme === "light";

  // Replace States
  const [searchTarget, setSearchTarget] = useState("");
  const [replaceWith, setReplaceWord] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);

  // Delete States
  const [deleteTarget, setDeleteTarget] = useState("");
  const [wholeWordOnly, setWholeWordOnly] = useState(false);

  // Feedback Notification
  const [feedback, setFeedback] = useState<{ type: "success" | "info"; message: string } | null>(null);

  // History for Undo
  const [historyStack, setHistoryStack] = useState<string[]>([]);

  const showNotification = (message: string, type: "success" | "info" = "success") => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback(null);
    }, 3500);
  };

  const pushToHistory = (previousText: string) => {
    setHistoryStack((prev) => [previousText, ...prev.slice(0, 9)]);
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const [previous, ...rest] = historyStack;
    onTextChange(previous);
    setHistoryStack(rest);
    showNotification("Se deshizo la última modificación de texto", "info");
  };

  // Replace All Occurrences
  const handleReplaceAll = () => {
    if (!searchTarget.trim()) {
      showNotification("Escribe la palabra o frase que deseas buscar", "info");
      return;
    }

    pushToHistory(text);

    const flags = caseSensitive ? "g" : "gi";
    const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escapeRegExp(searchTarget), flags);

    const matches = text.match(regex);
    const count = matches ? matches.length : 0;

    if (count === 0) {
      showNotification(`No se encontraron coincidencias para "${searchTarget}"`, "info");
      return;
    }

    const newText = text.replace(regex, replaceWith);
    onTextChange(newText);
    showNotification(`¡Se reemplazaron ${count} ${count === 1 ? "coincidencia" : "coincidencias"} de "${searchTarget}" por "${replaceWith}"!`);
  };

  // Delete All Occurrences of Target
  const handleDeleteAll = () => {
    if (!deleteTarget.trim()) {
      showNotification("Escribe la palabra o patrón que deseas eliminar", "info");
      return;
    }

    pushToHistory(text);

    const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = wholeWordOnly
      ? `\\b${escapeRegExp(deleteTarget)}\\b`
      : escapeRegExp(deleteTarget);
    const regex = new RegExp(pattern, "gi");

    const matches = text.match(regex);
    const count = matches ? matches.length : 0;

    if (count === 0) {
      showNotification(`No se encontraron apariciones de "${deleteTarget}" para eliminar`, "info");
      return;
    }

    const newText = text.replace(regex, "");
    onTextChange(newText);
    showNotification(`¡Se eliminaron ${count} ${count === 1 ? "aparición" : "apariciones"} de "${deleteTarget}"!`);
  };

  // Quick Clean Presets
  const handleCleanSsmlTags = () => {
    pushToHistory(text);
    // Matches {{2000}}, {{@~1000}}, {{@dlg1}}, etc.
    const regex = /\{\{[\@\~\+\w\d]*\}\}/g;
    const matches = text.match(regex);
    const count = matches ? matches.length : 0;

    if (count === 0) {
      showNotification("No se encontraron etiquetas SSML o pausas para limpiar", "info");
      return;
    }

    const newText = text.replace(regex, "");
    onTextChange(newText);
    showNotification(`¡Se limpiaron ${count} etiquetas/pausas SSML del texto!`);
  };

  const handleCleanParentheses = () => {
    pushToHistory(text);
    const regex = /\([^)]*\)|\[[^\]]*\]/g;
    const matches = text.match(regex);
    const count = matches ? matches.length : 0;

    if (count === 0) {
      showNotification("No se encontraron paréntesis ni corchetes para limpiar", "info");
      return;
    }

    const newText = text.replace(regex, "");
    onTextChange(newText);
    showNotification(`¡Se eliminaron ${count} bloques entre paréntesis y corchetes!`);
  };

  const handleCleanImageTags = () => {
    pushToHistory(text);
    const regex = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/gi;
    const matches = text.match(regex);
    const count = matches ? matches.length : 0;

    if (count === 0) {
      showNotification("No se encontraron etiquetas como [IMAGEN: ...] para borrar", "info");
      return;
    }

    const newText = removeImageTags(text);
    onTextChange(newText);
    showNotification(`¡Se eliminaron ${count} ${count === 1 ? "etiqueta" : "etiquetas"} [IMAGEN: ...] del texto!`);
  };

  const handleCleanSpaces = () => {
    pushToHistory(text);
    let newText = text.replace(/[ \t]+/g, " "); // collapse horizontal spaces
    newText = newText.replace(/\n{3,}/g, "\n\n"); // collapse excessive line breaks
    onTextChange(newText.trim());
    showNotification("¡Se normalizaron los espacios y saltos de línea repetidos!");
  };

  return (
    <div className={`rounded-2xl border p-4 space-y-4 transition-colors ${
      isLight ? "bg-white border-slate-200 text-slate-900 shadow-sm" : "bg-slate-900/50 border-slate-800/80 text-slate-100"
    }`}>
      {/* Tool Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Replace className="w-4 h-4 text-sky-500" />
          <h3 className={`font-semibold text-xs uppercase tracking-wider ${
            isLight ? "text-slate-800" : "text-slate-200"
          }`}>
            Herramienta de Buscar, Reemplazar y Eliminar Palabras
          </h3>
        </div>

        {historyStack.length > 0 && (
          <button
            type="button"
            onClick={handleUndo}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
              isLight
                ? "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
            title="Revertir la última modificación realizada"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-500" />
            <span>Deshacer ({historyStack.length})</span>
          </button>
        )}
      </div>

      {/* Notification Toast */}
      {feedback && (
        <div className={`p-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-200 ${
          feedback.type === "success"
            ? isLight ? "bg-emerald-50 text-emerald-900 border-emerald-300" : "bg-emerald-950/80 text-emerald-200 border-emerald-800/80"
            : isLight ? "bg-sky-50 text-sky-900 border-sky-300" : "bg-sky-950/80 text-sky-200 border-sky-800/80"
        }`}>
          {feedback.type === "success" ? (
            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-sky-500 shrink-0" />
          )}
          <span className="flex-1">{feedback.message}</span>
        </div>
      )}

      {/* Dual Column Layout: Reemplazar + Eliminar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Column 1: Reemplazar Palabras */}
        <div className={`p-3.5 rounded-xl border space-y-3 ${
          isLight ? "bg-slate-50/80 border-slate-200" : "bg-slate-950/50 border-slate-800/80"
        }`}>
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400">
            <Replace className="w-3.5 h-3.5" />
            <span>Reemplazar Palabras</span>
          </div>

          <div className="space-y-2">
            <div>
              <label className={`text-[11px] font-medium block mb-1 ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                Buscar:
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={searchTarget}
                  onChange={(e) => setSearchTarget(e.target.value)}
                  placeholder="Palabra o frase a buscar..."
                  className={`w-full text-xs pl-8 pr-2.5 py-1.5 rounded-lg border focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                    isLight ? "bg-white text-slate-900 border-slate-300" : "bg-slate-900 text-slate-100 border-slate-700"
                  }`}
                />
              </div>
            </div>

            <div>
              <label className={`text-[11px] font-medium block mb-1 ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                Reemplazar con:
              </label>
              <input
                type="text"
                value={replaceWith}
                onChange={(e) => setReplaceWord(e.target.value)}
                placeholder="Nueva palabra o texto..."
                className={`w-full text-xs px-2.5 py-1.5 rounded-lg border focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                  isLight ? "bg-white text-slate-900 border-slate-300" : "bg-slate-900 text-slate-100 border-slate-700"
                }`}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                  className="rounded border-slate-300 text-sky-500 cursor-pointer accent-sky-500"
                />
                <span className={isLight ? "text-slate-700" : "text-slate-300"}>Coincidir mayúsculas</span>
              </label>

              <button
                type="button"
                onClick={handleReplaceAll}
                disabled={!text.trim() || !searchTarget.trim()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 shadow-sm ${
                  isLight
                    ? "bg-sky-600 hover:bg-sky-500 text-white"
                    : "bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
                }`}
              >
                <Replace className="w-3 h-3" />
                <span>Reemplazar Todo</span>
              </button>
            </div>
          </div>
        </div>

        {/* Column 2: Eliminar Palabras */}
        <div className={`p-3.5 rounded-xl border space-y-3 ${
          isLight ? "bg-slate-50/80 border-slate-200" : "bg-slate-950/50 border-slate-800/80"
        }`}>
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar Palabras / Texto</span>
          </div>

          <div className="space-y-2">
            <div>
              <label className={`text-[11px] font-medium block mb-1 ${isLight ? "text-slate-700" : "text-slate-300"}`}>
                Palabra o patrón a borrar:
              </label>
              <div className="relative">
                <Trash2 className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={deleteTarget}
                  onChange={(e) => setDeleteTarget(e.target.value)}
                  placeholder="ej. {{2000}}, (Risas), palabra..."
                  className={`w-full text-xs pl-8 pr-2.5 py-1.5 rounded-lg border focus:outline-none focus:ring-1 focus:ring-rose-500 ${
                    isLight ? "bg-white text-slate-900 border-slate-300" : "bg-slate-900 text-slate-100 border-slate-700"
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-5">
              <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={wholeWordOnly}
                  onChange={(e) => setWholeWordOnly(e.target.checked)}
                  className="rounded border-slate-300 text-rose-500 cursor-pointer accent-rose-500"
                />
                <span className={isLight ? "text-slate-700" : "text-slate-300"}>Palabra completa (\b)</span>
              </label>

              <button
                type="button"
                onClick={handleDeleteAll}
                disabled={!text.trim() || !deleteTarget.trim()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 shadow-sm ${
                  isLight
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : "bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold"
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>Eliminar Todo</span>
              </button>
            </div>
          </div>
        </div>

      </div>

      {/* Quick Clean Presets Bar */}
      <div className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs ${
        isLight ? "border-slate-200" : "border-slate-800"
      }`}>
        <span className={`text-[11px] font-medium flex items-center gap-1 ${isLight ? "text-slate-600" : "text-slate-400"}`}>
          <Wand2 className="w-3.5 h-3.5 text-sky-500" />
          <span>Filtros Rápidos de Limpieza:</span>
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCleanSsmlTags}
            disabled={!text.trim()}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-30 ${
              isLight
                ? "bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-sm"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
            title="Elimina etiquetas de pausas SSML como {{2000}} o {{@~1000}}"
          >
            🧹 Limpiar Pausas SSML
          </button>

          <button
            type="button"
            onClick={handleCleanParentheses}
            disabled={!text.trim()}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-30 ${
              isLight
                ? "bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-sm"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
            title="Elimina contenido entre paréntesis (...) y corchetes [...]"
          >
            🧹 Limpiar Paréntesis (...)
          </button>

          <button
            type="button"
            onClick={handleCleanImageTags}
            disabled={!text.trim()}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-30 flex items-center gap-1 ${
              isLight
                ? "bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300 shadow-sm"
                : "bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border-rose-800/60"
            }`}
            title="Elimina etiquetas de imagen como [IMAGEN: 1792505092968] con cualquier número"
          >
            <ImageIcon className="w-3 h-3 text-rose-500" />
            <span>Borrar [IMAGEN: ...]</span>
          </button>

          <button
            type="button"
            onClick={handleCleanSpaces}
            disabled={!text.trim()}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-30 ${
              isLight
                ? "bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-sm"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700"
            }`}
            title="Normaliza múltiples espacios en blanco y saltos de línea repetidos"
          >
            🧹 Normalizar Espacios
          </button>
        </div>
      </div>

    </div>
  );
}
