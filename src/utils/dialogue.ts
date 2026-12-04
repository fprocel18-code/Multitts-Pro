import { Voice, splitIntoChunks } from "../types";

export interface DialogueVoiceMapping {
  tag: string; // e.g. "{{@dlg1}}"
  tagNumber: number; // e.g. 1
  voice: Voice;
  characterName?: string;
}

/**
 * Normalizes all variations of dialogue tags and pause tags into standard canonical format.
 * Examples handled:
 * - {{@dlg 1}}, {{ @dlg1 }}, {{dlg1}}, {{@dlg:1}}, {{@dlg-1}}, {{@dlg_1}}, {{@dlg01}} -> {{@dlg1}}
 * - {{ @~ 1000 }} -> {{@~1000}}
 * - {{@dlgJorge}}, {{@dlg_gerardo}}, {{@Jorge}}, {{@Gerardo}} -> {{@dlg_jorge}}, {{@dlg_gerardo}}
 */
export function normalizeDialogueTags(text: string): string {
  if (!text) return "";

  let result = text
    // Normalize pause tags
    .replace(/\{\{\s*\@?\s*~\s*(\d+)\s*\}\}/gi, (_, ms) => `{{@~${parseInt(ms, 10)}}}`)
    // Normalize narrator and title tags to {{@narrador}}
    .replace(/\{\{\s*\@?\s*(?:narrador|narrator|titulo|título|dlg0)\s*\}\}/gi, "{{@narrador}}")
    // Normalize numeric dialogue tags
    .replace(/\{\{\s*\@?\s*dlg\s*[-_:]?\s*(\d+)\s*:?\s*\}\}/gi, (_, num) => {
      const n = parseInt(num, 10);
      return `{{@dlg${n}}}`;
    })
    // Normalize named dialogue tags like {{@dlgJorge}}, {{@dlg_gerardo}}
    .replace(/\{\{\s*\@?\s*dlg\s*[-_:]?\s*([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s*:?\s*\}\}/gi, (_, name) => {
      return `{{@dlg_${name.toLowerCase()}}}`;
    })
    // Normalize direct name tags like {{@Jorge}}, {{@Gerardo}}
    .replace(/\{\{\s*\@([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s*\}\}/gi, (_, name) => {
      const lower = name.toLowerCase();
      // Do not touch pause tags if any slipped through
      if (lower.startsWith("~")) return `{{@${lower}}}`;
      if (lower === "narrador" || lower === "narrator" || lower === "titulo" || lower === "título") {
        return "{{@narrador}}";
      }
      return `{{@dlg_${lower}}}`;
    });

  return result;
}

/**
 * Extracts MultiTTS header voice mappings such as:
 * {{@+dlg1=org.nobody.multitts:es-MX-JorgeNeural}}
 * {{@+dlg2=es-ES-AlvaroNeural}} or {{@+dlg2=gerardo}}
 */
export function extractMultiTTSHeaderMappings(text: string, voices: Voice[]): Map<string, Voice> {
  const map = new Map<string, Voice>();
  if (!text || !voices || voices.length === 0) return map;

  const headerRegex = /\{\{\s*\@\+\s*dlg\s*(\d+)\s*=\s*([^}]+)\}\}/gi;
  let match;
  while ((match = headerRegex.exec(text)) !== null) {
    const num = parseInt(match[1], 10);
    const val = match[2].trim().toLowerCase();
    const tag = `{{@dlg${num}}}`;

    const found = voices.find(v => 
      v.code.toLowerCase() === val ||
      v.code.toLowerCase().includes(val) ||
      val.includes(v.code.toLowerCase()) ||
      v.name.toLowerCase() === val ||
      v.name.toLowerCase().includes(val) ||
      val.includes(v.name.toLowerCase())
    );

    if (found) {
      map.set(tag, found);
    }
  }

  return map;
}

/**
 * Automatically strips MultiTTS header configuration tags, such as:
 * {{@+dlg1=org.nobody.multitts...}}
 * or any {{@+...}} header mapping tags when pasted or entered into the editor.
 */
export function removeMultiTTSHeaderTags(text: string): string {
  if (!text) return "";
  let cleaned = text.replace(/\{\{\s*\@\+[^}]*\}\}/gi, "");
  cleaned = cleaned.replace(/^[\r\n]+/, "");
  return cleaned;
}

/**
 * Detects and removes image placeholders/tags such as:
 * [IMAGEN: 1792505092968]
 * [imagen: 12345]
 * [IMÁGEN: 1792505092968]
 * [IMAGE: 1792505092968]
 * [IMG: 1792505092968]
 * 【IMAGEN: 1792505092968】
 * ［IMAGEN: 1792505092968］
 * regardless of what number or ID it has.
 * Cleans both standalone lines and inline tags, avoiding awkward extra blank lines.
 */
export function removeImageTags(text: string): string {
  if (!text) return "";

  // Tag pattern: [IMAGEN: ...], [imagen: ...], [IMAGEN 123], [IMAGE: ...], [IMG: ...], [FIGURA: ...], [FOTO: ...]
  // Matches any number, ID, or filename inside the brackets
  const imageTagPattern = /(?:\[|【|［)\s*(?:imagen|imágen|image|img|figura|foto)\b[^\]】］]*(?:\]|】|］)/gi;

  // 1. Remove standalone image tags occupying their own line
  let result = text.replace(
    new RegExp(`(?:^|\\r?\\n)[ \\t]*${imageTagPattern.source}[ \\t]*(?=\\r?\\n|$)`, "gi"),
    ""
  );

  // 2. Remove any remaining inline image tags
  result = result.replace(imageTagPattern, "");

  // 3. Collapse extra horizontal spaces left by removing tags (preserve linebreaks)
  result = result
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n");

  // 4. Clean up multiple empty lines (leave maximum 2 consecutive newlines)
  result = result.replace(/\n{3,}/g, "\n\n");

  return result;
}

/**
 * Automatically cleans pasted or entered text by removing:
 * 1. Image tags like [IMAGEN: 1792505092968] (with any number)
 * 2. MultiTTS header configuration tags ({{@+...}})
 */
export function cleanPastedOrEnteredText(text: string): string {
  if (!text) return "";
  let cleaned = removeMultiTTSHeaderTags(text);
  cleaned = removeImageTags(cleaned);
  return cleaned;
}

/**
 * Builds mapping of dialogue tags ({{@dlg1}}, {{@dlg2}}, etc.) to available voices.
 * Allows custom override mappings from user settings or text headers.
 */
export function buildDialogueVoiceMappings(
  voices: Voice[],
  defaultVoice: Voice | null,
  customTagMap?: Record<string, string>, // tag -> voiceCode
  characterNames?: Record<string, string> // tag -> characterName, e.g. "{{@dlg1}}": "Jorge", "{{@dlg2}}": "Gerardo"
): Map<string, Voice> {
  const map = new Map<string, Voice>();
  
  if (!voices || voices.length === 0) {
    if (defaultVoice) {
      map.set("{{@dlg1}}", defaultVoice);
      map.set("{{@dlg2}}", defaultVoice);
      map.set("{{@dlg3}}", defaultVoice);
    }
    return map;
  }

  // 1. Narrator and Titles Voice (used when there are no dialogue tags)
  // Defaults to the selected defaultVoice, or Jorge/fallback, or custom mapping for "narrator"
  let narratorVoice = defaultVoice || voices[0];
  if (customTagMap) {
    const customNarratorCode = customTagMap["narrator"] || customTagMap["{{@narrador}}"] || customTagMap["titulo"] || customTagMap["{{@titulo}}"];
    if (customNarratorCode) {
      const foundNarrator = voices.find(v => v.code === customNarratorCode);
      if (foundNarrator) narratorVoice = foundNarrator;
    }
  }
  map.set("narrator", narratorVoice);
  map.set("{{@narrador}}", narratorVoice);
  map.set("{{@titulo}}", narratorVoice);

  // 2. Default designated dialogue voices:
  // {{@dlg1}} -> Jorge (México - es-MX-JorgeNeural)
  // {{@dlg2}} -> Alvaro (España - es-ES-AlvaroNeural or male counterpart for Gerardo)
  // {{@dlg3}} -> Dalia (México - es-MX-DaliaNeural)
  // {{@dlg4}} -> Gonzalo (Colombia)
  // {{@dlg5}} -> Camila (Perú)
  // {{@dlg6}} -> Tomas (Argentina)
  const jorge = voices.find(v => v.code === "es-MX-JorgeNeural" || v.name.toLowerCase().includes("jorge")) || voices[0];
  const alvaro = voices.find(v => v.code === "es-ES-AlvaroNeural" || v.name.toLowerCase().includes("alvaro")) || 
                 voices.find(v => v.gender === "male" && v.code !== jorge.code) || 
                 voices[1] || voices[0];
  const dalia = voices.find(v => v.code === "es-MX-DaliaNeural" || v.name.toLowerCase().includes("dalia")) || 
                voices.find(v => v.gender === "female") || 
                voices[2] || voices[0];
  const gonzalo = voices.find(v => v.code === "es-CO-GonzaloNeural" || v.name.toLowerCase().includes("gonzalo")) || voices[3] || voices[0];
  const camila = voices.find(v => v.code === "es-PE-CamilaNeural" || v.name.toLowerCase().includes("camila")) || voices[4] || voices[0];
  const tomas = voices.find(v => v.code === "es-AR-TomasNeural" || v.name.toLowerCase().includes("tomas")) || voices[5] || voices[0];

  map.set("{{@dlg1}}", jorge);
  map.set("{{@dlg2}}", alvaro);
  map.set("{{@dlg3}}", dalia);
  map.set("{{@dlg4}}", gonzalo);
  map.set("{{@dlg5}}", camila);
  map.set("{{@dlg6}}", tomas);

  // Remaining sequential mapping for dlg7..dlg30
  const assignedCodes = new Set([jorge.code, alvaro.code, dalia.code, gonzalo.code, camila.code, tomas.code]);
  const pool = voices.filter(v => !assignedCodes.has(v.code));
  const fallbackPool = pool.length > 0 ? pool : voices;

  for (let i = 7; i <= 30; i++) {
    const poolIdx = (i - 7) % fallbackPool.length;
    map.set(`{{@dlg${i}}}`, fallbackPool[poolIdx]);
  }

  // 2. Apply custom user mappings from state/localStorage if provided
  if (customTagMap) {
    for (const [tag, voiceCode] of Object.entries(customTagMap)) {
      const normalizedTag = normalizeDialogueTags(tag).toLowerCase();
      const targetVoice = voices.find(v => v.code === voiceCode);
      if (targetVoice) {
        map.set(normalizedTag, targetVoice);
      }
    }
  }

  // 3. Named tags support:
  // Map {{@dlg_jorge}} to the voice assigned to {{@dlg1}} (or jorge)
  const dlg1Voice = map.get("{{@dlg1}}") || jorge;
  map.set("{{@dlg_jorge}}", dlg1Voice);

  // Map {{@dlg_gerardo}} to the voice assigned to {{@dlg2}} (or alvaro)
  const dlg2Voice = map.get("{{@dlg2}}") || alvaro;
  map.set("{{@dlg_gerardo}}", dlg2Voice);

  // Also map custom character names if supplied
  if (characterNames) {
    for (const [tag, name] of Object.entries(characterNames)) {
      if (!name) continue;
      const cleanName = name.trim().toLowerCase();
      const normalizedTag = normalizeDialogueTags(tag).toLowerCase();
      const assignedVoice = map.get(normalizedTag);
      if (assignedVoice && cleanName) {
        map.set(`{{@dlg_${cleanName}}}`, assignedVoice);
      }
    }
  }

  return map;
}

/**
 * Builds a reverse mapping of voice codes (e.g. "es-MX-JorgeNeural") to their assigned dialogue tag (e.g. "{{@dlg1}}").
 */
export function buildVoiceToTagMap(voices: Voice[], customTagMap?: Record<string, string>): Map<string, string> {
  const tagMap = buildDialogueVoiceMappings(voices, null, customTagMap);
  const voiceToTag = new Map<string, string>();

  tagMap.forEach((voice, tag) => {
    // Only map numeric dlg tags in reverse for clear UI labels
    if (voice && /^\{\{\@dlg\d+\}\}$/.test(tag) && !voiceToTag.has(voice.code)) {
      voiceToTag.set(voice.code, tag);
    }
  });

  return voiceToTag;
}

/**
 * Utility to strip all dialogue tags, image tags, and pause tags from text for clean text display.
 */
export function cleanDialogueTags(text: string): string {
  return cleanPastedOrEnteredText(text)
    .replace(/\{\{\s*\@?\s*dlg[^\}]*\}\}/gi, "")
    .replace(/\{\{\s*\@[a-zA-Z0-9_-]+\s*\}\}/gi, "")
    .replace(/\{\{\s*\@?\s*~\s*\d+\s*\}\}/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Utility to sanitize text by removing:
 * - Image tags like [IMAGEN: ...]
 * - Anything inside parentheses (...)
 * - Special symbols (@ # $ & * / € £ ¥ ^ < > \ ¶ |)
 * - Emojis
 * while protecting all dialogue tags and pause tags, and preserving linebreaks.
 */
export function sanitizeTextForCleanReading(text: string): string {
  if (!text) return "";

  // 0. Automatically strip MultiTTS header tags ({{@+...}}), image tags [IMAGEN: ...], and normalize tags
  const textWithNormalizedTags = normalizeDialogueTags(cleanPastedOrEnteredText(text));

  // 1. Temporarily protect dialogue tags {{@dlg...}} and pause tags {{@~MS}}
  const protectedTags: string[] = [];

  let protectedText = textWithNormalizedTags
    .replace(/\{\{\@(dlg[a-zA-Z0-9_-]+|~\d+)\}\}/gi, (match) => {
      protectedTags.push(match);
      return `___DLG_TAG_HOLD_${protectedTags.length - 1}___`;
    });

  // 2. Remove all content within parentheses on the same line or segment
  protectedText = protectedText.replace(/\([^)]*\)/g, " ");

  // 3. Remove specified symbols: @ # $ & * / € £ ¥ ^ < > \ ¶ |
  // Since tags were replaced by ___DLG_TAG_HOLD_X___, the @ in tags is completely immune!
  protectedText = protectedText.replace(/[@#$&*\/€£¥^<>\x5C¶|]/g, " ");

  // 4. Remove emojis using Unicode extended pictographic regex
  try {
    protectedText = protectedText.replace(/\p{Extended_Pictographic}/gu, " ");
  } catch (e) {
    // Fallback regex for older runtimes
    protectedText = protectedText.replace(/[\u{1F300}-\u{1F9FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{200D}\u{FE0F}]/gu, " ");
  }

  // 5. Restore protected dialogue tags and pause tags
  protectedText = protectedText.replace(/___DLG_TAG_HOLD_(\d+)___/g, (_, idx) => {
    return protectedTags[parseInt(idx, 10)] || "";
  });

  // 6. Clean up extra spaces on each line while preserving clean newlines
  const lines = protectedText.split(/\r?\n/).map(l => l.replace(/[ \t]+/g, " ").trim()).filter(Boolean);
  return lines.join("\n");
}

export interface DialogueChunk {
  index: number;
  text: string;
  cleanText?: string;
  voice: Voice;
  tag: string | null;
  startSentence: number;
  endSentence: number;
  count: number;
  isUntagged?: boolean;
}

/**
 * Splits raw input text into dialogue-aware sentence chunks.
 * Guarantee:
 * - Robust against spaces inside tags ({{@dlg 1}}, {{ @dlg2 }}, etc.)
 * - Recognizes character turns (e.g. Jorge:, Gerardo:, Narrador:)
 * - Reads titles and untagged text with the designated Narrator/Title voice
 * - Strips any [IMAGEN: ...] tags
 * - Never mixes sentences from different characters/voices or untagged titles into dialogue chunks!
 */
export function parseDialogueChunks(
  text: string,
  voices: Voice[],
  defaultVoice: Voice | null,
  sentencesPerChunk: number = 2,
  omitParenthesesAndSymbols: boolean = true,
  customTagMap?: Record<string, string>,
  characterNames?: Record<string, string>
): DialogueChunk[] {
  if (!text || !text.trim()) return [];

  // Normalize tags across the entire text first and strip image tags
  const normalizedRawText = normalizeDialogueTags(cleanPastedOrEnteredText(text));

  // Extract any embedded MultiTTS header mappings
  const headerMappings = extractMultiTTSHeaderMappings(normalizedRawText, voices);
  
  // Combine customTagMap with text header mappings
  const effectiveCustomMap: Record<string, string> = { ...(customTagMap || {}) };
  headerMappings.forEach((voice, tag) => {
    effectiveCustomMap[tag] = voice.code;
  });

  const textToProcess = omitParenthesesAndSymbols ? sanitizeTextForCleanReading(normalizedRawText) : normalizedRawText;
  if (!textToProcess.trim()) return [];

  const mappings = buildDialogueVoiceMappings(voices, defaultVoice, effectiveCustomMap, characterNames);
  const fallbackVoice = defaultVoice || voices[0] || { 
    code: "es-MX-JorgeNeural", 
    name: "Jorge", 
    country: "México", 
    gender: "male", 
    locale: "es-MX", 
    fullName: "Jorge (México)" 
  };

  // The narrator voice is specifically assigned to read titles, chapter headings, and any text without dialogue tags
  const narratorVoice = mappings.get("narrator") || defaultVoice || fallbackVoice;

  // Build a lookup map of known speaker names to dialogue tags
  const speakerNameToTag: Record<string, string> = {
    "narrador": "{{@narrador}}",
    "narrator": "{{@narrador}}",
    "titulo": "{{@narrador}}",
    "título": "{{@narrador}}",
    "jorge": "{{@dlg1}}",
    "gerardo": "{{@dlg2}}",
    "dalia": "{{@dlg3}}",
    "alvaro": "{{@dlg2}}",
    "álvaro": "{{@dlg2}}",
  };

  if (characterNames) {
    for (const [tag, charName] of Object.entries(characterNames)) {
      if (charName) {
        speakerNameToTag[charName.trim().toLowerCase()] = normalizeDialogueTags(tag).toLowerCase();
      }
    }
  }

  const lines = textToProcess.split(/\r?\n/);
  
  interface RawSentenceWithVoice {
    rawText: string;
    cleanText: string;
    ttsText: string;
    voice: Voice;
    tag: string | null;
    isUntagged?: boolean;
  }

  const parsedSentences: RawSentenceWithVoice[] = [];
  // Initially, before any dialogue tag is encountered, text is treated as untagged (title / narrator)
  let currentTag: string | null = null;
  let currentVoice: Voice = narratorVoice;

  for (const line of lines) {
    let trimmedLine = line.trim();
    if (!trimmedLine) continue;

    // Convert "Speaker N:" labels (created when replacing {{@dlgN}} tags) into {{@dlgN}} tokens for voice switching
    trimmedLine = trimmedLine.replace(/(^|\s)Speaker\s*(\d+)\s*:\s*/gi, (_, prefix, num) => {
      const n = parseInt(num, 10);
      return `${prefix}{{@dlg${n}}} `;
    }).trim();

    // Detect if line begins with a known character name prefix (e.g. "Gerardo:", "Jorge:", "Narrador:")
    // without an explicit dialogue tag immediately preceding it
    const namePrefixMatch = trimmedLine.match(/^([a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s*:\s*/i);
    if (namePrefixMatch && !trimmedLine.startsWith("{{@")) {
      const detectedName = namePrefixMatch[1].toLowerCase();
      const mappedTag = speakerNameToTag[detectedName];
      if (mappedTag && (mappings.has(mappedTag) || mappedTag === "{{@narrador}}")) {
        currentTag = mappedTag;
        currentVoice = mappings.get(mappedTag) || narratorVoice;
        trimmedLine = mappedTag + " " + trimmedLine;
      }
    }

    // Tokenize line by normalized dialogue tags and narrator tags
    const tokens = trimmedLine.split(/(\{\{\@(?:dlg[a-zA-Z0-9_-]+|narrador)\}\})/i);

    for (const token of tokens) {
      if (!token) continue;

      if (/^\{\{\@narrador\}\}$/i.test(token)) {
        currentTag = "{{@narrador}}";
        currentVoice = mappings.get("{{@narrador}}") || narratorVoice;
        continue;
      }

      const tagMatch = token.match(/^\{\{\@dlg[a-zA-Z0-9_-]+\}\}$/i);
      if (tagMatch) {
        const fullTag = tagMatch[0].toLowerCase();
        currentTag = fullTag;
        if (mappings.has(fullTag)) {
          currentVoice = mappings.get(fullTag)!;
        }
        continue;
      }

      // Token is text: split by sentence punctuation (. ! ? … ¿ ¡)
      const sentenceParts = token.split(/(?<=[.!?…¿¡])\s+/);
      for (const part of sentenceParts) {
        const cleanPart = cleanDialogueTags(part);
        // In TTS text, keep pause tags intact for runtime audio pauses
        const ttsPart = part
          .replace(/\{\{\s*\@?\s*(?:dlg[^\}]*|narrador)\}\}/gi, "")
          .replace(/\{\{\s*\@[a-zA-Z0-9_-]+\s*\}\}/gi, "")
          .replace(/\s+/g, " ")
          .trim();

        if (cleanPart || ttsPart) {
          parsedSentences.push({
            rawText: part.trim(),
            cleanText: cleanPart,
            ttsText: ttsPart,
            voice: currentVoice,
            tag: currentTag,
            isUntagged: currentTag === null || currentTag === "{{@narrador}}",
          });
        }
      }
    }
  }

  if (parsedSentences.length === 0) return [];

  // Group sentences into chunks based on sentencesPerChunk,
  // STRICT RULE: ALWAYS break chunk whenever voice or tag changes, OR when transitioning between untagged title and dialogue!
  const chunks: DialogueChunk[] = [];
  let currentGroup: RawSentenceWithVoice[] = [];
  let groupStartNum = 1;

  for (let i = 0; i < parsedSentences.length; i++) {
    const s = parsedSentences[i];

    if (currentGroup.length === 0) {
      currentGroup.push(s);
      groupStartNum = i + 1;
    } else {
      const sameTag = currentGroup[0].tag === s.tag;
      const sameVoice = currentGroup[0].voice.code === s.voice.code;
      const sameUntagged = Boolean(currentGroup[0].isUntagged) === Boolean(s.isUntagged);

      if (sameTag && sameVoice && sameUntagged && currentGroup.length < sentencesPerChunk) {
        currentGroup.push(s);
      } else {
        chunks.push({
          index: chunks.length,
          text: currentGroup.map(item => item.ttsText).join(" "),
          cleanText: currentGroup.map(item => item.cleanText).join(" "),
          voice: currentGroup[0].voice,
          tag: currentGroup[0].tag,
          startSentence: groupStartNum,
          endSentence: groupStartNum + currentGroup.length - 1,
          count: currentGroup.length,
          isUntagged: currentGroup[0].isUntagged,
        });

        currentGroup = [s];
        groupStartNum = i + 1;
      }
    }
  }

  if (currentGroup.length > 0) {
    chunks.push({
      index: chunks.length,
      text: currentGroup.map(item => item.ttsText).join(" "),
      cleanText: currentGroup.map(item => item.cleanText).join(" "),
      voice: currentGroup[0].voice,
      tag: currentGroup[0].tag,
      startSentence: groupStartNum,
      endSentence: groupStartNum + currentGroup.length - 1,
      count: currentGroup.length,
      isUntagged: currentGroup[0].isUntagged,
    });
  }

  return chunks;
}

export interface DialogueSegmentForSynthesis {
  text: string;
  voiceCode: string;
  voiceName: string;
  isUntagged?: boolean;
}

/**
 * Parses raw text into dialogue segments grouped by voice for full synthesis / concatenation.
 * Stitches continuous sentences of the same voice together while ensuring clean tag removal.
 * Crucially preserves titles / untagged text as separate segments with natural pauses.
 */
export function parseDialogueSegmentsForSynthesis(
  text: string,
  voices: Voice[],
  defaultVoice: Voice | null,
  omitParenthesesAndSymbols: boolean = true,
  customTagMap?: Record<string, string>,
  characterNames?: Record<string, string>
): DialogueSegmentForSynthesis[] {
  if (!text || !text.trim()) return [];

  // Split into chunks with high sentence limit (50) to combine consecutive sentences of the same speaker
  const chunks = parseDialogueChunks(text, voices, defaultVoice, 50, omitParenthesesAndSymbols, customTagMap, characterNames);

  const segments: DialogueSegmentForSynthesis[] = [];

  for (const chunk of chunks) {
    if (!chunk.text.trim()) continue;

    // Split large text into safe sub-chunks under 3500 characters
    const safeSubChunks = splitIntoChunks(chunk.text, 3500);

    for (const subText of safeSubChunks) {
      if (!subText.trim()) continue;

      if (segments.length > 0) {
        const last = segments[segments.length - 1];
        // Only merge if neither segment is an untagged title/narrator segment AND voices match
        if (!last.isUntagged && !chunk.isUntagged && last.voiceCode === chunk.voice.code && (last.text.length + subText.length) < 3500) {
          last.text = (last.text + " " + subText).trim();
          continue;
        }
      }

      // If chunk is an untagged title or chapter header and lacks terminal punctuation, append a period for natural breathing pause
      let formattedText = subText.trim();
      if (chunk.isUntagged && !/[.!?…;:\~]$/.test(formattedText)) {
        formattedText = formattedText + ".";
      }

      segments.push({
        text: formattedText,
        voiceCode: chunk.voice.code,
        voiceName: chunk.voice.name,
        isUntagged: chunk.isUntagged,
      });
    }
  }

  return segments;
}
