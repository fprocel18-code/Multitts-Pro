import { useState, useRef, useEffect } from "react";
import { 
  Users, 
  X, 
  Play, 
  Square, 
  Loader2, 
  Copy, 
  Check, 
  RotateCcw, 
  Plus, 
  Trash2, 
  Volume2, 
  HelpCircle,
  Sparkles,
  Info
} from "lucide-react";
import { Voice } from "../types";
import { COUNTRY_FLAGS } from "./VoiceSelector";

interface DialogueVoiceManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  voices: Voice[];
  customTagMap: Record<string, string>;
  onUpdateCustomTagMap: (mappings: Record<string, string>) => void;
  characterNames: Record<string, string>;
  onUpdateCharacterNames: (names: Record<string, string>) => void;
  theme?: "dark" | "light";
  onInsertExampleDialogue?: (example: string) => void;
}

export const DEFAULT_DIALOGUE_CHARACTER_NAMES: Record<string, string> = {
  "narrator": "Narrador / Títulos",
  "{{@dlg1}}": "Jorge",
  "{{@dlg2}}": "Gerardo",
  "{{@dlg3}}": "Dalia",
  "{{@dlg4}}": "Gonzalo",
  "{{@dlg5}}": "Camila",
  "{{@dlg6}}": "Tomás",
};

export default function DialogueVoiceManagerModal({
  isOpen,
  onClose,
  voices,
  customTagMap,
  onUpdateCustomTagMap,
  characterNames,
  onUpdateCharacterNames,
  theme = "dark",
  onInsertExampleDialogue,
}: DialogueVoiceManagerModalProps) {
  const isLight = theme === "light";

  // Audition playback state
  const [playingVoiceCode, setPlayingVoiceCode] = useState<string | null>(null);
  const [loadingVoiceCode, setLoadingVoiceCode] = useState<string | null>(null);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Active dialogue tags being managed (at least dlg1 to dlg5)
  const [managedTags, setManagedTags] = useState<string[]>(() => {
    const defaultList = ["{{@dlg1}}", "{{@dlg2}}", "{{@dlg3}}", "{{@dlg4}}", "{{@dlg5}}"];
    const fromProps = Object.keys(customTagMap);
    const combined = Array.from(new Set([...defaultList, ...fromProps]));
    // Sort by numeric tag value
    return combined.sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ""), 10) || 0;
      const numB = parseInt(b.replace(/\D/g, ""), 10) || 0;
      return numA - numB;
    });
  });

  // Stop any audition playback on unmount or close
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  // Handle play sample audition
  const handleAudition = async (voiceCode: string, characterName: string) => {
    if (playingVoiceCode === voiceCode) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setPlayingVoiceCode(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingVoiceCode(null);
    setLoadingVoiceCode(voiceCode);

    try {
      const targetVoice = voices.find((v) => v.code === voiceCode);
      const name = characterName || targetVoice?.name || "Personaje";
      const sampleText = `Hola, soy ${name}. Esta es una muestra de mi voz para los diálogos.`;

      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sampleText,
          voice: voiceCode,
          rate: 1.0,
          pitch: 0,
        }),
      });

      if (!response.ok) throw new Error("No se pudo obtener el audio de prueba.");

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      setPlayingVoiceCode(voiceCode);
      setLoadingVoiceCode(null);

      audio.onended = () => {
        setPlayingVoiceCode(null);
        URL.revokeObjectURL(url);
      };

      audio.onerror = () => {
        setPlayingVoiceCode(null);
        setLoadingVoiceCode(null);
        URL.revokeObjectURL(url);
      };

      await audio.play();
    } catch (e) {
      console.error("Audition playback error:", e);
      setPlayingVoiceCode(null);
      setLoadingVoiceCode(null);
    }
  };

  const handleCopyTag = (tag: string) => {
    navigator.clipboard.writeText(tag);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 2000);
  };

  const handleVoiceChange = (tag: string, newVoiceCode: string) => {
    const updated = { ...customTagMap, [tag]: newVoiceCode };
    onUpdateCustomTagMap(updated);
  };

  const handleNameChange = (tag: string, newName: string) => {
    const updated = { ...characterNames, [tag]: newName };
    onUpdateCharacterNames(updated);
  };

  const handleResetDefaults = () => {
    const jorge = voices.find((v) => v.code === "es-MX-JorgeNeural" || v.name.toLowerCase().includes("jorge")) || voices[0];
    const alvaro = voices.find((v) => v.code === "es-ES-AlvaroNeural" || v.name.toLowerCase().includes("alvaro")) || voices[1] || voices[0];
    const dalia = voices.find((v) => v.code === "es-MX-DaliaNeural" || v.name.toLowerCase().includes("dalia")) || voices[2] || voices[0];
    const gonzalo = voices.find((v) => v.code === "es-CO-GonzaloNeural" || v.name.toLowerCase().includes("gonzalo")) || voices[3] || voices[0];
    const camila = voices.find((v) => v.code === "es-PE-CamilaNeural" || v.name.toLowerCase().includes("camila")) || voices[4] || voices[0];

    const resetMap: Record<string, string> = {
      "narrator": jorge?.code || "es-MX-JorgeNeural",
      "{{@dlg1}}": jorge?.code || "es-MX-JorgeNeural",
      "{{@dlg2}}": alvaro?.code || "es-ES-AlvaroNeural",
      "{{@dlg3}}": dalia?.code || "es-MX-DaliaNeural",
      "{{@dlg4}}": gonzalo?.code || "es-CO-GonzaloNeural",
      "{{@dlg5}}": camila?.code || "es-PE-CamilaNeural",
    };

    onUpdateCustomTagMap(resetMap);
    onUpdateCharacterNames(DEFAULT_DIALOGUE_CHARACTER_NAMES);
    setManagedTags(["{{@dlg1}}", "{{@dlg2}}", "{{@dlg3}}", "{{@dlg4}}", "{{@dlg5}}"]);
  };

  const handleAddNewCharacter = () => {
    // Find next available tag number
    const existingNums = managedTags.map((t) => parseInt(t.replace(/\D/g, ""), 10) || 0);
    const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 0;
    const nextNum = maxNum + 1;
    const newTag = `{{@dlg${nextNum}}}`;

    // Select a voice that isn't assigned yet or fallback
    const assigned = new Set(Object.values(customTagMap));
    const available = voices.find((v) => !assigned.has(v.code)) || voices[nextNum % voices.length] || voices[0];

    const updatedTags = [...managedTags, newTag];
    setManagedTags(updatedTags);

    onUpdateCustomTagMap({
      ...customTagMap,
      [newTag]: available.code,
    });

    onUpdateCharacterNames({
      ...characterNames,
      [newTag]: `Personaje ${nextNum}`,
    });
  };

  const handleRemoveCharacter = (tag: string) => {
    if (managedTags.length <= 2) return; // Keep at least 2 characters for dialogue
    const updatedTags = managedTags.filter((t) => t !== tag);
    setManagedTags(updatedTags);

    const updatedMap = { ...customTagMap };
    delete updatedMap[tag];
    onUpdateCustomTagMap(updatedMap);

    const updatedNames = { ...characterNames };
    delete updatedNames[tag];
    onUpdateCharacterNames(updatedNames);
  };

  const getAssignedVoice = (tag: string): Voice => {
    const customCode = customTagMap[tag];
    if (customCode) {
      const found = voices.find((v) => v.code === customCode);
      if (found) return found;
    }

    // Narrator / untagged text voice
    if (tag === "narrator" || tag === "{{@narrador}}") {
      const customNarrator = customTagMap["narrator"] || customTagMap["{{@narrador}}"];
      if (customNarrator) {
        const found = voices.find((v) => v.code === customNarrator);
        if (found) return found;
      }
      return voices.find((v) => v.code === "es-MX-JorgeNeural" || v.name.toLowerCase().includes("jorge")) || voices[0];
    }

    // Default fallbacks based on tag
    if (tag === "{{@dlg1}}") {
      return voices.find((v) => v.code === "es-MX-JorgeNeural" || v.name.toLowerCase().includes("jorge")) || voices[0];
    }
    if (tag === "{{@dlg2}}") {
      return (
        voices.find((v) => v.code === "es-ES-AlvaroNeural" || v.name.toLowerCase().includes("alvaro")) ||
        voices.find((v) => v.gender === "male" && !v.code.includes("Jorge")) ||
        voices[1] ||
        voices[0]
      );
    }
    if (tag === "{{@dlg3}}") {
      return (
        voices.find((v) => v.code === "es-MX-DaliaNeural" || v.name.toLowerCase().includes("dalia")) ||
        voices.find((v) => v.gender === "female") ||
        voices[2] ||
        voices[0]
      );
    }

    const tagNum = parseInt(tag.replace(/\D/g, ""), 10) || 1;
    return voices[tagNum % voices.length] || voices[0];
  };

  const getCharacterName = (tag: string): string => {
    if (characterNames[tag]) return characterNames[tag];
    if (DEFAULT_DIALOGUE_CHARACTER_NAMES[tag]) return DEFAULT_DIALOGUE_CHARACTER_NAMES[tag];
    const num = parseInt(tag.replace(/\D/g, ""), 10) || 1;
    return `Personaje ${num}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className={`w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden transition-all ${
          isLight ? "bg-white border-slate-200 text-slate-900" : "bg-slate-900 border-slate-800 text-slate-100"
        }`}
      >
        {/* Header */}
        <div className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 ${
          isLight ? "bg-purple-50/80 border-slate-200" : "bg-purple-950/40 border-purple-900/40"
        }`}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-600 text-white shadow-md shadow-purple-600/20">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                Asignador de Voces de Diálogo
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/30">
                  Multivoz Neuronal
                </span>
              </h2>
              <p className={`text-xs ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                Asigna qué voz lee cada etiqueta (como Jorge y Gerardo) para alternar los diálogos sin errores.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              isLight ? "text-slate-500 hover:bg-slate-200" : "text-slate-400 hover:bg-slate-800"
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Guide Banner */}
        <div className={`px-4 sm:px-5 py-3 border-b text-xs flex items-start gap-2.5 ${
          isLight ? "bg-slate-50 border-slate-200 text-slate-700" : "bg-slate-950/60 border-slate-800/80 text-slate-300"
        }`}>
          <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              Escribe <code className="px-1.5 py-0.5 rounded font-mono font-bold bg-purple-500/20 text-purple-500 dark:text-purple-300">{"{{@dlg1}}"}</code> antes de la frase de Jorge y <code className="px-1.5 py-0.5 rounded font-mono font-bold bg-purple-500/20 text-purple-500 dark:text-purple-300">{"{{@dlg2}}"}</code> antes de la de Gerardo.
            </p>
            <p className="text-[11px] opacity-80">
              ¡También puedes usar directamente nombres de personajes como <code className="font-mono">{"{{@Jorge}}"}</code>, <code className="font-mono">{"{{@Gerardo}}"}</code> o iniciar la línea con <code className="font-mono">Gerardo:</code> y el sistema cambiará la voz automáticamente!
            </p>
          </div>
        </div>

        {/* Character List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          
          {/* SPECIAL CARD: Narrator & Titles Voice (For text without dialogue tags) */}
          <div className={`p-4 rounded-2xl border transition-all ${
            isLight
              ? "bg-gradient-to-r from-sky-50 to-indigo-50/60 border-sky-200 shadow-sm"
              : "bg-gradient-to-r from-sky-950/40 to-indigo-950/30 border-sky-800/70 shadow-md"
          }`}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/20">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className={`text-xs font-bold tracking-tight flex items-center gap-2 ${isLight ? "text-slate-900" : "text-white"}`}>
                    Voz para Títulos y Narración (Texto sin etiquetas)
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/30 font-semibold">
                      Títulos / Primer Fragmento
                    </span>
                  </h3>
                  <p className={`text-[11px] ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                    Voz asignada específicamente para leer los títulos, encabezados o cualquier texto introductorio donde no haya etiquetas de diálogo.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5 shrink-0">
                <span className={`px-2.5 py-1 rounded-lg font-mono font-bold text-xs border ${
                  isLight ? "bg-white text-sky-700 border-sky-200" : "bg-slate-900 text-sky-300 border-sky-800"
                }`}>
                  [Sin etiqueta / Título]
                </span>

                <input
                  type="text"
                  value={characterNames["narrator"] || "Narrador / Títulos"}
                  onChange={(e) => handleNameChange("narrator", e.target.value)}
                  placeholder="Nombre de la voz"
                  className={`w-36 px-2.5 py-1 text-xs font-semibold rounded-lg border focus:outline-none focus:ring-1 focus:ring-sky-500 ${
                    isLight ? "bg-white border-slate-300 text-slate-800" : "bg-slate-900 border-slate-700 text-slate-100"
                  }`}
                  title="Etiqueta identificativa de narrador"
                />
              </div>

              <div className="flex-1 min-w-[200px]">
                <select
                  value={getAssignedVoice("narrator").code}
                  onChange={(e) => handleVoiceChange("narrator", e.target.value)}
                  className={`w-full px-3 py-1.5 text-xs font-medium rounded-lg border focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer ${
                    isLight ? "bg-white border-slate-300 text-slate-900" : "bg-slate-900 border-slate-700 text-slate-100"
                  }`}
                >
                  {voices.map((v) => {
                    const vFlag = COUNTRY_FLAGS[v.country] || "🌐";
                    return (
                      <option key={v.code} value={v.code}>
                        {vFlag} {v.country} - {v.name} ({v.gender === "male" ? "Hombre" : "Mujer"})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex items-center gap-2 justify-end shrink-0">
                <button
                  onClick={() => handleAudition(getAssignedVoice("narrator").code, characterNames["narrator"] || "Narrador")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                    playingVoiceCode === getAssignedVoice("narrator").code
                      ? "bg-rose-500 hover:bg-rose-600 text-white shadow-sm"
                      : isLight
                      ? "bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 shadow-sm"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                  }`}
                  title="Escuchar muestra de la voz de títulos/narrador"
                >
                  {loadingVoiceCode === getAssignedVoice("narrator").code ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : playingVoiceCode === getAssignedVoice("narrator").code ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Detener</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current text-sky-500" />
                      <span>Escuchar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1 pb-0.5">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? "text-slate-500" : "text-slate-400"}`}>
              Personajes y Diálogos ({managedTags.length})
            </span>
            <div className={`flex-1 h-px ${isLight ? "bg-slate-200" : "bg-slate-800"}`} />
          </div>

          {managedTags.map((tag) => {
            const currentVoice = getAssignedVoice(tag);
            const currentName = getCharacterName(tag);
            const flag = COUNTRY_FLAGS[currentVoice.country] || "🌐";
            const isAuditioning = playingVoiceCode === currentVoice.code;
            const isLoadingThisAudition = loadingVoiceCode === currentVoice.code;

            return (
              <div
                key={tag}
                className={`p-3.5 sm:p-4 rounded-xl border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 transition-all ${
                  isLight
                    ? "bg-white border-slate-200 shadow-sm hover:border-purple-300"
                    : "bg-slate-950/70 border-slate-800/80 hover:border-purple-800/60"
                }`}
              >
                {/* Tag & Character Name */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleCopyTag(tag)}
                      className={`px-2.5 py-1 rounded-lg font-mono font-bold text-xs flex items-center gap-1.5 border transition-all cursor-pointer ${
                        copiedTag === tag
                          ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40"
                          : "bg-purple-500/10 text-purple-600 dark:text-purple-300 border-purple-500/30 hover:bg-purple-500/20"
                      }`}
                      title="Haz clic para copiar esta etiqueta de diálogo"
                    >
                      {copiedTag === tag ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{tag}</span>
                    </button>
                  </div>

                  {/* Character Name Input */}
                  <div className="relative">
                    <input
                      type="text"
                      value={currentName}
                      onChange={(e) => handleNameChange(tag, e.target.value)}
                      placeholder="Nombre del personaje"
                      className={`w-32 sm:w-36 px-2.5 py-1 text-xs font-semibold rounded-lg border focus:outline-none focus:ring-1 focus:ring-purple-500 ${
                        isLight
                          ? "bg-slate-50 border-slate-300 text-slate-800"
                          : "bg-slate-900 border-slate-700 text-slate-100"
                      }`}
                      title="Nombre del personaje asociado (ej. Jorge, Gerardo, etc.)"
                    />
                  </div>
                </div>

                {/* Voice Selector Dropdown */}
                <div className="flex-1 min-w-[200px]">
                  <select
                    value={currentVoice.code}
                    onChange={(e) => handleVoiceChange(tag, e.target.value)}
                    className={`w-full px-3 py-1.5 text-xs font-medium rounded-lg border focus:outline-none focus:ring-1 focus:ring-purple-500 cursor-pointer ${
                      isLight
                        ? "bg-slate-50 border-slate-300 text-slate-900"
                        : "bg-slate-900 border-slate-700 text-slate-100"
                    }`}
                  >
                    {voices.map((v) => {
                      const vFlag = COUNTRY_FLAGS[v.country] || "🌐";
                      return (
                        <option key={v.code} value={v.code}>
                          {vFlag} {v.country} - {v.name} ({v.gender === "male" ? "Hombre" : "Mujer"})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Action Buttons: Audition & Remove */}
                <div className="flex items-center gap-2 justify-end shrink-0">
                  <button
                    onClick={() => handleAudition(currentVoice.code, currentName)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      isAuditioning
                        ? "bg-rose-500 hover:bg-rose-600 text-white shadow-sm"
                        : isLight
                        ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300"
                        : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    }`}
                    title="Escuchar muestra de esta voz"
                  >
                    {isLoadingThisAudition ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isAuditioning ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Detener</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current text-sky-500" />
                        <span>Escuchar</span>
                      </>
                    )}
                  </button>

                  {managedTags.length > 2 && (
                    <button
                      onClick={() => handleRemoveCharacter(tag)}
                      className={`p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer`}
                      title="Eliminar este personaje de la lista"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className={`p-4 sm:p-5 border-t flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 ${
          isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/80 border-slate-800/80"
        }`}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleAddNewCharacter}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
                isLight
                  ? "bg-white border-slate-300 text-purple-700 hover:bg-purple-50"
                  : "bg-slate-900 border-purple-800/60 text-purple-300 hover:bg-purple-950/40"
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-purple-500" />
              <span>Añadir Personaje (dlg{managedTags.length + 1})</span>
            </button>

            <button
              onClick={handleResetDefaults}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200`}
              title="Restablecer voces predeterminadas (Jorge en dlg1, Álvaro en dlg2, Dalia en dlg3...)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restablecer</span>
            </button>
          </div>

          <div className="flex items-center gap-2 justify-end">
            {onInsertExampleDialogue && (
              <button
                onClick={() => {
                  const example = `{{@dlg1}} Jorge: Hola Gerardo, ¿cómo estás hoy?
{{@dlg2}} Gerardo: Hola Jorge, muy bien, gracias por preguntar. ¿Qué tal tu día?
{{@dlg1}} Jorge: Bastante productivo. Estuve revisando el informe que me enviaste.
{{@dlg2}} Gerardo: Excelente. Me alegra mucho que todo haya quedado claro.
{{@dlg1}} Jorge: Absolutamente. Sigamos adelante con el proyecto.`;
                  onInsertExampleDialogue(example);
                  onClose();
                }}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  isLight
                    ? "bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100"
                    : "bg-sky-950/40 text-sky-300 border-sky-800/60 hover:bg-sky-900/50"
                }`}
                title="Carga un texto de diálogo de prueba entre Jorge y Gerardo en el editor"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                <span>Insertar Diálogo de Prueba</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-600/30 transition-all cursor-pointer"
            >
              Guardar y Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
