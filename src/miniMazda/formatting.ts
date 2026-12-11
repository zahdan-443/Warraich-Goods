/**
 * Pure formatting and text-wrapping helpers for Warraich Mini Mazda Goods.
 * Ensures mobile numbers, vehicle plates, and multi-line Bilty entries stay
 * uniform across all input forms, saved records, live preview, and PDF output.
 */

/**
 * Formats a Pakistani mobile number with a dash after the first 4 digits (e.g. 0300-1234567).
 * - When `prevValue` is omitted (save/display normalization), converts `92`/`0092`/`3xxxxxxxxx`
 *   to `03xx-xxxxxxx` and strips trailing dashes.
 * - When `prevValue` is supplied (live input), inserts `-` right after the 4th digit while
 *   typing forward without trapping Backspace when deleting across `-`.
 */
export function formatMobileWithDash(raw: string, prevValue?: string): string {
  const input = raw || '';
  const isLive = typeof prevValue === 'string';
  const isDeleting = isLive && input.length < prevValue.length;

  let digits = input.replace(/\D/g, '');
  if (!digits) {
    return isLive ? '' : input.trim();
  }

  // Normalize international Pakistan prefixes when pasted or loaded
  if (digits.startsWith('00923') && digits.length >= 14) {
    digits = `0${digits.slice(4)}`;
  } else if (digits.startsWith('923') && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  } else if (!isLive && digits.startsWith('3') && digits.length === 10) {
    digits = `0${digits}`;
  }

  if (digits.length > 4) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 11)}`;
  }

  if (digits.length === 4) {
    if (isLive && !isDeleting) {
      return `${digits}-`;
    }
    return digits;
  }

  return digits;
}

/**
 * Formats a vehicle (gari) number in uppercase with a dash `-` automatically placed
 * between English alphabet prefixes and following digits (e.g. GAM718 -> GAM-718,
 * LES 8086 -> LES-8086, LE19 6543 -> LE-19-6543).
 */
export function formatGariWithDash(raw: string, prevValue?: string): string {
  const input = raw || '';
  if (!input.trim()) return isLiveEmpty(input, prevValue);
  if (!/[A-Za-z]/.test(input)) {
    return typeof prevValue === 'string' ? input : input.trim();
  }

  const isLive = typeof prevValue === 'string';
  const isDeleting = isLive && input.length < prevValue.length;

  let formatted = input
    .toUpperCase()
    .replace(/[^A-Z0-9\s/-]/g, '')
    .replace(/\//g, '-')
    .replace(/([A-Z])[\s-]+(\d)/g, '$1-$2')
    .replace(/([A-Z])(\d)/g, '$1-$2')
    .replace(/(\d)\s+(\d)/g, '$1-$2')
    .replace(/(\d)([A-Z])/g, '$1-$2')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '');

  if (isLive && !isDeleting && /[A-Z]\s+$/.test(input.toUpperCase())) {
    formatted = `${formatted.trimEnd()}-`.replace(/-{2,}/g, '-');
  }

  if (!isLive) {
    formatted = formatted.trim().replace(/-+$/, '');
  }

  return formatted;
}

function isLiveEmpty(input: string, prevValue?: string): string {
  return typeof prevValue === 'string' ? input : input.trim();
}

/**
 * Wraps multi-line text while strictly preserving explicit `\n` breaks entered with Enter.
 * Splits long lines at word boundaries (and character boundaries for unspaced tokens) to
 * fit within `maxWidth`.
 */
export function wrapMultilineParagraphs(
  measureWidth: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines = 40
): string[] {
  if (!text) return [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    const trimmedRight = para.replace(/\s+$/, '');
    if (!trimmedRight.trim()) {
      lines.push('');
      continue;
    }

    const words = trimmedRight.trim().split(/[ \t]+/).filter(Boolean);
    let currentLine = '';

    for (const word of words) {
      if (lines.length >= maxLines) break;
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureWidth(candidate) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
          if (lines.length >= maxLines) break;
        }
        if (measureWidth(word) <= maxWidth) {
          currentLine = word;
        } else {
          // Break unusually long unspaced tokens cleanly across lines
          let chunk = '';
          for (const ch of word) {
            if (measureWidth(chunk + ch) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) {
                lines.push(chunk);
                if (lines.length >= maxLines) break;
              }
              chunk = ch;
            }
          }
          currentLine = lines.length < maxLines ? chunk : '';
        }
      }
    }

    if (currentLine && lines.length < maxLines) {
      lines.push(currentLine);
    }
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines;
}
