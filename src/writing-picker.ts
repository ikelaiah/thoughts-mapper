import type { AppElements, Thought } from "./types";
import { passageRange, type NoteMatch, type SearchScope } from "./library";
import { excerpt, highlight, parseQuery } from "./search";

export function bindWritingPicker(els: AppElements, options: {
  current: () => Thought | null;
  writing: () => boolean;
  find: (query: string, scope: SearchScope) => NoteMatch[];
  visit: (match: NoteMatch, write: boolean) => void;
  create: (title: string, linked: boolean) => void;
}) {
  const { writingPicker: dialog, writingQuery: input, writingResults: results,
    createWritingNote: create, linkWritingNote: link, searchScopes: filters,
    searchSummary: summary, searchTips: tips, searchHelp: help } = els;
  let scope: SearchScope = "all";
  let highlighted = -1;
  let matches: NoteMatch[] = [];
  let displayed = 0;
  const more = document.createElement("button");
  more.type = "button";
  more.className = "finder-more";
  more.textContent = "Show more notes";
  more.onclick = () => appendBatch();

  function visit(match: NoteMatch, write: boolean) {
    dialog.close();
    options.visit(match, write);
  }

  function row(match: NoteMatch, index: number) {
    const { thought, project, inbox, terms, kind } = match;
    const hit = passageRange(match);
    const container = document.createElement("div");
    container.className = "finder-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "finder-open";
    button.id = "finder-result-" + index;
    const title = document.createElement("strong");
    highlight(title, thought.title || "Untitled", terms);
    const meta = document.createElement("span");
    meta.className = "finder-meta";
    highlight(meta, [thought.favorite ? "★" : "", project, inbox ? "Inbox" : kind,
      ...thought.tags.map(t => "#" + t)].filter(Boolean).join(" · "), terms);
    button.append(title, meta);
    if (match.passage || (terms.length && thought.note)) {
      const snippet = document.createElement("span");
      snippet.className = "result-excerpt";
      highlight(snippet, excerpt(thought.note, hit), terms);
      button.append(snippet);
    }
    button.onclick = event => visit(match, options.writing() || event.shiftKey);
    container.append(button);
    if (!options.writing()) {
      const write = document.createElement("button");
      write.type = "button";
      write.className = "finder-write";
      write.textContent = hit ? "Read" : "Write";
      write.title = (hit ? "Go to matching text" : "Open in Write") + " (Shift+Enter)";
      write.setAttribute("aria-label", write.textContent + " " + thought.title);
      write.onclick = () => visit(match, true);
      container.append(write);
    }
    return container;
  }

  function appendBatch() {
    more.remove();
    const end = Math.min(matches.length, displayed + 40);
    const fragment = document.createDocumentFragment();
    while (displayed < end) {
      fragment.append(row(matches[displayed], displayed));
      displayed++;
    }
    results.append(fragment);
    if (displayed < matches.length) results.append(more);
  }

  function render() {
    highlighted = -1;
    displayed = 0;
    const query = input.value.trim();
    matches = options.find(query, scope);
    const current = options.current();
    link.hidden = !current;
    link.title = current ? "Link to " + current.title : "";
    create.disabled = link.disabled = !query || query.length > 80;
    for (const button of filters.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.scope === scope));
      button.disabled = !current && button.dataset.scope === "connected";
    }
    const label = matches[0]?.approximate ? "Similar titles" : !query && scope === "all" ? "Quick access" : "Results";
    summary.textContent = label + " · " + matches.length;
    els.searchKeys.textContent = query.length > 80 ? "Titles can contain up to 80 characters." :
      options.writing() ? "↑ ↓  Navigate     Enter  Open" : "Enter  Open     Shift+Enter  Write";
    results.replaceChildren();
    appendBatch();
    if (!matches.length) {
      results.textContent = scope !== "all" ? "No notes in this filter. Try All." :
        query ? "No matching notes. Try fewer words or create a note below." : "Type a title for your first note.";
    }
    results.scrollTop = 0;
  }

  function showTips(visible: boolean) {
    tips.hidden = !visible;
    help.setAttribute("aria-expanded", String(visible));
  }
  help.onclick = () => showTips(tips.hidden);
  filters.onclick = event => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    scope = button.dataset.scope as SearchScope;
    render();
    input.focus();
  };
  function open() {
    scope = "all";
    input.value = "";
    showTips(false);
    render();
    dialog.showModal();
    input.focus();
  }
  function add(linked: boolean) {
    const title = input.value.trim();
    if (!title || title.length > 80) return;
    dialog.close();
    options.create(title, linked);
  }
  input.oninput = render;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches.length) visit(matches[Math.max(0, highlighted)], options.writing() || event.shiftKey);
      else if (options.writing() && scope === "all" && !parseQuery(input.value).filters.length) add(false);
    } else if (displayed && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      if (down && highlighted === displayed - 1 && displayed < matches.length) appendBatch();
      results.children[highlighted]?.classList.remove("highlight");
      highlighted = highlighted < 0 && !down ? displayed - 1 : (highlighted + (down ? 1 : -1)) % displayed;
      const selected = results.children[highlighted];
      selected.classList.add("highlight");
      selected.scrollIntoView({block: "nearest"});
      const match = matches[highlighted];
      summary.textContent = (highlighted + 1) + " of " + matches.length + " · " + match.thought.title + " · " + match.project;
    }
  };
  create.onclick = () => add(false);
  link.onclick = () => add(true);
  els.findWritingNote.onclick = open;
  return open;
}
