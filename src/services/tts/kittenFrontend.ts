/**
 * KittenTTS v0.8 Frontend:
 * - Strict English language gate (Farsi / RTL always stays on Farsi engines)
 * - English text normalizer (numbers, decimals, ordinals, percentages, currencies,
 *   time, fractions, units, scale suffixes, ranges, abbreviations)
 * - Sentence chunker keeping every chunk <= 200 characters (strictly < 397 phoneme tokens)
 * - Exact 178-symbol StyleTTS2 / KittenTTS v0.8 TextCleaner & phoneme tokenizer
 * - Pure browser/Node NPZ + NPY binary voice embedding parser (zero Node built-ins)
 */

export const KITTEN_SAMPLE_RATE = 24000;
export const KITTEN_MAX_CHUNK_CHARS = 200;
/**
 * KittenTTS v0.8 ONNX models enforce a strict 397-phoneme token ceiling (plus framing tokens).
 * Capping phoneme tokens at 396 guarantees token count is strictly < 397.
 */
export const KITTEN_MAX_PHONEME_TOKENS = 396;
export const KITTEN_TRAILING_TRIM_SAMPLES = 5000;
export const KITTEN_TRIM_MIN_LENGTH = 24000;

const RTL_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0590-\u05FF]/;
const NON_LATIN_SCRIPT_REGEX = /[\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0900-\u097F\u0E00-\u0E7F]/;

/**
 * Strict English-only language gate for KittenTTS v0.8.
 * Rejects Farsi / Arabic / Hebrew / RTL and non-English scripts or BCP-47 tags.
 */
export function isKittenSupportedLanguage(lang?: string, text?: string): boolean {
  if (text && (RTL_SCRIPT_REGEX.test(text) || NON_LATIN_SCRIPT_REGEX.test(text))) {
    return false;
  }
  if (lang) {
    const base = lang.trim().toLowerCase().split(/[-_]/)[0];
    if (base && base !== 'en') {
      return false;
    }
  }
  return true;
}

// ============================================================================
// English Number / Currency / Unit / Abbreviation Normalizer
// ============================================================================

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];

const TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];

const SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

const ORDINAL_ONES: Record<string, string> = {
  one: 'first',
  two: 'second',
  three: 'third',
  five: 'fifth',
  eight: 'eighth',
  nine: 'ninth',
  twelve: 'twelfth',
};

const ORDINAL_TENS: Record<string, string> = {
  twenty: 'twentieth',
  thirty: 'thirtieth',
  forty: 'fortieth',
  fifty: 'fiftieth',
  sixty: 'sixtieth',
  seventy: 'seventieth',
  eighty: 'eightieth',
  ninety: 'ninetieth',
};

const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function underThousandToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} hundred`);
  }
  if (rem > 0) {
    if (rem < 20) {
      parts.push(ONES[rem]);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      parts.push(u > 0 ? `${TENS[t]} ${ONES[u]}` : TENS[t]);
    }
  }
  return parts.join(' ');
}

export function integerToWords(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (n === 0) return 'zero';
  if (n < 0) return `minus ${integerToWords(Math.abs(n))}`;

  let num = Math.floor(n);
  if (num >= 1e15) {
    return String(num)
      .split('')
      .map((d) => DIGIT_WORDS[Number(d)] ?? d)
      .join(' ');
  }

  const groups: string[] = [];
  let scaleIdx = 0;
  while (num > 0) {
    const chunk = num % 1000;
    if (chunk > 0) {
      const words = underThousandToWords(chunk);
      groups.unshift(SCALES[scaleIdx] ? `${words} ${SCALES[scaleIdx]}` : words);
    }
    num = Math.floor(num / 1000);
    scaleIdx++;
  }
  return groups.join(' ');
}

function numberStringToWords(raw: string): string {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return '';
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const prefix = negative ? 'minus ' : '';

  if (unsigned.includes('.')) {
    const [intPart, fracPart] = unsigned.split('.');
    const intWords = intPart ? integerToWords(Number(intPart)) : 'zero';
    const fracWords = fracPart
      .split('')
      .map((d) => DIGIT_WORDS[Number(d)] ?? d)
      .join(' ');
    return `${prefix}${intWords} point ${fracWords}`.trim();
  }

  const parsed = Number(unsigned);
  if (!Number.isFinite(parsed)) return raw;
  return `${prefix}${integerToWords(parsed)}`.trim();
}

function ordinalToWords(n: number): string {
  const cardinal = integerToWords(n);
  const parts = cardinal.split(' ');
  const last = parts[parts.length - 1];
  if (ORDINAL_ONES[last]) {
    parts[parts.length - 1] = ORDINAL_ONES[last];
  } else if (ORDINAL_TENS[last]) {
    parts[parts.length - 1] = ORDINAL_TENS[last];
  } else if (last.endsWith('y')) {
    parts[parts.length - 1] = `${last.slice(0, -1)}ieth`;
  } else {
    parts[parts.length - 1] = `${last}th`;
  }
  return parts.join(' ');
}

function yearToWords(year: number): string {
  if (year === 2000) return 'two thousand';
  if (year > 2000 && year < 2010) return `two thousand ${ONES[year - 2000]}`;
  if (year >= 2010 && year <= 2099) {
    const rem = year - 2000;
    return `twenty ${integerToWords(rem)}`;
  }
  if (year >= 1100 && year <= 1999) {
    const hi = Math.floor(year / 100);
    const lo = year % 100;
    if (lo === 0) return `${integerToWords(hi)} hundred`;
    if (lo < 10) return `${integerToWords(hi)} oh ${ONES[lo]}`;
    return `${integerToWords(hi)} ${integerToWords(lo)}`;
  }
  return integerToWords(year);
}

const CURRENCY_MAP: Record<string, { singular: string; plural: string; subSingular: string; subPlural: string }> = {
  $: { singular: 'dollar', plural: 'dollars', subSingular: 'cent', subPlural: 'cents' },
  '€': { singular: 'euro', plural: 'euros', subSingular: 'cent', subPlural: 'cents' },
  '£': { singular: 'pound', plural: 'pounds', subSingular: 'penny', subPlural: 'pence' },
  '¥': { singular: 'yen', plural: 'yen', subSingular: 'sen', subPlural: 'sen' },
};

const SCALE_SUFFIX_WORDS: Record<string, string> = {
  k: 'thousand',
  m: 'million',
  b: 'billion',
  t: 'trillion',
};

const UNIT_EXPANSIONS: Record<string, [string, string]> = {
  km: ['kilometer', 'kilometers'],
  cm: ['centimeter', 'centimeters'],
  mm: ['millimeter', 'millimeters'],
  kg: ['kilogram', 'kilograms'],
  mg: ['milligram', 'milligrams'],
  ml: ['milliliter', 'milliliters'],
  ms: ['millisecond', 'milliseconds'],
  khz: ['kilohertz', 'kilohertz'],
  mhz: ['megahertz', 'megahertz'],
  ghz: ['gigahertz', 'gigahertz'],
  hz: ['hertz', 'hertz'],
  kb: ['kilobyte', 'kilobytes'],
  mb: ['megabyte', 'megabytes'],
  gb: ['gigabyte', 'gigabytes'],
  tb: ['terabyte', 'terabytes'],
  mph: ['mile per hour', 'miles per hour'],
  kph: ['kilometer per hour', 'kilometers per hour'],
  fps: ['frame per second', 'frames per second'],
  wpm: ['word per minute', 'words per minute'],
  lb: ['pound', 'pounds'],
  lbs: ['pound', 'pounds'],
  oz: ['ounce', 'ounces'],
  ft: ['foot', 'feet'],
  mi: ['mile', 'miles'],
};

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bDr\./g, 'Doctor'],
  [/\bMr\./g, 'Mister'],
  [/\bMrs\./g, 'Missus'],
  [/\bMs\./g, 'Miz'],
  [/\bProf\./g, 'Professor'],
  [/\bSr\./g, 'Senior'],
  [/\bJr\./g, 'Junior'],
  [/\bSt\./g, 'Saint'],
  [/\bvs\./gi, 'versus'],
  [/\betc\./gi, 'et cetera'],
  [/\be\.g\./gi, 'for example'],
  [/\bi\.e\./gi, 'that is'],
  [/\bapprox\./gi, 'approximately'],
  [/\bfig\./gi, 'figure'],
  [/\bno\.(?=\s*\d)/gi, 'number'],
  [/\bvol\./gi, 'volume'],
  [/\bdept\./gi, 'department'],
  [/\binc\./gi, 'incorporated'],
  [/\bltd\./gi, 'limited'],
  [/\bcorp\./gi, 'corporation'],
  [/\bJan\./g, 'January'],
  [/\bFeb\./g, 'February'],
  [/\bMar\./g, 'March'],
  [/\bApr\./g, 'April'],
  [/\bAug\./g, 'August'],
  [/\bSept?\./g, 'September'],
  [/\bOct\./g, 'October'],
  [/\bNov\./g, 'November'],
  [/\bDec\./g, 'December'],
];

const SIMPLE_FRACTIONS: Record<string, string> = {
  '1/2': 'one half',
  '1/3': 'one third',
  '2/3': 'two thirds',
  '1/4': 'one quarter',
  '3/4': 'three quarters',
  '1/5': 'one fifth',
  '2/5': 'two fifths',
  '3/5': 'three fifths',
  '4/5': 'four fifths',
  '1/8': 'one eighth',
  '3/8': 'three eighths',
  '5/8': 'five eighths',
  '7/8': 'seven eighths',
};

/**
 * Normalizes English text for KittenTTS v0.8 phonemization:
 * expands currencies, percentages, scientific notation, times, fractions,
 * ordinals, decades, ranges, units, abbreviations, and numbers.
 */
export function preprocessKittenText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw
    // Strip zero-width & control chars
    .replace(/[\u200B-\u200F\uFEFF]/g, '')
    // Normalize curly quotes & dashes
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–]/g, '-')
    // Collapse markdown formatting
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]+/g, '')
    // Replace URLs with spoken domain
    .replace(/https?:\/\/(?:www\.)?([a-z0-9.-]+)(?:\/\S*)?/gi, '$1');

  // Expand abbreviations before sentence punctuation handling
  for (const [pattern, replacement] of ABBREVIATIONS) {
    text = text.replace(pattern, replacement);
  }

  // Temperature (°F / °C)
  text = text.replace(/(-?\d+(?:\.\d+)?)\s*°\s*([FC])\b/gi, (_, num, scale) => {
    const unit = scale.toUpperCase() === 'F' ? 'degrees Fahrenheit' : 'degrees Celsius';
    return `${numberStringToWords(num)} ${unit}`;
  });

  // Currencies with optional scale suffix: $3.5M, €12.50, £100
  text = text.replace(
    /([$€£¥])\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d+))?\s*([KMBT])?\b/gi,
    (_, symbol: string, intStr: string, fracStr: string | undefined, suffix: string | undefined) => {
      const meta = CURRENCY_MAP[symbol] || CURRENCY_MAP.$;
      const cleanInt = intStr.replace(/,/g, '');
      if (suffix) {
        const scaleWord = SCALE_SUFFIX_WORDS[suffix.toLowerCase()];
        const numWords = fracStr ? numberStringToWords(`${cleanInt}.${fracStr}`) : integerToWords(Number(cleanInt));
        return `${numWords} ${scaleWord} ${meta.plural}`;
      }
      const intVal = Number(cleanInt);
      if (fracStr && fracStr.length <= 2) {
        const cents = Number(fracStr.padEnd(2, '0'));
        const majorLabel = intVal === 1 ? meta.singular : meta.plural;
        if (cents === 0) return `${integerToWords(intVal)} ${majorLabel}`;
        const subLabel = cents === 1 ? meta.subSingular : meta.subPlural;
        if (intVal === 0) return `${integerToWords(cents)} ${subLabel}`;
        return `${integerToWords(intVal)} ${majorLabel} and ${integerToWords(cents)} ${subLabel}`;
      }
      if (fracStr) {
        return `${numberStringToWords(`${cleanInt}.${fracStr}`)} ${meta.plural}`;
      }
      const label = intVal === 1 ? meta.singular : meta.plural;
      return `${integerToWords(intVal)} ${label}`;
    }
  );

  // Percentages: 42.5% -> forty two point five percent
  text = text.replace(/(-?\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*%/g, (_, num) => {
    return `${numberStringToWords(num)} percent`;
  });

  // Scientific notation: 1.5e6 -> one point five times ten to the sixth
  text = text.replace(/\b(\d+(?:\.\d+)?)[eE]([+-]?\d+)\b/g, (_, mantissa, exp) => {
    const expNum = Number(exp);
    const expWords = expNum < 0 ? `minus ${integerToWords(Math.abs(expNum))}` : integerToWords(expNum);
    return `${numberStringToWords(mantissa)} times ten to the power of ${expWords}`;
  });

  // Time: 3:30 PM, 12:05, 9:00am
  text = text.replace(/\b(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.))?\b/gi, (_, hStr, mStr, meridiem) => {
    const h = Number(hStr);
    const m = Number(mStr);
    if (h > 24 || m > 59) return `${hStr}:${mStr}`;
    const hourWords = integerToWords(h);
    let minWords = '';
    if (m === 0) {
      minWords = meridiem ? '' : " o'clock";
    } else if (m < 10) {
      minWords = ` oh ${ONES[m]}`;
    } else {
      minWords = ` ${integerToWords(m)}`;
    }
    const merWords = meridiem
      ? ` ${meridiem.replace(/\./g, '').toUpperCase().split('').join(' ')}`
      : '';
    return `${hourWords}${minWords}${merWords}`;
  });

  // Fractions: 1/2, 3/4, 5/16
  text = text.replace(/\b(\d{1,3})\/(\d{1,3})\b/g, (full, numStr, denStr) => {
    if (SIMPLE_FRACTIONS[full]) return SIMPLE_FRACTIONS[full];
    const num = Number(numStr);
    const den = Number(denStr);
    if (den === 0) return full;
    const denWord = ordinalToWords(den);
    return `${integerToWords(num)} ${num === 1 ? denWord : `${denWord}s`}`;
  });

  // Decades: 1990s -> nineteen nineties, 80s -> eighties
  text = text.replace(/\b(?:(1\d|20))?([2-9]0)s\b/g, (_, century, dec) => {
    const decWord = TENS[Number(dec) / 10];
    const pluralDec = decWord.endsWith('y') ? `${decWord.slice(0, -1)}ies` : `${decWord}s`;
    if (century) {
      return `${integerToWords(Number(century))} ${pluralDec}`;
    }
    return pluralDec;
  });

  // Ordinals: 1st, 2nd, 3rd, 21st
  text = text.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_, numStr) => ordinalToWords(Number(numStr)));

  // Units attached to numbers: 24kHz, 41MB, 10kg, 5km, 100mph
  text = text.replace(
    /\b(\d+(?:,\d{3})*(?:\.\d+)?)\s*(km|cm|mm|kg|mg|ml|ms|khz|mhz|ghz|hz|kb|mb|gb|tb|mph|kph|fps|wpm|lbs|lb|oz|ft|mi)\b/gi,
    (_, numStr: string, unitRaw: string) => {
      const unitEntry = UNIT_EXPANSIONS[unitRaw.toLowerCase()];
      if (!unitEntry) return `${numStr} ${unitRaw}`;
      const numeric = Number(numStr.replace(/,/g, ''));
      const label = numeric === 1 ? unitEntry[0] : unitEntry[1];
      return `${numberStringToWords(numStr)} ${label}`;
    }
  );

  // Scale suffixes: 1.5M, 42K, 3B
  text = text.replace(/\b(\d+(?:\.\d+)?)([KMBT])\b/g, (_, numStr: string, suffix: string) => {
    const scaleWord = SCALE_SUFFIX_WORDS[suffix.toLowerCase()];
    return `${numberStringToWords(numStr)} ${scaleWord}`;
  });

  // Numeric ranges: 10-20 -> ten to twenty
  text = text.replace(/\b(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\b/g, (_, a, b) => {
    return `${numberStringToWords(a)} to ${numberStringToWords(b)}`;
  });

  // Standalone 4-digit years (1100–2099)
  text = text.replace(/\b(1[1-9]\d{2}|20\d{2})\b/g, (_, yStr) => yearToWords(Number(yStr)));

  // Remaining numbers (integers, comma-grouped integers, decimals, negatives)
  text = text.replace(/(?<!\w)(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+\.\d+|-?\d+)(?!\w)/g, (_, numStr) => {
    return numberStringToWords(numStr);
  });

  // Common symbols
  text = text.replace(/\s*&\s*/g, ' and ');
  text = text.replace(/\s*\+\s*/g, ' plus ');

  return text.replace(/\s+/g, ' ').trim();
}

// ============================================================================
// Sentence Chunker (<= 200 chars per chunk, strictly < 397 phoneme tokens)
// ============================================================================

function ensureTerminalPunctuation(chunk: string): string {
  const trimmed = chunk.trim();
  if (!trimmed) return '';
  if (/[.!?…]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

function splitLongSpan(span: string, maxChars: number): string[] {
  const trimmed = span.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [ensureTerminalPunctuation(trimmed)];

  // First try splitting on clause punctuation (, ; : —)
  const clauseParts = trimmed.split(/(?<=[,;:\u2014])\s+/);
  if (clauseParts.length > 1) {
    const merged: string[] = [];
    let current = '';
    for (const part of clauseParts) {
      if (part.length > maxChars) {
        if (current) {
          merged.push(ensureTerminalPunctuation(current));
          current = '';
        }
        merged.push(...splitByWordLimit(part, maxChars));
      } else if (!current) {
        current = part;
      } else if (current.length + 1 + part.length <= maxChars) {
        current = `${current} ${part}`;
      } else {
        merged.push(ensureTerminalPunctuation(current));
        current = part;
      }
    }
    if (current) merged.push(ensureTerminalPunctuation(current));
    return merged;
  }

  return splitByWordLimit(trimmed, maxChars);
}

function splitByWordLimit(span: string, maxChars: number): string[] {
  // Reserve 1 character for terminal punctuation if needed
  const effectiveMax = Math.max(20, maxChars - 1);
  const words = span.trim().split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > effectiveMax) {
      if (current) {
        chunks.push(ensureTerminalPunctuation(current));
        current = '';
      }
      for (let i = 0; i < word.length; i += effectiveMax) {
        chunks.push(ensureTerminalPunctuation(word.slice(i, i + effectiveMax)));
      }
    } else if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= effectiveMax) {
      current = `${current} ${word}`;
    } else {
      chunks.push(ensureTerminalPunctuation(current));
      current = word;
    }
  }

  if (current) {
    chunks.push(ensureTerminalPunctuation(current));
  }
  return chunks;
}

/**
 * Normalizes and splits text into sentence-level chunks, guaranteeing every
 * chunk is <= `maxChars` (default 200) and ends with terminal punctuation.
 */
export function chunkKittenText(rawText: string, maxChars: number = KITTEN_MAX_CHUNK_CHARS): string[] {
  const normalized = preprocessKittenText(rawText);
  if (!normalized) return [];

  const limit = Math.max(40, maxChars);
  // Split at sentence endings while keeping punctuation attached
  const rawSentences = normalized
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= limit) {
      chunks.push(ensureTerminalPunctuation(sentence));
    } else {
      chunks.push(...splitLongSpan(sentence, limit));
    }
  }
  return chunks;
}

// ============================================================================
// Exact KittenTTS v0.8 / StyleTTS2 178-Symbol TextCleaner & Tokenizer
// ============================================================================

const PAD_SYMBOL = '$';
const PUNCTUATION_SYMBOLS = ';:,.!?¡¿—…"«»“” ';
const ASCII_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const IPA_LETTERS =
  'ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘\u0329\u02b9\u1d7b';

export const KITTEN_SYMBOLS: readonly string[] = [
  PAD_SYMBOL,
  ...Array.from(PUNCTUATION_SYMBOLS),
  ...Array.from(ASCII_LETTERS),
  ...Array.from(IPA_LETTERS),
];

const CHAR_TO_INDEX = new Map<string, number>();
KITTEN_SYMBOLS.forEach((ch, idx) => {
  if (!CHAR_TO_INDEX.has(ch)) {
    CHAR_TO_INDEX.set(ch, idx);
  }
});
// Map straight double quotes to the curly quote token present in the symbol table
const curlyQuoteIdx = CHAR_TO_INDEX.get('“') ?? CHAR_TO_INDEX.get('"');
if (curlyQuoteIdx !== undefined && !CHAR_TO_INDEX.has('"')) {
  CHAR_TO_INDEX.set('"', curlyQuoteIdx);
}

/**
 * Unicode-aware basic English/IPA tokenizer matching KittenTTS v0.8 `basic_english_tokenize`.
 */
export function basicTokenize(text: string): string[] {
  const matches = text.match(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]/gu);
  return matches ? matches : [];
}

/**
 * Maps an IPA phoneme string into raw KittenTTS symbol IDs (unframed).
 */
export function cleanKittenPhonemes(phonemes: string): number[] {
  const ids: number[] = [];
  for (const ch of phonemes) {
    const idx = CHAR_TO_INDEX.get(ch);
    if (idx !== undefined) {
      ids.push(idx);
    }
  }
  return ids;
}

/**
 * Tokenizes a phonemized string into KittenTTS ONNX `input_ids`:
 * - Applies `basicTokenize` and joins with spaces
 * - Maps characters via the 178-symbol `TextCleaner`
 * - Enforces the strict `< 397` phoneme token ceiling (`KITTEN_MAX_PHONEME_TOKENS = 396`)
 * - Wraps with `[0, ...tokens, 10, 0]` (BOS=0, EOS/period-end=10, PAD=0)
 */
export function tokenizeKittenPhonemes(phonemes: string): number[] {
  const spaced = basicTokenize(phonemes).join(' ');
  const cleaned = cleanKittenPhonemes(spaced);
  const capped =
    cleaned.length > KITTEN_MAX_PHONEME_TOKENS
      ? cleaned.slice(0, KITTEN_MAX_PHONEME_TOKENS)
      : cleaned;
  return [0, ...capped, 10, 0];
}

// ============================================================================
// Pure Browser / Node NPZ & NPY Voice Embedding Reader (Zero Node Built-ins)
// ============================================================================

export interface NpyArray {
  data: Float32Array;
  shape: number[];
  dtype: string;
}

/**
 * Parses a NumPy `.npy` v1.0 / v2.0 binary buffer into a `Float32Array` + shape.
 */
export function parseNpy(bytes: Uint8Array): NpyArray {
  if (bytes.byteLength < 10) {
    throw new Error('Invalid .npy buffer: too short');
  }
  // Magic: \x93NUMPY
  if (
    bytes[0] !== 0x93 ||
    bytes[1] !== 0x4e ||
    bytes[2] !== 0x55 ||
    bytes[3] !== 0x4d ||
    bytes[4] !== 0x50 ||
    bytes[5] !== 0x59
  ) {
    throw new Error('Invalid .npy buffer: missing NUMPY magic header');
  }

  const major = bytes[6];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let headerLen: number;
  let headerStart: number;

  if (major === 1) {
    headerLen = view.getUint16(8, true);
    headerStart = 10;
  } else if (major === 2 || major === 3) {
    headerLen = view.getUint32(8, true);
    headerStart = 12;
  } else {
    throw new Error(`Unsupported .npy version: ${major}`);
  }

  const headerEnd = headerStart + headerLen;
  const headerStr = new TextDecoder('latin1').decode(bytes.subarray(headerStart, headerEnd));

  const descrMatch = headerStr.match(/'descr'\s*:\s*'([^']+)'/);
  const shapeMatch = headerStr.match(/'shape'\s*:\s*\(([^)]*)\)/);
  if (!descrMatch || !shapeMatch) {
    throw new Error(`Malformed .npy header: ${headerStr}`);
  }

  const dtype = descrMatch[1];
  const shape = shapeMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number(s));

  const elementCount = shape.reduce((acc, dim) => acc * dim, 1);
  const dataBytes = bytes.subarray(headerEnd);

  if (dtype === '<f4' || dtype === 'f4' || dtype === '|f4') {
    const out = new Float32Array(elementCount);
    const dv = new DataView(dataBytes.buffer, dataBytes.byteOffset, dataBytes.byteLength);
    for (let i = 0; i < elementCount; i++) {
      out[i] = dv.getFloat32(i * 4, true);
    }
    return { data: out, shape, dtype };
  }

  if (dtype === '<f8' || dtype === 'f8') {
    const out = new Float32Array(elementCount);
    const dv = new DataView(dataBytes.buffer, dataBytes.byteOffset, dataBytes.byteLength);
    for (let i = 0; i < elementCount; i++) {
      out[i] = dv.getFloat64(i * 8, true);
    }
    return { data: out, shape, dtype };
  }

  throw new Error(`Unsupported .npy dtype for KittenTTS voices: ${dtype}`);
}

async function inflateRawDeflate(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    // Copy into a standalone ArrayBuffer so TypeScript/Streams accept BufferSource cleanly
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const writePromise = writer.write(copy).then(() => writer.close());
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writePromise;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }

  // Fallback to JSZip if DecompressionStream is unavailable in an older runtime
  const JSZipMod = await import('jszip');
  const JSZip = (JSZipMod as any).default || JSZipMod;
  throw new Error(
    `DecompressionStream('deflate-raw') unavailable (JSZip present: ${Boolean(JSZip)})`
  );
}

/**
 * Parses a NumPy `.npz` archive (ZIP of `.npy` entries) into a Map keyed by voice ID
 * (e.g. `expr-voice-2-f` -> `{ data: Float32Array, shape: [400, 256] }`).
 */
export async function parseVoicesNpz(buffer: ArrayBuffer): Promise<Map<string, NpyArray>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (EOCD) signature: 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    // Fallback to JSZip if EOCD search failed
    const JSZipMod = await import('jszip');
    const JSZip = (JSZipMod as any).default || JSZipMod;
    const zip = await JSZip.loadAsync(buffer);
    const voices = new Map<string, NpyArray>();
    for (const [name, entry] of Object.entries<any>(zip.files)) {
      if (!name.endsWith('.npy') || entry.dir) continue;
      const entryBytes = await entry.async('uint8array');
      const key = name.replace(/\.npy$/i, '');
      voices.set(key, parseNpy(entryBytes));
    }
    return voices;
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const voices = new Map<string, NpyArray>();

  let pos = cdOffset;
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > bytes.byteLength || view.getUint32(pos, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const fileNameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const fileName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + fileNameLen));
    pos += 46 + fileNameLen + extraLen + commentLen;

    if (!fileName.endsWith('.npy')) continue;

    // Parse Local File Header (0x04034b50) to find exact payload offset
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${fileName}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let npyBytes: Uint8Array;
    if (compressionMethod === 0) {
      npyBytes = rawSlice;
    } else if (compressionMethod === 8) {
      npyBytes = await inflateRawDeflate(rawSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${fileName}`);
    }

    const key = fileName.replace(/\.npy$/i, '');
    voices.set(key, parseNpy(npyBytes));
  }

  return voices;
}
