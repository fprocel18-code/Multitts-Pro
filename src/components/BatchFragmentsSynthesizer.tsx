import React, { useState, useEffect, useRef } from "react";
import { 
  Plus, 
  Trash2, 
  Sparkles, 
  Download, 
  Play, 
  Pause, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  RotateCcw, 
  StopCircle,
  FileAudio,
  Check,
  Layers,
  Info,
  Clock,
  Users,
  X,
  Eraser,
  Scissors,
  ClipboardCopy,
  ClipboardCheck,
  ArrowDownUp,
  ExternalLink,
  Keyboard,
  Zap,
  UserCheck
} from "lucide-react";
import { Voice, HistoryItem } from "../types";
import { parseDialogueSegmentsForSynthesis, cleanPastedOrEnteredText, buildDialogueVoiceMappings } from "../utils/dialogue";

export interface BatchFragment {
  id: string;
  label: string; // "A", "B", "C", ...
  text: string;
  status: "idle" | "synthesizing" | "downloading" | "completed" | "error";
  progressText?: string;
  errorMessage?: string;
  audioBlob?: Blob | null;
  audioUrl?: string | null;
  cleanNotice?: string | null;
}

interface BatchFragmentsSynthesizerProps {
  voices: Voice[];
  selectedVoice: Voice | null;
  rate: number;
  pitch: number;
  omitParenthesesAndSymbols: boolean;
  customTagMap?: Record<string, string>;
  characterNames?: Record<string, string>;
  theme?: "dark" | "light";
  onSetApiError: (error: string | null) => void;
  onSaveToHistory?: (item: HistoryItem) => void;
  onOpenDialogueVoiceModal?: () => void;
}

export function getFragmentLabel(index: number): string {
  let label = "";
  let num = index;
  while (num >= 0) {
    label = String.fromCharCode(65 + (num % 26)) + label;
    num = Math.floor(num / 26) - 1;
  }
  return label;
}

/**
 * Splits a full text strictly on uppercase `PARTE` markers (e.g., `PARTE 1`, `### PARTE A`, `PARTE:`).
 * Lowercase `parte` or mixed-case `Parte` inside normal sentences will NOT trigger a split.
 */
export function splitTextByUppercaseParte(rawText: string, stripParteLine = false): string[] {
  const cleaned = cleanPastedOrEnteredText(rawText).trim();
  if (!cleaned) return [];

  // Match optional leading newline + line-start formatting symbols right before strict uppercase \bPARTE\b
  const markerRegex = /(?:(?:^|\r?\n)[ \t]*(?:[#*=\-_•\[\]【】]+[ \t]*)?)?\bPARTE\b/g;
  const splitIndices: number[] = [];
  let match: RegExpExecArray | null;

  while ((match = markerRegex.exec(cleaned)) !== null) {
    let idx = match.index;
    if (cleaned[idx] === "\r") idx++;
    if (cleaned[idx] === "\n") idx++;
    if (splitIndices.length === 0 || splitIndices[splitIndices.length - 1] !== idx) {
      splitIndices.push(idx);
    }
  }

  if (splitIndices.length === 0) {
    return [cleaned];
  }

  const rawChunks: string[] = [];
  if (splitIndices[0] > 0) {
    const preamble = cleaned.slice(0, splitIndices[0]).trim();
    if (preamble) rawChunks.push(preamble);
  }

  for (let i = 0; i < splitIndices.length; i++) {
    const start = splitIndices[i];
    const end = i + 1 < splitIndices.length ? splitIndices[i + 1] : cleaned.length;
    let piece = cleaned.slice(start, end).trim();

    if (stripParteLine && piece) {
      // Remove the first line/header containing the PARTE keyword when it starts the piece
      if (/^(?:[#*=\-_•\[\]【】 \t]*)\bPARTE\b/.test(piece)) {
        const firstLineRemoved = piece.replace(/^(?:[#*=\-_•\[\]【】 \t]*)\bPARTE\b[^\r\n]*(?:\r?\n)?/, "").trim();
        piece = firstLineRemoved;
      } else {
        piece = piece.replace(/\bPARTE\b(?:\s*(?:\d+|[A-Z])\b)?[\s:.\-–—=*#]*/g, "").trim();
      }
    }

    if (piece) {
      rawChunks.push(piece);
    }
  }

  return rawChunks;
}

/**
 * Replaces dialogue tags such as {{@dlg1}}, {{@dlg2}}, {{ @dlg 3 }}, {{dlg4}}
 * with "Speaker 1:", "Speaker 2:", "Speaker 3:", "Speaker 4:", etc.
 */
export function replaceDialogueTagsWithSpeakers(rawText: string): { text: string; count: number } {
  if (!rawText) return { text: "", count: 0 };

  let count = 0;
  const converted = rawText.replace(
    /\{\{\s*\@?\s*dlg\s*[-_:]?\s*(\d+)\s*:?\s*\}\}(?:[ \t]*:)?([ \t]*)/gi,
    (match, num, _trailingSpaces, offset, fullStr) => {
      count++;
      const n = parseInt(num, 10);
      const nextChar = fullStr[offset + match.length];
      const needsSpace = nextChar !== undefined && nextChar !== "\n" && nextChar !== "\r";
      return needsSpace ? `Speaker ${n}: ` : `Speaker ${n}:`;
    }
  );

  return { text: converted, count };
}

/**
 * Performs a purely synchronous clipboard copy without breaking user-activation stacks.
 * Combines `copy` event interception (`clipboardData.setData`) with an on-viewport 2px textarea fallback.
 */
function syncExecCommandCopy(text: string): boolean {
  let eventCapturedSuccess = false;
  const previousActive = document.activeElement as HTMLElement | null;

  const onCopy = (e: ClipboardEvent) => {
    try {
      if (e.clipboardData) {
        e.preventDefault();
        e.clipboardData.setData("text/plain", text);
        eventCapturedSuccess = true;
      }
    } catch {
      // Ignore and let textarea selection attempt copy
    }
  };

  let textarea: HTMLTextAreaElement | null = null;
  try {
    document.addEventListener("copy", onCopy, true);

    textarea = document.createElement("textarea");
    textarea.value = text;
    // Keep inside viewport with tiny size and non-zero opacity so Chromium allows selection/copy
    textarea.style.position = "fixed";
    textarea.style.top = "0px";
    textarea.style.left = "0px";
    textarea.style.width = "2px";
    textarea.style.height = "2px";
    textarea.style.padding = "0";
    textarea.style.border = "none";
    textarea.style.outline = "none";
    textarea.style.boxShadow = "none";
    textarea.style.background = "transparent";
    textarea.style.color = "transparent";
    textarea.style.opacity = "0.01";
    textarea.style.pointerEvents = "none";
    textarea.style.fontSize = "16px";
    textarea.setAttribute("aria-hidden", "true");

    document.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    const execOk = document.execCommand("copy");
    return eventCapturedSuccess || execOk;
  } catch {
    return eventCapturedSuccess;
  } finally {
    document.removeEventListener("copy", onCopy, true);
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
    if (previousActive && typeof previousActive.focus === "function") {
      try {
        previousActive.focus({ preventScroll: true });
      } catch {}
    }
  }
}

/**
 * Copies text using the best method for the current permission/iframe state.
 * Avoids awaiting a failing async `navigator.clipboard.writeText` before `syncExecCommandCopy`
 * so transient user activation is preserved.
 */
async function copyFragmentWithBestMethod(
  text: string,
  preferAsyncApi: boolean
): Promise<{ ok: boolean; usedAsyncApi: boolean }> {
  if (preferAsyncApi && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, usedAsyncApi: true };
    } catch {
      // Fallback synchronously if async API rejects
      const syncOk = syncExecCommandCopy(text);
      return { ok: syncOk, usedAsyncApi: false };
    }
  }

  // Try synchronous execCommand FIRST (preserves user activation in click/timer/key events)
  const syncOk = syncExecCommandCopy(text);
  if (syncOk) {
    return { ok: true, usedAsyncApi: false };
  }

  // Last resort: try Async Clipboard API
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, usedAsyncApi: true };
    } catch {
      return { ok: false, usedAsyncApi: false };
    }
  }

  return { ok: false, usedAsyncApi: false };
}

export default function BatchFragmentsSynthesizer({
  voices,
  selectedVoice,
  rate,
  pitch,
  omitParenthesesAndSymbols,
  customTagMap,
  characterNames,
  theme = "dark",
  onSetApiError,
  onSaveToHistory,
  onOpenDialogueVoiceModal,
}: BatchFragmentsSynthesizerProps) {
  const isLight = theme === "light";

  // Resolve active voice mappings
  const dialogueMappings = buildDialogueVoiceMappings(voices, selectedVoice, customTagMap, characterNames);
  const narratorVoice: Voice | undefined = dialogueMappings.get("narrator") || selectedVoice || voices[0];
  const narratorVoiceName = narratorVoice?.name || "Cargando voz...";
  const narratorVoiceCountry = narratorVoice?.country || "Español";

  // Fragments state initialized with persistence
  const [fragments, setFragments] = useState<BatchFragment[]>(() => {
    try {
      const saved = localStorage.getItem("multitts_batch_fragments");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: any, idx: number) => ({
            id: item.id || `frag-${Date.now()}-${idx}`,
            label: getFragmentLabel(idx),
            text: item.text || "",
            status: "idle" as const,
          }));
        }
      }
    } catch (e) {
      console.warn("Could not load saved batch fragments:", e);
    }
    // Default initial 2 boxes: A and B
    return [
      { id: `frag-${Date.now()}-0`, label: "A", text: "", status: "idle" },
      { id: `frag-${Date.now()}-1`, label: "B", text: "", status: "idle" },
    ];
  });



  // Save text to localStorage
  useEffect(() => {
    try {
      const toSave = fragments.map(f => ({ id: f.id, text: f.text }));
      localStorage.setItem("multitts_batch_fragments", JSON.stringify(toSave));
    } catch (e) {}
  }, [fragments]);

  // Batch execution states
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [currentRunningIndex, setCurrentRunningIndex] = useState<number | null>(null);
  const [overallProgress, setOverallProgress] = useState<{ current: number; total: number } | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<BatchFragment[] | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  // Cancellation and interruption refs
  const cancelRequestedRef = useRef<boolean>(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Master text box for automatic splitting by uppercase `PARTE`
  const [masterText, setMasterText] = useState<string>(() => {
    try {
      return localStorage.getItem("multitts_batch_master_text") || "";
    } catch {
      return "";
    }
  });
  const [stripParteLine, setStripParteLine] = useState<boolean>(false);
  const [splitNotice, setSplitNotice] = useState<string | null>(null);

  // Option to automatically replace {{@dlg1}}, {{@dlg2}}... with Speaker 1:, Speaker 2:...
  const [replaceTagsWithSpeaker, setReplaceTagsWithSpeaker] = useState<boolean>(() => {
    try {
      return localStorage.getItem("multitts_batch_replace_speaker") === "true";
    } catch {
      return false;
    }
  });
  const [speakerReplaceNotice, setSpeakerReplaceNotice] = useState<string | null>(null);
  const speakerUndoSnapshotRef = useRef<{ masterText: string; fragments: Array<{ id: string; text: string }> } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("multitts_batch_replace_speaker", String(replaceTagsWithSpeaker));
    } catch {}
  }, [replaceTagsWithSpeaker]);

  useEffect(() => {
    try {
      localStorage.setItem("multitts_batch_master_text", masterText);
    } catch {}
  }, [masterText]);

  // Staggered reverse clipboard copy states (e.g., E -> D -> C -> B -> A)
  const [isCopyingStaggered, setIsCopyingStaggered] = useState<boolean>(false);
  const [copyIntervalMs, setCopyIntervalMs] = useState<number>(350);
  const [autoFitUnder5s, setAutoFitUnder5s] = useState<boolean>(true);
  const [copyProgress, setCopyProgress] = useState<{ current: number; total: number; currentLabel: string; sequenceText: string; effectiveDelayMs: number } | null>(null);
  const [copiedFragmentIds, setCopiedFragmentIds] = useState<Record<string, boolean>>({});
  const [activeCopyingFragId, setActiveCopyingFragId] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<{ type: "success" | "warning" | "error"; message: string } | null>(null);
  const cancelCopyRef = useRef<boolean>(false);

  // Environment & permission tracking for clipboard bypass strategies
  const [isInIframe] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && window.self !== window.top;
    } catch {
      return true;
    }
  });
  const [clipboardPerm, setClipboardPerm] = useState<"granted" | "prompt" | "denied" | "unknown">("unknown");

  useEffect(() => {
    let mounted = true;
    let statusObj: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (mounted && statusObj) {
        setClipboardPerm(statusObj.state as "granted" | "prompt" | "denied");
      }
    };

    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      navigator.permissions
        .query({ name: "clipboard-write" as PermissionName })
        .then((res) => {
          if (!mounted) return;
          statusObj = res;
          setClipboardPerm(res.state as "granted" | "prompt" | "denied");
          res.addEventListener("change", handlePermChange);
        })
        .catch(() => {
          if (mounted) setClipboardPerm("unknown");
        });
    }

    return () => {
      mounted = false;
      if (statusObj) {
        statusObj.removeEventListener("change", handlePermChange);
      }
    };
  }, []);

  // Unblockable fallback: Rapid Key-Step mode (Space / Enter / Click advances E -> D -> ... -> A)
  const [isKeyStepMode, setIsKeyStepMode] = useState<boolean>(false);
  const [keyStepQueue, setKeyStepQueue] = useState<BatchFragment[]>([]);
  const [keyStepIndex, setKeyStepIndex] = useState<number>(0);

  useEffect(() => {
    return () => {
      cancelCopyRef.current = true;
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);


  // Add a new fragment
  const handleAddFragment = () => {
    setFragments(prev => {
      const nextIndex = prev.length;
      const newFrag: BatchFragment = {
        id: `frag-${Date.now()}-${nextIndex}`,
        label: getFragmentLabel(nextIndex),
        text: "",
        status: "idle",
      };
      return [...prev, newFrag];
    });
  };

  // Remove a fragment by index and recalculate labels A, B, C...
  const handleRemoveFragment = (indexToRemove: number) => {
    if (isBatchRunning) return;
    setFragments(prev => {
      const updated = prev.filter((_, idx) => idx !== indexToRemove);
      // Re-index remaining fragments so labels remain continuous (A, B, C...)
      return updated.map((frag, idx) => ({
        ...frag,
        label: getFragmentLabel(idx),
      }));
    });
  };

  // Update text of a specific fragment with sanitization (and optional {{@dlgN}} -> Speaker N: conversion)
  const handleFragmentTextChange = (index: number, rawText: string) => {
    const hasImageTags = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/i.test(rawText);
    let cleaned = cleanPastedOrEnteredText(rawText);
    let replacedSpeakerCount = 0;

    if (replaceTagsWithSpeaker) {
      const converted = replaceDialogueTagsWithSpeakers(cleaned);
      cleaned = converted.text;
      replacedSpeakerCount = converted.count;
    }

    const noticeParts: string[] = [];
    if (hasImageTags) noticeParts.push("🗑️ Etiqueta [IMAGEN: ...] eliminada");
    if (replacedSpeakerCount > 0) noticeParts.push(`🗣️ ${replacedSpeakerCount} etiqueta(s) → Speaker N:`);

    setFragments(prev => prev.map((frag, idx) => {
      if (idx !== index) return frag;
      return {
        ...frag,
        text: cleaned,
        status: frag.status === "completed" ? "idle" : frag.status,
        cleanNotice: noticeParts.length > 0 ? noticeParts.join(" • ") : null,
      };
    }));

    if (noticeParts.length > 0) {
      setTimeout(() => {
        setFragments(prev => prev.map((frag, idx) => {
          if (idx !== index) return frag;
          return { ...frag, cleanNotice: null };
        }));
      }, 3500);
    }
  };

  // Toggle automatic {{@dlg1}} / {{@dlg2}} -> Speaker 1: / Speaker 2: replacement
  const handleToggleReplaceTagsWithSpeaker = (enabled: boolean) => {
    if (isBatchRunning || isCopyingStaggered) return;
    setReplaceTagsWithSpeaker(enabled);

    if (enabled) {
      speakerUndoSnapshotRef.current = {
        masterText,
        fragments: fragments.map(f => ({ id: f.id, text: f.text })),
      };

      const masterConv = replaceDialogueTagsWithSpeakers(masterText);
      let totalReplaced = masterConv.count;

      if (masterConv.count > 0) {
        setMasterText(masterConv.text);
      }

      setFragments(prev => prev.map(frag => {
        const conv = replaceDialogueTagsWithSpeakers(frag.text);
        totalReplaced += conv.count;
        if (conv.count === 0) return frag;
        return {
          ...frag,
          text: conv.text,
          status: frag.status === "completed" ? "idle" : frag.status,
        };
      }));

      if (totalReplaced > 0) {
        setSpeakerReplaceNotice(
          `✅ Se reemplazaron ${totalReplaced} etiquetas ({{@dlg1}}, {{@dlg2}}...) por Speaker 1:, Speaker 2:...`
        );
      } else {
        speakerUndoSnapshotRef.current = null;
        setSpeakerReplaceNotice(
          "✅ Modo activo: al pegar o escribir etiquetas ({{@dlg1}}, {{@dlg2}}...), se convertirán automáticamente a Speaker 1:, Speaker 2:..."
        );
      }
    } else {
      speakerUndoSnapshotRef.current = null;
      setSpeakerReplaceNotice(null);
    }
  };

  const handleUndoSpeakerReplacement = () => {
    const snap = speakerUndoSnapshotRef.current;
    if (!snap || isBatchRunning || isCopyingStaggered) return;
    setMasterText(snap.masterText);
    setFragments(prev =>
      prev.map(frag => {
        const orig = snap.fragments.find(item => item.id === frag.id);
        return orig ? { ...frag, text: orig.text } : frag;
      })
    );
    speakerUndoSnapshotRef.current = null;
    setReplaceTagsWithSpeaker(false);
    setSpeakerReplaceNotice(null);
  };

  // Clear text for a specific fragment
  const handleClearFragmentText = (index: number) => {
    if (isBatchRunning) return;
    setFragments(prev => prev.map((frag, idx) => {
      if (idx !== index) return frag;
      if (frag.audioUrl) URL.revokeObjectURL(frag.audioUrl);
      return {
        ...frag,
        text: "",
        status: "idle",
        progressText: undefined,
        errorMessage: undefined,
        audioBlob: null,
        audioUrl: null,
      };
    }));
  };

  // Clear all fragments immediately to start from zero (with non-blocking undo option)
  const handleClearAllFragments = () => {
    if (isBatchRunning || isCopyingStaggered) return;

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      setActivePlayingId(null);
    }

    const hadContent = fragments.some(f => f.text.trim().length > 0) || fragments.length > 2 || masterText.trim().length > 0;
    if (hadContent) {
      setUndoSnapshot(fragments.map(f => ({
        ...f,
        status: "idle",
        progressText: undefined,
        errorMessage: undefined,
        audioBlob: null,
        audioUrl: null,
      })));
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setUndoSnapshot(null);
      }, 8000);
    }

    fragments.forEach(f => {
      if (f.audioUrl) URL.revokeObjectURL(f.audioUrl);
    });

    try {
      localStorage.removeItem("multitts_batch_fragments");
      localStorage.removeItem("multitts_batch_master_text");
    } catch (e) {}

    onSetApiError(null);
    setMasterText("");
    setSplitNotice(null);
    setCopyNotice(null);
    setSpeakerReplaceNotice(null);
    speakerUndoSnapshotRef.current = null;
    setIsKeyStepMode(false);
    setKeyStepQueue([]);
    setKeyStepIndex(0);
    setCopiedFragmentIds({});
    setFragments([
      { id: `frag-${Date.now()}-0`, label: "A", text: "", status: "idle" },
      { id: `frag-${Date.now()}-1`, label: "B", text: "", status: "idle" },
    ]);
  };

  const handleUndoClearAll = () => {
    if (!undoSnapshot || isBatchRunning || isCopyingStaggered) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setFragments(undoSnapshot);
    setUndoSnapshot(null);
  };

  // Split masterText by strict uppercase `PARTE` and distribute into A, B, C...
  const detectedParts = splitTextByUppercaseParte(masterText, stripParteLine);

  const handleDistributeMasterText = () => {
    if (isBatchRunning || isCopyingStaggered) return;
    const parts = splitTextByUppercaseParte(masterText, stripParteLine);
    if (parts.length === 0) {
      onSetApiError("Pega un texto en el cuadro principal antes de dividirlo en fragmentos.");
      return;
    }

    onSetApiError(null);
    setCopyNotice(null);
    setIsKeyStepMode(false);
    setKeyStepQueue([]);
    setKeyStepIndex(0);
    setCopiedFragmentIds({});

    fragments.forEach(f => {
      if (f.audioUrl) URL.revokeObjectURL(f.audioUrl);
    });

    const now = Date.now();
    const nextFragments: BatchFragment[] = parts.map((chunk, idx) => ({
      id: `frag-${now}-${idx}`,
      label: getFragmentLabel(idx),
      text: replaceTagsWithSpeaker ? replaceDialogueTagsWithSpeakers(chunk).text : chunk,
      status: "idle",
    }));

    // Keep at least A and B boxes visible even if text had only 1 part
    if (nextFragments.length === 1) {
      nextFragments.push({
        id: `frag-${now}-1`,
        label: "B",
        text: "",
        status: "idle",
      });
    }

    setFragments(nextFragments);
    const lastLabel = getFragmentLabel(parts.length - 1);
    setSplitNotice(`✅ Texto distribuido en ${parts.length} ${parts.length === 1 ? "fragmento (A)" : `fragmentos (A → ${lastLabel})`}.`);
    setTimeout(() => setSplitNotice(null), 5000);
  };

  // Staggered clipboard copy in REVERSE order (last filled -> ... -> A)
  const handleStartStaggeredReverseCopy = async () => {
    if (isBatchRunning || isCopyingStaggered) return;

    const filled = fragments.filter(f => f.text.trim().length > 0);
    if (filled.length === 0) {
      onSetApiError("No hay fragmentos con texto para copiar al portapapeles.");
      return;
    }

    onSetApiError(null);
    setCopyNotice(null);
    setIsKeyStepMode(false);
    setCopiedFragmentIds({});
    setActiveCopyingFragId(null);
    cancelCopyRef.current = false;
    setIsCopyingStaggered(true);

    const reversed = [...filled].reverse();
    const sequenceText = reversed.map(f => f.label).join(" → ");
    let copiedCount = 0;

    // Chrome permanently allows delayed clipboard writes ONLY when clipboard-write is "granted" (typically outside iframes).
    // Otherwise transient user activation expires strictly at 5.0 seconds, so we auto-fit delays within ~4.2 seconds.
    const hasPermanentPerm = clipboardPerm === "granted";
    const gapCount = Math.max(1, reversed.length - 1);
    const effectiveDelayMs =
      !hasPermanentPerm && autoFitUnder5s && reversed.length > 1
        ? Math.min(copyIntervalMs, Math.max(180, Math.floor(4200 / gapCount)))
        : copyIntervalMs;

    let preferAsyncApi = hasPermanentPerm || (!isInIframe && clipboardPerm === "prompt");

    try {
      for (let i = 0; i < reversed.length; i++) {
        if (cancelCopyRef.current) break;

        const frag = reversed[i];
        setActiveCopyingFragId(frag.id);
        setCopyProgress({
          current: i + 1,
          total: reversed.length,
          currentLabel: frag.label,
          sequenceText,
          effectiveDelayMs,
        });

        const result = await copyFragmentWithBestMethod(frag.text.trim(), preferAsyncApi);
        if (!result.ok) {
          // Automatically switch to 100% unblockable Rapid Key-Step mode from this exact remaining fragment!
          setKeyStepQueue(reversed);
          setKeyStepIndex(i);
          setIsKeyStepMode(true);
          setCopyNotice({
            type: "warning",
            message: `El navegador bloqueó el temporizador en el Fragmento ${frag.label}${copiedCount > 0 ? ` (${copiedCount} ya copiados)` : ""}. Usa el Modo Tecla Rápida abajo: pulsa ESPACIO o ENTER para copiar los restantes al instante (100% infalible).`,
          });
          return;
        }

        // If Async API didn't work once, stay on synchronous execCommand for speed & gesture preservation
        if (!result.usedAsyncApi) {
          preferAsyncApi = false;
        }

        copiedCount++;
        setCopiedFragmentIds(prev => ({ ...prev, [frag.id]: true }));

        if (i < reversed.length - 1 && !cancelCopyRef.current) {
          await new Promise<void>(resolve => {
            window.setTimeout(resolve, effectiveDelayMs);
          });
        }
      }

      if (cancelCopyRef.current) {
        setCopyNotice({
          type: "error",
          message: `Copia escalonada detenida (${copiedCount} de ${reversed.length} copiados).`,
        });
      } else {
        setCopyNotice({
          type: "success",
          message: `✅ Copiados en orden escalonado (${sequenceText}) con pausa de ${(effectiveDelayMs / 1000).toFixed(2)}s. El Fragmento ${reversed[reversed.length - 1].label} quedó arriba en tu historial.`,
        });
      }
    } catch (err: any) {
      setCopyNotice({
        type: "error",
        message: err?.message || "No se pudo completar la copia escalonada al portapapeles.",
      });
    } finally {
      setIsCopyingStaggered(false);
      setActiveCopyingFragId(null);
      setCopyProgress(null);
    }
  };

  // Start interactive Rapid Key-Step mode manually (100% unblockable inside any iframe)
  const handleStartKeyStepMode = () => {
    if (isBatchRunning || isCopyingStaggered) return;
    const filled = fragments.filter(f => f.text.trim().length > 0);
    if (filled.length === 0) return;

    const reversed = [...filled].reverse();
    onSetApiError(null);
    setCopyNotice(null);
    setCopiedFragmentIds({});
    setKeyStepQueue(reversed);
    setKeyStepIndex(0);
    setIsKeyStepMode(true);
  };

  const handleCopyNextInKeyMode = () => {
    if (!isKeyStepMode || keyStepIndex >= keyStepQueue.length) return;
    const frag = keyStepQueue[keyStepIndex];
    const ok = syncExecCommandCopy(frag.text.trim());
    if (!ok && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(frag.text.trim()).catch(() => {});
    }

    setCopiedFragmentIds(prev => ({ ...prev, [frag.id]: true }));
    const nextIdx = keyStepIndex + 1;
    if (nextIdx >= keyStepQueue.length) {
      const sequenceText = keyStepQueue.map(f => f.label).join(" → ");
      setIsKeyStepMode(false);
      setKeyStepQueue([]);
      setKeyStepIndex(0);
      setCopyNotice({
        type: "success",
        message: `✅ ¡Completado! Copiados (${sequenceText}). El Fragmento ${keyStepQueue[keyStepQueue.length - 1].label} quedó arriba en tu historial.`,
      });
    } else {
      setKeyStepIndex(nextIdx);
    }
  };

  const handleCancelKeyStepMode = () => {
    setIsKeyStepMode(false);
    setKeyStepQueue([]);
    setKeyStepIndex(0);
  };

  // Listen to Space or Enter keystrokes during Rapid Key-Step mode so user can just tap Space/Enter
  useEffect(() => {
    if (!isKeyStepMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;

      if (e.code === "Space" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        handleCopyNextInKeyMode();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleCancelKeyStepMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleCancelStaggeredCopy = () => {
    cancelCopyRef.current = true;
  };

  // Trigger download of an audio blob with STRICT name: "${label}.mp3" (e.g. A.mp3)
  const downloadFragmentAudio = (blob: Blob, label: string) => {
    const fileName = `${label}.mp3`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 20000);
  };



  // Synthesize single segment with retry logic
  const synthesizeSegment = async (
    textToSpeak: string, 
    voiceCode: string, 
    retries = 3
  ): Promise<Blob> => {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: textToSpeak,
            voice: voiceCode,
            rate: rate,
            pitch: pitch,
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Error del servidor de voz (${response.status})`);
        }

        return await response.blob();
      } catch (err: any) {
        if (attempt < retries) {
          const waitTime = attempt * 400 + Math.floor(Math.random() * 150);
          await new Promise(r => setTimeout(r, waitTime));
        } else {
          throw err;
        }
      }
    }
    throw new Error("No se pudo sintetizar el segmento después de varios intentos.");
  };

  // Helper to synthesize all segments of a single fragment using up to 4 parallel workers
  const processOneFragment = async (
    frag: BatchFragment,
    index: number
  ): Promise<Blob | null> => {
    const trimmed = frag.text.trim();
    if (!trimmed) {
      return null;
    }

    setFragments(prev => prev.map((f, i) => i === index ? {
      ...f,
      status: "synthesizing",
      progressText: "Preparando síntesis paralela...",
      errorMessage: undefined
    } : f));

    const segments = parseDialogueSegmentsForSynthesis(
      trimmed,
      voices,
      selectedVoice,
      omitParenthesesAndSymbols,
      customTagMap,
      characterNames
    );

    if (segments.length === 0) {
      throw new Error("El texto no contiene oraciones válidas para sintetizar.");
    }

    const blobs: Blob[] = new Array(segments.length);
    let nextSegIdx = 0;
    let completedCount = 0;
    const workerCount = Math.min(4, segments.length);

    const worker = async () => {
      while (true) {
        if (cancelRequestedRef.current) {
          throw new Error("Proceso cancelado por el usuario.");
        }
        const segIdx = nextSegIdx++;
        if (segIdx >= segments.length) break;

        const seg = segments[segIdx];
        const blob = await synthesizeSegment(seg.text, seg.voiceCode, 4);
        blobs[segIdx] = blob;
        completedCount++;

        setFragments(prev => prev.map((f, i) => i === index ? {
          ...f,
          progressText: `Sintetizando ${completedCount}/${segments.length} (${seg.voiceName})...`
        } : f));
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    // Merge blobs into a single MP3 in exact original order
    const mergedBlob = new Blob(blobs, { type: "audio/mpeg" });
    const audioUrl = URL.createObjectURL(mergedBlob);

    if (onSaveToHistory) {
      const historyItem: HistoryItem = {
        id: `batch-${frag.label}-${Date.now()}`,
        title: `Fragmento ${frag.label}`,
        text: frag.text,
        voiceCode: selectedVoice?.code || "es-MX-JorgeNeural",
        voiceName: selectedVoice?.name || "Jorge",
        country: selectedVoice?.country || "México",
        gender: selectedVoice?.gender || "male",
        timestamp: Date.now(),
        audioUrl: audioUrl,
        rate: rate,
        pitch: pitch,
      };
      onSaveToHistory(historyItem);
    }

    return mergedBlob;
  };

  // Start high-speed pipelined batch synthesis across A -> B -> C using 4 concurrent warm sockets
  const handleStartBatch = async () => {
    const filledIndices = fragments
      .map((f, idx) => (f.text.trim().length > 0 ? idx : -1))
      .filter(idx => idx !== -1);

    if (filledIndices.length === 0) {
      onSetApiError("Ingresa al menos un fragmento con texto para iniciar la síntesis.");
      return;
    }

    onSetApiError(null);
    cancelRequestedRef.current = false;
    setIsBatchRunning(true);

    // Prepare parsed segments for every filled fragment upfront
    interface FragJob {
      fragIndex: number;
      frag: BatchFragment;
      segments: ReturnType<typeof parseDialogueSegmentsForSynthesis>;
      blobs: (Blob | null)[];
      completedSegs: number;
      failedError: string | null;
      downloaded: boolean;
    }

    const jobs: FragJob[] = [];
    const segTasks: Array<{ jobIdx: number; segIdx: number }> = [];

    for (const fragIdx of filledIndices) {
      const frag = fragments[fragIdx];
      const segments = parseDialogueSegmentsForSynthesis(
        frag.text.trim(),
        voices,
        selectedVoice,
        omitParenthesesAndSymbols,
        customTagMap,
        characterNames
      );

      if (segments.length === 0) {
        setFragments(prev => prev.map((f, idx) => idx === fragIdx ? {
          ...f,
          status: "error",
          errorMessage: "El texto no contiene oraciones válidas para sintetizar.",
          progressText: undefined,
        } : f));
        continue;
      }

      const jobIdx = jobs.length;
      jobs.push({
        fragIndex: fragIdx,
        frag,
        segments,
        blobs: new Array(segments.length).fill(null),
        completedSegs: 0,
        failedError: null,
        downloaded: false,
      });

      for (let s = 0; s < segments.length; s++) {
        segTasks.push({ jobIdx, segIdx: s });
      }

      setFragments(prev => prev.map((f, idx) => idx === fragIdx ? {
        ...f,
        status: "synthesizing",
        progressText: `En cola (0/${segments.length})...`,
        errorMessage: undefined,
      } : f));
    }

    if (jobs.length === 0) {
      setIsBatchRunning(false);
      return;
    }

    setOverallProgress({ current: 1, total: jobs.length });
    setCurrentRunningIndex(jobs[0].fragIndex);

    // Track in-order download pointer so A.mp3 downloads first, then B.mp3, then C.mp3 without waiting between synthesis jobs!
    let nextDownloadJobIdx = 0;
    let downloadLock = false;

    const flushCompletedDownloadsInOrder = async () => {
      if (downloadLock) return;
      downloadLock = true;
      try {
        while (nextDownloadJobIdx < jobs.length) {
          const job = jobs[nextDownloadJobIdx];

          if (job.failedError) {
            nextDownloadJobIdx++;
            setOverallProgress({ current: Math.min(nextDownloadJobIdx + 1, jobs.length), total: jobs.length });
            if (nextDownloadJobIdx < jobs.length) {
              setCurrentRunningIndex(jobs[nextDownloadJobIdx].fragIndex);
            }
            continue;
          }

          if (job.completedSegs < job.segments.length) {
            break;
          }

          // All segments for this fragment are ready -> merge & download immediately
          const validBlobs = job.blobs.filter((b): b is Blob => b !== null);
          const mergedBlob = new Blob(validBlobs, { type: "audio/mpeg" });
          const audioUrl = URL.createObjectURL(mergedBlob);

          setFragments(prev => prev.map((f, idx) => idx === job.fragIndex ? {
            ...f,
            status: "downloading",
            progressText: `Descargando ${f.label}.mp3...`,
            audioBlob: mergedBlob,
            audioUrl,
          } : f));

          downloadFragmentAudio(mergedBlob, job.frag.label);

          if (onSaveToHistory) {
            onSaveToHistory({
              id: `batch-${job.frag.label}-${Date.now()}`,
              title: `Fragmento ${job.frag.label}`,
              text: job.frag.text,
              voiceCode: selectedVoice?.code || "es-MX-JorgeNeural",
              voiceName: selectedVoice?.name || "Jorge",
              country: selectedVoice?.country || "México",
              gender: selectedVoice?.gender || "male",
              timestamp: Date.now(),
              audioUrl,
              rate,
              pitch,
            });
          }

          job.downloaded = true;
          setFragments(prev => prev.map((f, idx) => idx === job.fragIndex ? {
            ...f,
            status: "completed",
            progressText: `✅ Descargado como ${f.label}.mp3`,
          } : f));

          nextDownloadJobIdx++;
          setOverallProgress({ current: Math.min(nextDownloadJobIdx + 1, jobs.length), total: jobs.length });
          if (nextDownloadJobIdx < jobs.length) {
            setCurrentRunningIndex(jobs[nextDownloadJobIdx].fragIndex);
          }

          // Tiny yield so browser handles sequential file download events cleanly
          await new Promise(r => setTimeout(r, 40));
        }
      } finally {
        downloadLock = false;
      }
    };

    try {
      let nextTaskIdx = 0;
      const concurrency = Math.min(4, segTasks.length);

      const worker = async () => {
        while (true) {
          if (cancelRequestedRef.current) break;
          const taskIdx = nextTaskIdx++;
          if (taskIdx >= segTasks.length) break;

          const { jobIdx, segIdx } = segTasks[taskIdx];
          const job = jobs[jobIdx];

          if (job.failedError) continue;

          const seg = job.segments[segIdx];
          try {
            const blob = await synthesizeSegment(seg.text, seg.voiceCode, 4);
            if (cancelRequestedRef.current) break;

            job.blobs[segIdx] = blob;
            job.completedSegs++;

            if (!job.failedError && job.completedSegs < job.segments.length) {
              setFragments(prev => prev.map((f, idx) => idx === job.fragIndex ? {
                ...f,
                progressText: `Sintetizando ${job.completedSegs}/${job.segments.length} (${seg.voiceName})...`
              } : f));
            } else if (!job.failedError && job.completedSegs === job.segments.length) {
              void flushCompletedDownloadsInOrder();
            }
          } catch (err: any) {
            job.failedError = err.message || "Error al sintetizar este fragmento";
            console.error(`Error processing fragment ${job.frag.label}:`, err);
            setFragments(prev => prev.map((f, idx) => idx === job.fragIndex ? {
              ...f,
              status: "error",
              errorMessage: job.failedError || "Error al sintetizar este fragmento",
              progressText: undefined,
            } : f));
            void flushCompletedDownloadsInOrder();
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (!cancelRequestedRef.current) {
        await flushCompletedDownloadsInOrder();
      }
    } finally {
      setIsBatchRunning(false);
      setCurrentRunningIndex(null);
      setOverallProgress(null);
    }
  };

  // Synthesize a single specific fragment manually
  const handleSynthesizeSingle = async (index: number) => {
    if (isBatchRunning) return;
    const frag = fragments[index];
    if (!frag.text.trim()) return;

    onSetApiError(null);
    cancelRequestedRef.current = false;
    setCurrentRunningIndex(index);

    try {
      const mergedBlob = await processOneFragment(frag, index);
      if (mergedBlob) {
        const audioUrl = URL.createObjectURL(mergedBlob);
        
        setFragments(prev => prev.map((f, idx) => idx === index ? {
          ...f,
          status: "completed",
          progressText: `Listo (${f.label}.mp3)`,
          audioBlob: mergedBlob,
          audioUrl: audioUrl,
        } : f));
        downloadFragmentAudio(mergedBlob, frag.label);
      }
    } catch (err: any) {
      setFragments(prev => prev.map((f, idx) => idx === index ? {
        ...f,
        status: "error",
        errorMessage: err.message || "Error al procesar",
        progressText: undefined,
      } : f));
    } finally {
      setCurrentRunningIndex(null);
    }
  };

  // Cancel running batch
  const handleCancelBatch = () => {
    cancelRequestedRef.current = true;
    setIsBatchRunning(false);
    setCurrentRunningIndex(null);
    setOverallProgress(null);
  };

  // Play/pause preview of a finished fragment
  const handleTogglePlayAudio = (id: string, audioUrl: string) => {
    if (activePlayingId === id) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      setActivePlayingId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }

    const audio = new Audio(audioUrl);
    audioPlayerRef.current = audio;
    audio.onended = () => setActivePlayingId(null);
    audio.onerror = () => setActivePlayingId(null);
    audio.play().then(() => {
      setActivePlayingId(id);
    }).catch(e => {
      console.warn("Could not play fragment audio:", e);
      setActivePlayingId(null);
    });
  };

  const filledFragments = fragments.filter(f => f.text.trim().length > 0);
  const totalFilledFragments = filledFragments.length;
  const totalCompletedFragments = fragments.filter(f => f.status === "completed").length;
  const reverseCopyRangeLabel = totalFilledFragments >= 2
    ? `${filledFragments[filledFragments.length - 1].label} → ${filledFragments[0].label}`
    : totalFilledFragments === 1
    ? filledFragments[0].label
    : "Z → A";
  const reverseCopySequenceFull = [...filledFragments].reverse().map(f => f.label).join(" → ");
  const isBusy = isBatchRunning || isCopyingStaggered;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner and Summary Card */}
      <div className={`p-5 rounded-2xl border shadow-sm ${
        isLight ? "bg-white border-slate-200" : "bg-slate-900/60 border-slate-800/80"
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/20">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className={`text-base font-bold tracking-tight ${isLight ? "text-slate-900" : "text-white"}`}>
                  Sintetizador por Lotes de Fragmentos (A, B, C...)
                </h2>
                <p className={`text-xs ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                  Pega diferentes fragmentos independientes. Se sintetizarán uno por uno y se descargarán automáticamente como <span className="font-mono font-bold text-sky-500">A.mp3</span>, <span className="font-mono font-bold text-sky-500">B.mp3</span>...
                </p>
              </div>
            </div>
          </div>

          {/* Quick Stats Badge, Dialogue Manager & Reset button */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs px-3 py-1.5 rounded-xl border font-medium ${
              isLight ? "bg-slate-50 border-slate-200 text-slate-700" : "bg-slate-950/60 border-slate-800 text-slate-300"
            }`}>
              📊 <span className="font-bold text-sky-500">{totalFilledFragments}</span> con texto | <span className="font-bold text-emerald-500">{totalCompletedFragments}</span> completados
            </span>

            {onOpenDialogueVoiceModal && (
              <button
                onClick={onOpenDialogueVoiceModal}
                disabled={isBatchRunning}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm disabled:opacity-40 ${
                  isLight
                    ? "bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-700"
                    : "bg-purple-950/40 hover:bg-purple-900/60 border-purple-900/60 text-purple-300"
                }`}
                title="Configurar qué voces leen los títulos (texto sin etiquetas) y los diálogos"
              >
                <Users className="w-3.5 h-3.5 text-purple-500" />
                <span>Voces de Diálogo y Títulos</span>
              </button>
            )}

            <button
              onClick={handleClearAllFragments}
              disabled={isBusy || (totalFilledFragments === 0 && fragments.length <= 2 && masterText.trim().length === 0)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:pointer-events-none ${
                isLight 
                  ? "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700" 
                  : "bg-rose-950/40 hover:bg-rose-900/60 border-rose-900/60 text-rose-300"
              }`}
              title="Limpiar todos los textos y reiniciar desde el fragmento A"
            >
              <Eraser className="w-3.5 h-3.5 text-rose-500" />
              <span>Limpiar Todo</span>
            </button>
          </div>
        </div>

        {/* Non-blocking Undo banner after clearing all fragments */}
        {undoSnapshot && (
          <div className={`mt-3 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs animate-in fade-in duration-200 ${
            isLight ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-amber-950/40 border-amber-800/60 text-amber-200"
          }`}>
            <span className="font-medium">
              ✨ Se limpiaron todos los fragmentos. Ya puedes empezar a pegar desde cero (A, B...).
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleUndoClearAll}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-all cursor-pointer"
              >
                Deshacer limpieza
              </button>
              <button
                onClick={() => setUndoSnapshot(null)}
                className="p-1 rounded-lg hover:bg-black/10 transition-colors cursor-pointer"
                title="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Checkbox to automatically replace {{@dlg1}}, {{@dlg2}}... with Speaker 1:, Speaker 2:... */}
        <div className={`mt-4 p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
          replaceTagsWithSpeaker
            ? isLight
              ? "bg-emerald-50/80 border-emerald-300 text-emerald-950"
              : "bg-emerald-950/35 border-emerald-700/60 text-emerald-200"
            : isLight
            ? "bg-slate-50 border-slate-200 text-slate-800"
            : "bg-slate-950/50 border-slate-800 text-slate-200"
        }`}>
          <label className="flex items-start sm:items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={replaceTagsWithSpeaker}
              onChange={(e) => handleToggleReplaceTagsWithSpeaker(e.target.checked)}
              disabled={isBusy}
              className="w-4 h-4 mt-0.5 sm:mt-0 rounded accent-emerald-500 cursor-pointer shrink-0"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-bold flex flex-wrap items-center gap-1.5">
                <UserCheck className={`w-3.5 h-3.5 shrink-0 ${replaceTagsWithSpeaker ? "text-emerald-500" : "text-slate-400"}`} />
                <span>Reemplazar etiquetas automáticamente (<code className="font-mono text-sky-500">{"{{@dlg1}}"}</code>, <code className="font-mono text-sky-500">{"{{@dlg2}}"}</code>... → <code className="font-mono text-emerald-500">Speaker 1:</code>, <code className="font-mono text-emerald-500">Speaker 2:</code>...)</span>
              </div>
              <p className={`text-[11px] ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                Al activar esta casilla se convierten al instante todas las etiquetas actuales y cualquier texto nuevo que pegues en el cuadro principal o en los fragmentos A, B, C...
              </p>
            </div>
          </label>

          {replaceTagsWithSpeaker && (
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 self-start sm:self-center shrink-0">
              Speaker N: Activo
            </span>
          )}
        </div>

        {speakerReplaceNotice && (
          <div className={`mt-2.5 p-2.5 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 animate-in fade-in duration-200 ${
            isLight ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-emerald-950/40 border-emerald-800/60 text-emerald-300"
          }`}>
            <span>{speakerReplaceNotice}</span>
            <div className="flex items-center gap-2">
              {speakerUndoSnapshotRef.current && (
                <button
                  onClick={handleUndoSpeakerReplacement}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition-all cursor-pointer"
                >
                  Deshacer reemplazo
                </button>
              )}
              <button
                onClick={() => setSpeakerReplaceNotice(null)}
                className="p-0.5 hover:opacity-70 cursor-pointer"
                title="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Informative Note */}
        <div className={`mt-3 p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
          isLight ? "bg-sky-50/70 border-sky-200 text-sky-900" : "bg-sky-950/30 border-sky-800/40 text-sky-300"
        }`}>
          <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
          <div className="leading-relaxed text-[11px] space-y-1">
            <div>
              <span className="font-bold">Sintetizado Paralelo Calibrado (~228 req/min):</span> Todos tus fragmentos (A, B, C...) se procesan en paralelo usando 4 sesiones persistentes con Microsoft sin saturar la IP, descargándose en orden (<span className="font-mono font-bold">A.mp3 → B.mp3 → C.mp3</span>).
            </div>
            <div className="opacity-90">
              <span className="font-bold">📖 Títulos en el primer fragmento:</span> Si tu fragmento incluye el título del capítulo, se leerá con la <strong>Voz de Narrador/Títulos</strong> ({narratorVoiceName}) y, al llegar las etiquetas como <code>{"{{@dlg1}}"}</code> o <code>{"{{@dlg2}}"}</code>, continuará con los cambios de voz correspondientes.
            </div>
          </div>
        </div>
      </div>

      {/* Master Paste & Auto-Split by uppercase PARTE */}
      <div className={`p-5 rounded-2xl border shadow-sm space-y-3 ${
        isLight ? "bg-white border-slate-200" : "bg-slate-900/60 border-slate-800/80"
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white shadow-sm">
              <Scissors className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                Pegar Texto Completo y Dividir por <span className="font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400">PARTE</span>
              </h3>
              <p className={`text-[11px] ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                Pega tu texto con subtítulos en mayúscula (<span className="font-mono font-bold">PARTE</span>). Se cortará y repartirá automáticamente en A, B, C...
              </p>
            </div>
          </div>

          {masterText.trim() && (
            <span className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl border self-start sm:self-auto ${
              detectedParts.length > 1
                ? isLight
                  ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                  : "bg-indigo-950/50 border-indigo-700/60 text-indigo-300"
                : isLight
                ? "bg-slate-100 border-slate-200 text-slate-600"
                : "bg-slate-950/60 border-slate-800 text-slate-400"
            }`}>
              {detectedParts.length} {detectedParts.length === 1 ? "parte detectada (A)" : `partes detectadas (A → ${getFragmentLabel(detectedParts.length - 1)})`}
            </span>
          )}
        </div>

        <div className="relative">
          <textarea
            value={masterText}
            onChange={(e) => {
              const val = e.target.value;
              setMasterText(replaceTagsWithSpeaker ? replaceDialogueTagsWithSpeakers(val).text : val);
            }}
            disabled={isBusy}
            placeholder={`Pega aquí tu texto completo con la palabra clave PARTE en mayúsculas...\n\nEjemplo:\nPARTE 1\nTexto del primer fragmento...\n\nPARTE 2\nTexto del segundo fragmento...\n\nPARTE 3\nTexto del tercer fragmento...`}
            className={`w-full h-36 resize-y rounded-xl border p-3.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-all ${
              isLight
                ? "bg-slate-50 text-slate-900 border-slate-200 placeholder:text-slate-400"
                : "bg-slate-950/60 text-slate-200 border-slate-800/80 placeholder:text-slate-600"
            }`}
          />
          {masterText && !isBusy && (
            <button
              onClick={() => {
                setMasterText("");
                setSplitNotice(null);
              }}
              className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg border text-xs transition-all cursor-pointer ${
                isLight
                  ? "bg-white hover:bg-slate-100 border-slate-200 text-slate-500"
                  : "bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-400"
              }`}
              title="Limpiar cuadro de pegado completo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className={`flex items-center gap-2 text-xs cursor-pointer select-none ${
            isLight ? "text-slate-600" : "text-slate-300"
          }`}>
            <input
              type="checkbox"
              checked={stripParteLine}
              onChange={(e) => setStripParteLine(e.target.checked)}
              disabled={isBusy}
              className="w-4 h-4 rounded accent-indigo-500 cursor-pointer"
            />
            <span>Omitir la línea de título <span className="font-mono font-bold">PARTE</span> al repartir</span>
          </label>

          <button
            onClick={handleDistributeMasterText}
            disabled={isBusy || detectedParts.length === 0}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 shadow-md shadow-indigo-500/20 active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2 text-xs cursor-pointer"
          >
            <Scissors className="w-4 h-4" />
            <span>
              {detectedParts.length > 0
                ? `Dividir y Distribuir (${detectedParts.length === 1 ? "A" : `A → ${getFragmentLabel(detectedParts.length - 1)}`})`
                : "Dividir y Distribuir (A, B, C...)"}
            </span>
          </button>
        </div>

        {splitNotice && (
          <div className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in duration-200 ${
            isLight ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-emerald-950/40 border-emerald-800/60 text-emerald-300"
          }`}>
            <span>{splitNotice}</span>
            <button onClick={() => setSplitNotice(null)} className="p-0.5 hover:opacity-70 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Staggered Reverse Clipboard Copy Bar (Last -> A) */}
      <div className={`p-4 rounded-2xl border shadow-sm space-y-3 ${
        isLight ? "bg-amber-50/40 border-amber-200/80" : "bg-slate-900/60 border-amber-900/40"
      }`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 text-slate-950 shadow-sm shrink-0">
              <ArrowDownUp className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className={`text-xs sm:text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                  Copia Escalonada al Portapapeles (Del Último al Primero)
                </h3>
                {clipboardPerm === "granted" && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                    Permiso Permanente Activo
                  </span>
                )}
              </div>
              <p className={`text-[11px] ${isLight ? "text-slate-600" : "text-slate-400"}`}>
                {totalFilledFragments > 0
                  ? <>Orden de copia: <span className="font-mono font-bold text-amber-500">{reverseCopySequenceFull}</span> (ideal para historial <span className="font-mono font-semibold">Win + V</span>).</>
                  : "Copia automáticamente cada fragmento uno por uno en orden inverso (ej. C → B → A o E → A)."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] ${
              isLight ? "bg-white border-slate-200 text-slate-700" : "bg-slate-950/70 border-slate-800 text-slate-300"
            }`}>
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Pausa:</span>
              <select
                value={copyIntervalMs}
                onChange={(e) => setCopyIntervalMs(Number(e.target.value))}
                disabled={isBusy}
                className="bg-transparent font-mono font-bold focus:outline-none cursor-pointer"
                title="Tiempo de espera entre cada fragmento copiado"
              >
                <option value={200} className="text-slate-900">0.2s (Ultra)</option>
                <option value={350} className="text-slate-900">0.35s (Ráfaga)</option>
                <option value={500} className="text-slate-900">0.5s</option>
                <option value={800} className="text-slate-900">0.8s</option>
                <option value={1200} className="text-slate-900">1.2s</option>
                <option value={2000} className="text-slate-900">2.0s</option>
              </select>
            </div>

            {clipboardPerm !== "granted" && (
              <label
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer select-none ${
                  autoFitUnder5s
                    ? isLight
                      ? "bg-amber-100/70 border-amber-300 text-amber-900 font-semibold"
                      : "bg-amber-950/50 border-amber-700/60 text-amber-300 font-semibold"
                    : isLight
                    ? "bg-white border-slate-200 text-slate-600"
                    : "bg-slate-950/70 border-slate-800 text-slate-400"
                }`}
                title="Chrome bloquea copias automáticas después de 5 segundos sin permiso permanente. Esta opción ajusta la pausa automáticamente para terminar antes de 5s."
              >
                <input
                  type="checkbox"
                  checked={autoFitUnder5s}
                  onChange={(e) => setAutoFitUnder5s(e.target.checked)}
                  disabled={isBusy}
                  className="w-3.5 h-3.5 accent-amber-500 cursor-pointer"
                />
                <Zap className="w-3 h-3 text-amber-500" />
                <span>Auto &lt;5s</span>
              </label>
            )}

            {isCopyingStaggered ? (
              <button
                onClick={handleCancelStaggeredCopy}
                className="px-4 py-2 rounded-xl font-bold bg-rose-600 hover:bg-rose-500 text-white text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
              >
                <StopCircle className="w-4 h-4" />
                <span>Detener Copia</span>
              </button>
            ) : (
              <>
                <button
                  onClick={handleStartStaggeredReverseCopy}
                  disabled={isBusy || totalFilledFragments === 0}
                  className="px-4 py-2 rounded-xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <ClipboardCopy className="w-4 h-4" />
                  <span>Copiar Escalonado ({reverseCopyRangeLabel})</span>
                </button>

                <button
                  onClick={handleStartKeyStepMode}
                  disabled={isBusy || totalFilledFragments === 0}
                  className={`px-3 py-2 rounded-xl font-bold border text-xs flex items-center gap-1.5 transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                    isLight
                      ? "bg-white hover:bg-slate-100 border-slate-300 text-slate-700"
                      : "bg-slate-950/70 hover:bg-slate-800 border-slate-700 text-slate-200"
                  }`}
                  title="Modo 100% libre de bloqueos: pulsa Espacio o Enter una vez por cada fragmento"
                >
                  <Keyboard className="w-3.5 h-3.5 text-amber-500" />
                  <span>Modo Tecla</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* If running inside an iframe without permanent clipboard-write permission, offer 1-click escape to standalone tab */}
        {isInIframe && clipboardPerm !== "granted" && (
          <div className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] ${
            isLight ? "bg-sky-50 border-sky-200 text-sky-900" : "bg-sky-950/30 border-sky-800/50 text-sky-300"
          }`}>
            <span>
              💡 <strong>Nota de vista previa (iframe):</strong> Chrome limita las pausas largas dentro de marcos integrados. Usa <strong>Auto &lt;5s</strong> o abre la app en su propia pestaña para permitir copiado automático sin límite de tiempo.
            </span>
            <a
              href={typeof window !== "undefined" ? window.location.href : "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold flex items-center justify-center gap-1.5 shrink-0 transition-all"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir en Pestaña Propia</span>
            </a>
          </div>
        )}

        {/* Interactive Unblockable Key-Step Mode Banner */}
        {isKeyStepMode && keyStepQueue[keyStepIndex] && (
          <div className={`p-4 rounded-xl border-2 space-y-3 animate-in fade-in duration-200 ${
            isLight ? "bg-amber-100/70 border-amber-400 text-slate-900" : "bg-amber-950/50 border-amber-500/80 text-white"
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Keyboard className="w-4 h-4 text-amber-500" />
                <span>
                  Modo Tecla Rápida Activo ({keyStepIndex + 1} de {keyStepQueue.length}) — Pulsa <kbd className="px-1.5 py-0.5 rounded bg-black/20 border border-current font-mono">ESPACIO</kbd> o <kbd className="px-1.5 py-0.5 rounded bg-black/20 border border-current font-mono">ENTER</kbd>
                </span>
              </div>
              <button
                onClick={handleCancelKeyStepMode}
                className="text-xs px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 font-bold cursor-pointer"
              >
                Cerrar (Esc)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {keyStepQueue.map((frag, idx) => {
                const done = idx < keyStepIndex;
                const current = idx === keyStepIndex;
                return (
                  <span
                    key={frag.id}
                    className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold border ${
                      done
                        ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-400"
                        : current
                        ? "bg-amber-500 text-slate-950 border-amber-400 animate-pulse"
                        : isLight
                        ? "bg-white/70 border-slate-300 text-slate-500"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {frag.label}{done ? " ✓" : current ? " ← Siguiente" : ""}
                  </span>
                );
              })}
            </div>

            <button
              onClick={handleCopyNextInKeyMode}
              className="w-full py-3 rounded-xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer active:scale-[0.99] transition-all"
            >
              <ClipboardCopy className="w-4 h-4" />
              <span>Copiar Ahora: Fragmento {keyStepQueue[keyStepIndex].label} (o presiona ESPACIO)</span>
            </button>
          </div>
        )}

        {isCopyingStaggered && copyProgress && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-2 text-amber-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  Copiando Fragmento {copyProgress.currentLabel} ({copyProgress.current} de {copyProgress.total}) • pausa {(copyProgress.effectiveDelayMs / 1000).toFixed(2)}s...
                </span>
              </span>
              <span className="font-mono text-[11px] text-amber-500">
                {Math.round((copyProgress.current / copyProgress.total) * 100)}%
              </span>
            </div>
            <div className={`w-full h-1.5 rounded-full overflow-hidden border ${
              isLight ? "bg-amber-100 border-amber-200" : "bg-slate-950 border-slate-800"
            }`}>
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-200"
                style={{ width: `${Math.round((copyProgress.current / copyProgress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {copyNotice && !isCopyingStaggered && (
          <div className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in duration-200 ${
            copyNotice.type === "success"
              ? isLight ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-emerald-950/40 border-emerald-800/60 text-emerald-300"
              : copyNotice.type === "warning"
              ? isLight ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-amber-950/40 border-amber-700/60 text-amber-200"
              : isLight ? "bg-rose-50 border-rose-200 text-rose-800" : "bg-rose-950/40 border-rose-800/60 text-rose-300"
          }`}>
            <span>{copyNotice.message}</span>
            <button onClick={() => setCopyNotice(null)} className="p-0.5 hover:opacity-70 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Dynamic List of Fragment Cards */}
      <div className="space-y-4">
        {fragments.map((frag, index) => {
          const charCount = frag.text.length;
          const wordCount = frag.text.trim() ? frag.text.trim().split(/\s+/).length : 0;
          const isProcessingThis = isBatchRunning && currentRunningIndex === index;
          const isBeingCopiedNow = isCopyingStaggered && activeCopyingFragId === frag.id;
          const wasCopiedInBatch = !!copiedFragmentIds[frag.id];

          return (
            <div
              key={frag.id}
              className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-sm ${
                isBeingCopiedNow
                  ? isLight
                    ? "bg-amber-50/60 border-amber-400 ring-2 ring-amber-400/30 shadow-md"
                    : "bg-amber-950/25 border-amber-500/70 ring-2 ring-amber-500/25 shadow-lg"
                  : isProcessingThis
                  ? isLight
                    ? "bg-sky-50/50 border-sky-400 ring-2 ring-sky-400/20 shadow-md"
                    : "bg-sky-950/20 border-sky-500/60 ring-2 ring-sky-500/20 shadow-lg"
                  : frag.status === "completed"
                  ? isLight
                    ? "bg-emerald-50/30 border-emerald-300"
                    : "bg-emerald-950/20 border-emerald-700/60"
                  : isLight
                  ? "bg-white border-slate-200 hover:border-slate-300"
                  : "bg-slate-900/40 border-slate-800/80 hover:border-slate-700/80"
              }`}
            >
              {/* Card Header Bar */}
              <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
                isLight ? "bg-slate-50/80 border-slate-200" : "bg-slate-950/50 border-slate-800/60"
              }`}>
                {/* Left: Prominent Letter Badge */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-xl font-mono font-black text-sm bg-gradient-to-tr from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/30">
                    {frag.label}
                  </div>
                  <div>
                    <span className={`text-xs font-bold ${isLight ? "text-slate-800" : "text-slate-200"}`}>
                      Fragmento {frag.label}
                    </span>
                    <span className={`block text-[10px] font-mono ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                      Archivo: <strong className="text-sky-500">{frag.label}.mp3</strong>
                    </span>
                  </div>
                </div>

                {/* Center: Dynamic Status Badge */}
                <div className="flex items-center gap-2">
                  {isBeingCopiedNow && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/40 animate-pulse">
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Copiando...</span>
                    </span>
                  )}
                  {!isBeingCopiedNow && wasCopiedInBatch && (
                    <span className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/30">
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </span>
                  )}
                  {frag.status === "synthesizing" && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-500 border border-amber-500/30 animate-pulse">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{frag.progressText || "Sintetizando..."}</span>
                    </span>
                  )}
                  {frag.status === "downloading" && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-sky-500/10 text-sky-500 border border-sky-500/30 animate-bounce">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{frag.progressText || `Descargando ${frag.label}...`}</span>
                    </span>
                  )}
                  {frag.status === "completed" && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 font-mono">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{frag.progressText || `${frag.label} completado ✅`}</span>
                    </span>
                  )}
                  {frag.status === "error" && (
                    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-rose-500/10 text-rose-500 border border-rose-500/30" title={frag.errorMessage}>
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span className="max-w-[150px] truncate">{frag.errorMessage || "Error al procesar"}</span>
                    </span>
                  )}
                  {frag.status === "idle" && (
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono border ${
                      isLight ? "bg-slate-100 text-slate-500 border-slate-200" : "bg-slate-900 text-slate-400 border-slate-800"
                    }`}>
                      {charCount > 0 ? "Listo para procesar" : "Vacío"}
                    </span>
                  )}
                </div>



                {/* Right: Actions for this Fragment */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Re-download MP3 or Play if completed */}
                  {frag.audioUrl && (
                    <div className="flex items-center gap-1 bg-slate-950/20 p-1 rounded-xl border border-slate-800/40">
                      <button
                        onClick={() => handleTogglePlayAudio(frag.id, frag.audioUrl!)}
                        className={`p-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          activePlayingId === frag.id
                            ? "bg-amber-500 text-slate-950 font-bold"
                            : isLight ? "bg-white hover:bg-slate-100 text-slate-800 shadow-sm" : "bg-slate-800 hover:bg-slate-700 text-white"
                        }`}
                        title={activePlayingId === frag.id ? "Pausar audio" : `Escuchar ${frag.label}.mp3`}
                      >
                        {activePlayingId === frag.id ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>

                      <button
                        onClick={() => {
                          if (frag.audioBlob) {
                            downloadFragmentAudio(frag.audioBlob, frag.label);
                          }
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          isLight 
                            ? "bg-slate-900 hover:bg-slate-800 text-white" 
                            : "bg-emerald-600 hover:bg-emerald-500 text-white"
                        }`}
                        title={`Descargar ${frag.label}.mp3`}
                      >
                        <Download className="w-3 h-3" />
                        <span>{frag.label}.mp3</span>
                      </button>
                    </div>
                  )}

                  {/* Individual single-process buttons */}
                  {!isBusy && frag.text.trim() && frag.status !== "synthesizing" && (
                    <button
                      onClick={() => handleSynthesizeSingle(index)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                        isLight
                          ? "bg-white hover:bg-slate-100 border-slate-200 text-slate-700"
                          : "bg-slate-950/60 hover:bg-slate-800 border-slate-800 text-slate-300"
                      }`}
                      title={`Sintetizar y descargar únicamente ${frag.label}.mp3`}
                    >
                      <Sparkles className="w-3 h-3 text-sky-500" />
                      <span>{frag.label}.mp3</span>
                    </button>
                  )}

                  {/* Clear text inside this card */}
                  <button
                    onClick={() => handleClearFragmentText(index)}
                    disabled={isBusy || !frag.text}
                    className={`p-1.5 rounded-xl border text-xs transition-all cursor-pointer disabled:opacity-30 ${
                      isLight
                        ? "bg-white hover:bg-slate-100 border-slate-200 text-slate-500"
                        : "bg-slate-950/60 hover:bg-slate-800 border-slate-800 text-slate-400"
                    }`}
                    title="Limpiar texto de este cuadro"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  {/* Delete this card */}
                  <button
                    onClick={() => handleRemoveFragment(index)}
                    disabled={isBusy || fragments.length <= 1}
                    className={`p-1.5 rounded-xl border text-xs transition-all cursor-pointer disabled:opacity-30 ${
                      isLight
                        ? "bg-white hover:bg-rose-50 hover:text-rose-600 border-slate-200 text-slate-500"
                        : "bg-slate-950/60 hover:bg-rose-950/40 hover:text-rose-400 border-slate-800 text-slate-400"
                    }`}
                    title={fragments.length <= 1 ? "Debe haber al menos un fragmento" : `Eliminar cuadro ${frag.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Card Content: Textarea with Automatic Image Tag Filtering */}
              <div className="p-4 space-y-2">
                {frag.cleanNotice && (
                  <div className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-2 animate-fade-in ${
                    isLight ? "bg-emerald-50 border-emerald-300 text-emerald-900" : "bg-emerald-950/50 border-emerald-700/60 text-emerald-200"
                  }`}>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{frag.cleanNotice}</span>
                  </div>
                )}

                <div className="relative group">
                  <textarea
                    value={frag.text}
                    onChange={(e) => handleFragmentTextChange(index, e.target.value)}
                    onPaste={(e) => {
                      const clipboardData = e.clipboardData;
                      if (!clipboardData) return;
                      const pasted = clipboardData.getData("text");
                      const hasImageTags = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/i.test(pasted);
                      const hasHeaderTags = /\{\{\@\+[^}]*\}\}/i.test(pasted);

                      if (hasImageTags || hasHeaderTags) {
                        e.preventDefault();
                        const cleanedPasted = cleanPastedOrEnteredText(pasted);
                        const target = e.target as HTMLTextAreaElement;
                        const start = target.selectionStart || 0;
                        const end = target.selectionEnd || 0;
                        const currentVal = frag.text;
                        const newVal = currentVal.substring(0, start) + cleanedPasted + currentVal.substring(end);
                        
                        handleFragmentTextChange(index, newVal);

                        setTimeout(() => {
                          if (target) {
                            target.selectionStart = target.selectionEnd = start + cleanedPasted.length;
                          }
                        }, 0);
                      }
                    }}
                    disabled={isBusy}
                    placeholder={`Pega o escribe aquí el texto del Fragmento ${frag.label}...`}
                    className={`w-full h-36 resize-y rounded-xl border p-3.5 transition-all text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 font-sans ${
                      isLight
                        ? "bg-slate-50 text-slate-900 border-slate-200 placeholder:text-slate-400"
                        : "bg-slate-950/60 text-slate-200 border-slate-800/80 placeholder:text-slate-600"
                    }`}
                  />

                  {/* Character and word counter footer */}
                  <div className={`absolute bottom-2.5 right-3 text-[10px] font-mono px-2 py-0.5 rounded border shadow-sm ${
                    isLight ? "bg-white text-slate-600 border-slate-200" : "bg-slate-900/90 text-slate-400 border-slate-800"
                  }`}>
                    {wordCount} palabras | {charCount.toLocaleString()} caracteres
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Button to Add More Fragment Boxes */}
      <div className="flex justify-center">
        <button
          onClick={handleAddFragment}
          disabled={isBusy}
          className={`px-5 py-3 rounded-2xl border-2 border-dashed font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-sm disabled:opacity-40 ${
            isLight
              ? "bg-white border-sky-300 text-sky-700 hover:bg-sky-50 hover:border-sky-400"
              : "bg-slate-900/50 border-sky-600/60 text-sky-300 hover:bg-sky-950/40 hover:border-sky-500"
          }`}
        >
          <Plus className="w-4 h-4 text-sky-500 stroke-[3]" />
          <span>Añadir Cuadro ({getFragmentLabel(fragments.length)})</span>
        </button>
      </div>

      {/* Batch Control Footer Bar */}
      <div className={`p-5 rounded-2xl border sticky bottom-4 z-30 shadow-xl backdrop-blur-md transition-all ${
        isLight ? "bg-white/95 border-slate-300 shadow-slate-300/40" : "bg-slate-950/95 border-slate-800/90 shadow-black/60"
      }`}>
        {/* Progress Display when running */}
        {isBatchRunning && overallProgress && (
          <div className="mb-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-2 text-sky-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Procesando fragmento {fragments[currentRunningIndex ?? 0]?.label} ({overallProgress.current} de {overallProgress.total})</span>
              </span>
              <span className="font-mono text-sky-500">
                {Math.round(((overallProgress.current - 1) / overallProgress.total) * 100)}%
              </span>
            </div>
            <div className={`w-full h-2 rounded-full overflow-hidden border ${
              isLight ? "bg-slate-100 border-slate-200" : "bg-slate-900 border-slate-800"
            }`}>
              <div 
                className="h-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-300"
                style={{ width: `${Math.round((overallProgress.current / overallProgress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-500 text-center lg:text-left">
            <div className={`font-semibold ${isLight ? "text-slate-800" : "text-slate-200"}`}>
              📖 Voz de Títulos/Narrador: <span className="text-sky-500 font-bold">{narratorVoiceName}</span> ({narratorVoiceCountry}) • {rate.toFixed(2)}x
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Diálogos según etiquetas {`({{@dlg1}}, {{@dlg2}}...)`} • Formato de salida: <span className="font-bold text-sky-400 uppercase">Audio MP3</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full lg:w-auto">
            {!isBusy && (
              <button
                onClick={handleClearAllFragments}
                disabled={totalFilledFragments === 0 && fragments.length <= 2 && masterText.trim().length === 0}
                className={`w-full sm:w-auto px-4 py-3 rounded-xl font-bold border transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                  isLight
                    ? "bg-white hover:bg-rose-50 border-rose-200 text-rose-600"
                    : "bg-slate-900 hover:bg-rose-950/50 border-rose-900/60 text-rose-300"
                }`}
                title="Borrar todo el texto y empezar desde cero"
              >
                <Eraser className="w-4 h-4" />
                <span>Empezar de Cero</span>
              </button>
            )}

            {isCopyingStaggered ? (
              <button
                onClick={handleCancelStaggeredCopy}
                className="w-full sm:w-auto px-4 py-3 rounded-xl font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
                <span>Detener Copia ({copyProgress?.current}/{copyProgress?.total})</span>
              </button>
            ) : isKeyStepMode && keyStepQueue[keyStepIndex] ? (
              <button
                onClick={handleCopyNextInKeyMode}
                className="w-full sm:w-auto px-4 py-3 rounded-xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-lg shadow-amber-500/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <Keyboard className="w-4 h-4" />
                <span>Siguiente: {keyStepQueue[keyStepIndex].label} (Espacio)</span>
              </button>
            ) : !isBatchRunning && (
              <button
                onClick={handleStartStaggeredReverseCopy}
                disabled={totalFilledFragments === 0}
                className={`w-full sm:w-auto px-4 py-3 rounded-xl font-bold border transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                  isLight
                    ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800"
                    : "bg-amber-950/40 hover:bg-amber-900/60 border-amber-700/60 text-amber-300"
                }`}
                title={`Copiar al portapapeles de forma escalonada en orden inverso: ${reverseCopySequenceFull || "Z → A"}`}
              >
                <ClipboardCopy className="w-4 h-4 text-amber-500" />
                <span>Copiar ({reverseCopyRangeLabel})</span>
              </button>
            )}

            {/* Execution action button */}
            {isBatchRunning ? (
              <button
                onClick={handleCancelBatch}
                className="w-full sm:w-auto px-6 py-3 rounded-xl font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
                <span>Detener Proceso</span>
              </button>
            ) : (
              <button
                onClick={handleStartBatch}
                disabled={totalFilledFragments === 0 || isCopyingStaggered}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl font-bold text-slate-950 bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 shadow-lg shadow-sky-500/25 active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer"
              >
                <Sparkles className="w-4 h-4 fill-current" />
                <span>🚀 Iniciar y Descargar MP3 ({totalFilledFragments} fragmentos)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

