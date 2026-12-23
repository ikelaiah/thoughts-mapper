// Ignore case and Latin accents without stripping vowel marks from other scripts.
export function fold(text: string) {
  return text.toLowerCase().replace(/[a-z]\p{M}+|[\u00c0-\u024f\u1e00-\u1eff]\p{M}*/gu,
    part => part.normalize("NFD").replace(/\p{M}/gu, ""));
}

export function parseQuery(text: string) {
  const terms: string[] = [];
  const filters: { field: string; value: string }[] = [];
  const phrases = new Set<string>();
  for (const match of text.trim().matchAll(/(?:(title|project|type|tag|is):)?(?:"([^"]+)"|(\S+))/gi)) {
    const field = match[1]?.toLowerCase();
    const value = fold(match[2] || match[3]);
    if (field && (field !== "is" || ["favorite", "inbox", "empty", "linked"].includes(value))) {
      filters.push({ field, value });
    } else {
      terms.push(field ? fold(match[0]) : value);
      if (match[2]) phrases.add(value);
    }
  }
  return { terms, filters, phrases };
}

// A single insertion, deletion, substitution or adjacent transposition in a title word.
export function nearWord(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) return nearWord(b, a);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export type TextRange = {from: number; to: number};

// Matching takes place on folded text. Convert only displayed hits back to UTF-16
// offsets in the original text, including emoji and decomposed accents.
export function sourceRange(text: string, hit: TextRange, normalized: string): TextRange {
  if (normalized.length === text.length) return hit;
  let offset = 0, from = 0;
  for (const part of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    if (offset <= hit.from) from = part.index;
    offset += fold(part[0]).length;
    if (offset >= hit.to) return { from, to: part.index + part[0].length };
  }
  return { from, to: text.length };
}

export function highlight(element: HTMLElement, text: string, terms: string[]) {
  element.textContent = "";
  if (!terms.length) {
    element.textContent = text;
    return;
  }
  const normalized = fold(text);
  let cursor = 0, start = 0;
  while (start < normalized.length) {
    let first = -1, length = 0;
    for (const term of terms) {
      if (!term) continue;
      const at = normalized.indexOf(term, start);
      if (at >= 0 && (first < 0 || at < first || (at === first && term.length > length))) {
        first = at;
        length = term.length;
      }
    }
    if (first < 0) break;
    start = first + length;
    const hit = sourceRange(text, {from: first, to: start}, normalized);
    const mark = document.createElement("mark");
    mark.textContent = text.slice(hit.from, hit.to);
    element.append(text.slice(cursor, hit.from), mark);
    cursor = hit.to;
  }
  element.append(text.slice(cursor));
}

export function excerpt(text: string, hit?: TextRange, context = 20) {
  let start = Math.max(0, (hit?.from ?? 0) - context);
  if (start && hit) {
    const space = text.slice(start, hit.from).search(/\s/);
    if (space >= 0) start += space + 1;
  }
  const end = (hit?.to ?? 0) + 100;
  // Keep offsets against the original Markdown. Clean up only what the preview displays.
  const plain = text.slice(start, end)
    .replace(/^\s*(?:#{1,6}\s+|[-+*]\s+(?:\[[ xX]\]\s+)?|>\s+)/gm, "")
    .replace(/\[\[|\]\]|\*\*|~~/g, "")
    .replace(/\s+/g, " ").trim();
  return (start ? "…" : "") + plain + (end < text.length ? "…" : "");
}
