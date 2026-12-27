import { fold, sourceRange, type TextRange } from "./search";

// Each block represents visible text, independent of Markdown formatting.
export function pathMatches(text: string, query: string): TextRange[] {
  const needle = fold(query.trim());
  if (!needle) return [];
  const normalized = fold(text);
  const hits: TextRange[] = [];
  let from = normalized.indexOf(needle);
  while (from !== -1) {
    const to = from + needle.length;
    hits.push(sourceRange(text, { from, to }, normalized));
    from = normalized.indexOf(needle, to);
  }
  return hits;
}

// Keep one navigation stop even when a phrase crosses bold, code or link boundaries.
function markBlock(block: Element, matches: HTMLElement[][], query: string) {
  const hits = pathMatches(block.textContent, query);
  if (!hits.length) return;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let offset = 0, i = 0;
  const groups = hits.map((): HTMLElement[] => []);
  for (const node of nodes) {
    const end = offset + node.length;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    while (i < hits.length && hits[i].from < end) {
      const from = Math.max(0, hits[i].from - offset);
      const to = Math.min(node.length, hits[i].to - offset);
      const mark = document.createElement("mark");
      mark.textContent = node.data.slice(from, to);
      fragment.append(node.data.slice(cursor, from), mark);
      groups[i].push(mark);
      cursor = to;
      if (hits[i].to > end) break;
      i++;
    }
    if (cursor) {
      fragment.append(node.data.slice(cursor));
      node.replaceWith(fragment);
    }
    offset = end;
    if (i === hits.length) break;
  }
  for (const group of groups) matches.push(group);
}

export function bindPathSearch(dialog: HTMLDialogElement, notes: HTMLElement) {
  const bar = dialog.querySelector<HTMLElement>(".path-find");
  const input = bar.querySelector("input");
  const status = bar.querySelector("output");
  const [previous, next] = bar.querySelectorAll("button");
  input.value = "";
  let matches: HTMLElement[][] = [];
  let current = 0;
  let origin = 0;
  let searching = false;

  function go(index: number) {
    matches[current]?.forEach(mark => mark.classList.remove("current"));
    current = matches.length ? (index + matches.length) % matches.length : 0;
    previous.disabled = next.disabled = matches.length < 2;
    status.textContent = matches.length ? (current + 1) + " / " + matches.length : searching ? "No hits" : "";
    if (!matches.length) return;
    matches[current].forEach(mark => mark.classList.add("current"));
    const hit = matches[current][0].getBoundingClientRect();
    notes.scrollTop += hit.top - notes.getBoundingClientRect().top - (notes.clientHeight - hit.height) / 2;
  }

  function find() {
    for (const mark of notes.querySelectorAll("mark")) mark.replaceWith(mark.textContent);
    if (matches.length) notes.normalize();
    matches = [];
    if (!searching) origin = notes.scrollTop;
    searching = !!input.value.trim();
    if (searching) {
      for (const block of notes.querySelectorAll("article > h3, article > small, .path-body > :not(ul,ol), .path-body li")) {
        markBlock(block, matches, input.value);
      }
    } else notes.scrollTop = origin;
    go(0);
  }

  input.oninput = find;
  previous.onclick = () => go(current - 1);
  next.onclick = () => go(current + 1);
  dialog.onkeydown = event => {
    if (bar.hidden || event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      input.focus();
      input.select();
    } else if (event.target === input && event.key === "Enter") {
      event.preventDefault();
      go(current + (event.shiftKey ? -1 : 1));
    } else if (event.key === "Escape" && input.value) {
      event.preventDefault();
      input.value = "";
      find();
    }
  };
  return (active: boolean) => {
    bar.hidden = !active;
    matches = [];
    searching = false;
    if (active) find();
  };
}
