/**
 * English/Latin Text Normalizer, Sentence Chunker & Language Guard for Kokoro-82M
 *
 * Strictly bypasses Persian/Farsi normalizers and enforces language-gated routing:
 * - Supported: English (`en`, `en-US`, `en-GB`, Latin non-RTL text without Farsi/Arabic script)
 * - Explicitly excluded: Farsi (`fa`, `fa-IR`) and any RTL / Arabic-Persian script text,
 *   which must always route to existing Farsi engines (`tiny-ava`, `piper`, `espeak`, `custom`).
 */

import { isRtlText } from '../../utils/textParser';

const KOKORO_SUPPORTED_LANG_PREFIXES = ['en'];

const SMART_PUNCTUATION_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u00AB': '"',
  '\u00BB': '"',
  '\u2013': ' - ',
  '\u2014': ', ',
  '\u2026': '...',
  '\u00A0': ' ',
};

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;
const PERSIAN_ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Returns true if and only if the given language tag and text are supported by Kokoro-82M
 * in our English-only local routing policy.
 *
 * Guarantees Farsi / Arabic / RTL text NEVER routes to Kokoro.
 */
export function isKokoroSupportedLanguage(lang?: string | null, text?: string): boolean {
  if (typeof text === 'string' && text.trim().length === 0) {
    return false;
  }
  if (text && (isRtlText(text) || PERSIAN_ARABIC_SCRIPT_REGEX.test(text))) {
    return false;
  }

  if (lang) {
    const normalized = lang.trim().toLowerCase();
    if (normalized.startsWith('fa') || normalized.startsWith('ar') || normalized.startsWith('he')) {
      return false;
    }
    return KOKORO_SUPPORTED_LANG_PREFIXES.some(
      (prefix) => normalized === prefix || normalized.startsWith(`${prefix}-`) || normalized.startsWith(`${prefix}_`)
    );
  }

  if (!text) return false;
  return /[A-Za-z0-9]/.test(text);
}

/**
 * Normalizes English/Latin text for Kokoro-82M synthesis without running Persian normalizers.
 */
export function normalizeTextForKokoro(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw.replace(ZERO_WIDTH_REGEX, '');
  text = text.replace(/[\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u00AB\u00BB\u2013\u2014\u2026\u00A0]/g, (ch) => {
    return SMART_PUNCTUATION_MAP[ch] ?? ch;
  });

  text = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();

  return text;
}

/**
 * Splits normalized English text into utterance-sized sentences (default max 240 chars)
 * so Kokoro-82M streams audio quickly and stays responsive to `stop()` / `abort()`.
 */
export function splitKokoroSentences(raw: string, maxChars: number = 240): string[] {
  const normalized = normalizeTextForKokoro(raw);
  if (!normalized) return [];

  const roughParts: string[] = [];
  const sentenceRegex = /(?:[^.!?]|[.!?](?!\s|$))+[.!?]*/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceRegex.exec(normalized)) !== null) {
    const part = match[0].trim();
    if (part) roughParts.push(part);
  }

  if (roughParts.length === 0) {
    roughParts.push(normalized);
  }

  const merged: string[] = [];
  const abbrevEnd = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e)\.$/i;
  for (const part of roughParts) {
    if (merged.length > 0 && abbrevEnd.test(merged[merged.length - 1])) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }

  const result: string[] = [];
  for (const sentence of merged) {
    if (sentence.length <= maxChars) {
      result.push(sentence);
      continue;
    }

    const clauses = sentence
      .split(/(?<=[,;:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);

    let buffer = '';
    for (const clause of clauses) {
      if (clause.length > maxChars) {
        if (buffer) {
          result.push(buffer);
          buffer = '';
        }
        const words = clause.split(/\s+/);
        let wordBuf = '';
        for (const w of words) {
          if (!wordBuf) {
            wordBuf = w;
          } else if (wordBuf.length + 1 + w.length <= maxChars) {
            wordBuf += ` ${w}`;
          } else {
            result.push(wordBuf);
            wordBuf = w;
          }
        }
        if (wordBuf) result.push(wordBuf);
      } else if (!buffer) {
        buffer = clause;
      } else if (buffer.length + 1 + clause.length <= maxChars) {
        buffer += ` ${clause}`;
      } else {
        result.push(buffer);
        buffer = clause;
      }
    }
    if (buffer) result.push(buffer);
  }

  return result;
}
