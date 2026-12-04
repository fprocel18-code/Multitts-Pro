/**
 * Utilities for formatting and extracting appropriate names for
 * Debates, Podcasts, and General synthesized audio recordings.
 */

export type ContentFormatType = "debate" | "podcast" | "general";

/**
 * Accurately detects whether a given text is a Debate, Podcast, or General reading.
 */
export function detectContentType(text: string): ContentFormatType {
  if (!text || !text.trim()) return "general";

  const lower = text.toLowerCase();

  // 1. Explicit tag checks
  const hasDlg1 = text.includes("{{@dlg1}}");
  const hasDlg2 = text.includes("{{@dlg2}}");
  const hasDlg3 = text.includes("{{@dlg3}}");

  if (hasDlg1 && hasDlg2) return "debate";
  if (hasDlg3 && !hasDlg2) return "podcast";

  // 2. Dialogue / speaker patterns check (e.g. "Persona 1:", "Gerardo:", "Interlocutor 1:")
  const speakerLines = text.match(/^(?:[A-ZÁÉÍÓÚ][a-záéíóú]+|\b(?:Persona|Interlocutor|Participante|Voz|Debatiente|Hno\.|Hermano)\s*\d+)\s*[:\-–—]/gim);
  const distinctSpeakers = speakerLines ? new Set(speakerLines.map(s => s.toLowerCase().trim())).size : 0;
  
  if (distinctSpeakers >= 2) {
    return "debate";
  }

  // 3. Keywords analysis
  const debateKeywords = [
    /\bdebate\b/i,
    /\bdiscusión\b/i,
    /\bcontroversia\b/i,
    /\bpostura\s*(?:a|b|1|2|contraria|opuesta)\b/i,
    /\bcontraargumento\b/i,
    /\bréplica\b/i,
    /\bobjeción\b/i,
    /\bdilema\s*teológico\b/i,
    /\binterlocutor\b/i,
  ];

  const podcastKeywords = [
    /\bpodcast\b/i,
    /\bepisodio\b/i,
    /\bbienvenidos\s*a\s*(?:este|nuestro)\s*podcast\b/i,
    /\benseñanza\b/i,
    /\breflexión\s*bíblica\b/i,
    /\bmeditación\b/i,
    /\bguion\s*de\s*podcast\b/i,
    /\bconducción\b/i,
    /\blocución\b/i,
  ];

  let debateScore = 0;
  for (const rx of debateKeywords) {
    if (rx.test(lower)) debateScore += 1;
  }

  let podcastScore = 0;
  for (const rx of podcastKeywords) {
    if (rx.test(lower)) podcastScore += 1;
  }

  if (debateScore > podcastScore && debateScore > 0) {
    return "debate";
  }
  if (podcastScore > debateScore && podcastScore > 0) {
    return "podcast";
  }

  // If there are multiple speakers or dialog tags, prefer debate
  if (hasDlg1 || distinctSpeakers > 1) {
    return "debate";
  }

  // Default fallback for single narration or commentary
  return "podcast";
}

/**
 * Extracts a topic summary from raw text/dialogue.
 */
export function extractTopicFromContent(text: string): string {
  if (!text || !text.trim()) return "";

  const lines = text.split("\n");
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Check for title/chapter headers like "=== Capítulo 1: El Reino de los Cielos ===" or "Tema: ..."
    const chapterMatch = line.match(/^={0,4}\s*(?:Capítulo|Cap\.|Tema|Título|Debate|Podcast)\s*\d*\s*[:\-–—]?\s*(.*?)\s*={0,4}$/i);
    if (chapterMatch && chapterMatch[1]?.trim()) {
      return cleanTopicString(chapterMatch[1].trim());
    }

    // Strip dialogue tags {{@dlg1}} and pauses {{@~500}}
    line = line.replace(/\{\{@dlg\d+\}\}/gi, "").replace(/\{\{@\~\d+\}\}/gi, "").trim();

    // Strip speaker names at start like "Gerardo:", "Jorge:", "Persona 1:"
    line = line.replace(/^(?:Gerardo|Jorge|Juan|Rosa|Persona\s*\d+|Interlocutor\s*\d+|[A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*[:\-–—]\s*/i, "").trim();

    if (line.length > 5) {
      // Return first 50 chars as topic
      const clean = cleanTopicString(line);
      if (clean.length > 50) {
        return clean.slice(0, 50).trim() + "...";
      }
      return clean;
    }
  }

  return "";
}

/**
 * Removes surrounding quotes, unwanted symbols, and trims whitespace.
 */
function cleanTopicString(str: string): string {
  return str
    .replace(/^["'«»“”`]+|["'«»“”`]+$/g, "")
    .replace(/[^\w\s\u00C0-\u024F\-\,\.\?]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formats a Debate title.
 * Always ensures the name starts with "Debate - <Topic>" or "Debate: <Topic>" as requested:
 * "cuando sea el caso de un debate siempre aparecerá primero la palabra debate y luego de qué se trata el debate"
 */
export function formatDebateTitle(rawTopic: string): string {
  const trimmed = rawTopic.trim();
  if (!trimmed) {
    return "Debate - Tema Principal";
  }

  // Remove leading "debate" variations e.g. "Debate sobre el libre albedrío", "Debate:", "Debate -"
  let cleanTopic = trimmed;
  const debatePrefixRegex = /^debate\s*(?:sobre|acerca\s+de|de|entre|respecto\s+a|en\s+torno\s+a)?\s*[:\-–—]?\s*/i;
  
  if (debatePrefixRegex.test(cleanTopic)) {
    const afterPrefix = cleanTopic.replace(debatePrefixRegex, "").trim();
    if (afterPrefix) {
      cleanTopic = afterPrefix;
    }
  }

  // Remove leading "podcast" if inadvertently present
  cleanTopic = cleanTopic.replace(/^podcast\s*[:\-–—]?\s*/i, "").trim();

  // Capitalize the first letter of the topic
  if (cleanTopic.length > 0) {
    cleanTopic = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
  }

  return `Debate - ${cleanTopic}`;
}

/**
 * Formats a Podcast title.
 * Ensures the name is appropriate, starting with "Podcast - <Topic>".
 */
export function formatPodcastTitle(rawTopic: string): string {
  const trimmed = rawTopic.trim();
  if (!trimmed) {
    return "Podcast - Enseñanza y Reflexión";
  }

  // Remove leading "podcast" variations
  let cleanTopic = trimmed;
  const podcastPrefixRegex = /^podcast\s*(?:jw|enseñanza|sobre|acerca\s+de|de|respecto\s+a)?\s*[:\-–—]?\s*/i;

  if (podcastPrefixRegex.test(cleanTopic)) {
    const afterPrefix = cleanTopic.replace(podcastPrefixRegex, "").trim();
    if (afterPrefix) {
      cleanTopic = afterPrefix;
    }
  }

  // Remove leading "debate" if inadvertently present
  cleanTopic = cleanTopic.replace(/^debate\s*[:\-–—]?\s*/i, "").trim();

  if (cleanTopic.length > 0) {
    cleanTopic = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
  }

  return `Podcast - ${cleanTopic}`;
}

/**
 * Sanitizes a file name for downloading (safe across Windows, macOS, Linux).
 */
export function sanitizeFileName(name: string, fallback = "Audio_TTS"): string {
  if (!name || !name.trim()) return fallback;

  let cleaned = name.trim();

  // Strip trailing .mp3 if present so we can append cleanly
  if (cleaned.toLowerCase().endsWith(".mp3")) {
    cleaned = cleaned.slice(0, -4).trim();
  }

  // Replace invalid filename characters \ / : * ? " < > |
  cleaned = cleaned.replace(/[\\/:*?"<>|]/g, "-");
  
  // Collapse multiple spaces or dashes
  cleaned = cleaned.replace(/\s+/g, " ").replace(/-+/g, "-").trim();

  // Remove leading/trailing dots or dashes
  cleaned = cleaned.replace(/^[.\-_]+|[.\-_]+$/g, "").trim();

  return cleaned || fallback;
}

/**
 * Generates a crisp, 1280x720 (16:9 HD) cover image as a Data URI (JPEG)
 * using HTML5 Canvas for video rendering when no custom image is uploaded.
 */
export function createDefaultCoverImageBase64(titleText: string, subtitleText = "MultiTTS Pro Lector"): string {
  if (typeof document === "undefined") return "";

  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // 1. Dark radial/linear gradient background (slate-950 to indigo-950)
  const grad = ctx.createLinearGradient(0, 0, 1280, 720);
  grad.addColorStop(0, "#020617"); // slate-950
  grad.addColorStop(0.5, "#0f172a"); // slate-900
  grad.addColorStop(1, "#1e1b4b"); // indigo-950
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // 2. Abstract glowing accent circle
  const glow = ctx.createRadialGradient(640, 360, 50, 640, 360, 550);
  glow.addColorStop(0, "rgba(56, 189, 248, 0.2)"); // sky-400
  glow.addColorStop(0.6, "rgba(99, 102, 241, 0.1)"); // indigo-500
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);

  // 3. Top branding pill badge
  ctx.fillStyle = "rgba(56, 189, 248, 0.15)";
  ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
  ctx.lineWidth = 2;
  const badgeWidth = 240;
  const badgeHeight = 46;
  const badgeX = (1280 - badgeWidth) / 2;
  const badgeY = 160;
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 23);
  } else {
    ctx.rect(badgeX, badgeY, badgeWidth, badgeHeight);
  }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#38bdf8"; // sky-400
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("🎙️ MULTITTS PRO", 640, badgeY + badgeHeight / 2);

  // 4. Main Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 46px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const cleanTitle = titleText || "Audio Sintetizado";
  const words = cleanTitle.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? currentLine + " " + word : word;
    if (ctx.measureText(testLine).width > 1050 && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);

  const startY = 360 - ((lines.length - 1) * 32);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 640, startY + idx * 64);
  });

  // 5. Subtitle / Label
  if (subtitleText) {
    ctx.fillStyle = "#94a3b8"; // slate-400
    ctx.font = "500 24px sans-serif";
    ctx.fillText(subtitleText, 640, 580);
  }

  return canvas.toDataURL("image/jpeg", 0.9);
}

