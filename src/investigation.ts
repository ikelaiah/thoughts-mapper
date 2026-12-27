import { bindPathSearch } from "./path-search";
import type { AppElements, Link, ProjectState, Thought } from "./types";
import { pathNotes, pathMarkdown, renderPathNotes } from "./path-notes";
import { renderMarkdown } from "./markdown";

export type Route = { ids: string[]; links: Link[] };

// Follow hierarchy in either direction, retaining the original link for its label and arrow.
export function traceConnections(start: string, end: string, links: Link[], skipped?: ReadonlySet<string>): Route | null {
  if (start === end) return { ids: [start], links: [] };
  const neighbors = new Map<string, Link[]>();
  for (const link of links) {
    if (skipped?.has(link.id)) continue;
    for (const id of [link.from, link.to]) {
      if (!neighbors.has(id)) neighbors.set(id, []);
      neighbors.get(id).push(link);
    }
  }
  const previous = new Map<string, Link>();
  const queue = [start];
  for (let i = 0; i < queue.length && !previous.has(end); i++) {
    const id = queue[i];
    for (const link of neighbors.get(id) || []) {
      const next = link.from === id ? link.to : link.from;
      if (next === start || previous.has(next)) continue;
      previous.set(next, link);
      queue.push(next);
    }
  }
  if (!previous.has(end)) return null;
  const ids = [end], path: Link[] = [];
  for (let id = end; id !== start;) {
    const link = previous.get(id);
    id = link.from === id ? link.to : link.from;
    ids.push(id);
    path.push(link);
  }
  return { ids: ids.reverse(), links: path.reverse() };
}

export function renderInvestigation(els: AppElements, state: ProjectState, pinned: Thought | null,
  selected: Thought | null, resolve: (title: string) => Thought | null, skipped: ReadonlySet<string>) {
  const { traceBar, traceRoute, traceReference, tracePin, traceCompare } = els;
  traceBar.hidden = !pinned || !selected;
  const same = pinned === selected;
  traceReference.hidden = traceBar.hidden || same;
  if (traceBar.hidden) return null;
  tracePin.hidden = same;
  traceCompare.textContent = same ? "Open note" : "Compare";
  const route = traceConnections(pinned.id, selected.id, state.links, skipped);
  els.tracePaths.hidden = same || (!route && !skipped.size);
  els.tracePaths.textContent = skipped.size ? "Paths · " + skipped.size : "Paths";
  els.tracePaths.title = skipped.size ? skipped.size + " skipped · Edit path" : "Try a different path";
  els.tracePaths.classList.toggle("filtered", !!skipped.size);
  const byId = new Map(state.thoughts.map(t => [t.id, t]));
  const fragment = document.createDocumentFragment();
  const label = (text: string) => {
    const span = document.createElement("span");
    span.textContent = text;
    fragment.append(span);
    return span;
  };
  const ids = route?.ids || [pinned.id, selected.id];
  ids.forEach((id, i) => {
    if (i) {
      const link = route?.links[i - 1];
      if (link) {
        const arrow = link.type === "related" ? "↔" : link.from === id ? "←" : "→";
        const relation = label(link.name ? link.name + " " + arrow : arrow);
        relation.title = link.name || (link.type === "related" ? "Related" : "Parent → child");
      } else label("No map path");
    }
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = id;
    button.textContent = byId.get(id).title || "Untitled";
    button.title = (i === 0 ? "Pinned · " : "") + button.textContent;
    if (i === 0) button.className = "trace-start";
    if (id === selected.id) button.setAttribute("aria-current", "true");
    fragment.append(button);
  });
  if (same) label("Select another thought to trace a path").className = "trace-hint";
  traceRoute.replaceChildren(fragment);
  traceRoute.scrollLeft = traceRoute.scrollWidth;
  if (!same) {
    els.traceName.textContent = pinned.title || "Untitled";
    els.traceText.innerHTML = pinned.note ? renderMarkdown(pinned.note, resolve) : "<p>No notes yet.</p>";
  }
  return route;
}

// Stage route changes locally. Escape and close leave the current trace alone.
export function openPathDialog(dialog: HTMLDialogElement, state: ProjectState, start: string, end: string,
  skipped: ReadonlySet<string>, apply: (next: Set<string>) => void, download: (markdown: string) => void) {
  const draft = new Set(skipped);
  const titles = new Map(state.thoughts.map(t => [t.id, t.title || "Untitled"]));
  const steps = dialog.querySelector<HTMLElement>(".path-steps");
  const omissions = dialog.querySelector<HTMLElement>(".path-omissions");
  const reset = dialog.querySelector<HTMLButtonElement>(".path-reset");
  const show = dialog.querySelector<HTMLButtonElement>(".path-apply");

  const links = dialog.querySelector<HTMLButtonElement>(".path-links");
  const read = dialog.querySelector<HTMLButtonElement>(".path-read");
  const notes = dialog.querySelector<HTMLElement>(".path-notes");
  const hint = dialog.querySelector<HTMLElement>("#pathHint");
  const copy = dialog.querySelector<HTMLButtonElement>(".path-copy");
  const save = dialog.querySelector<HTMLButtonElement>(".path-download");
  let route: Route | null;
  let markdown = "";
  const showSearch = bindPathSearch(dialog, notes);

  function setReading(active: boolean) {
    links.setAttribute("aria-pressed", String(!active));
    read.setAttribute("aria-pressed", String(active));
    dialog.querySelector<HTMLElement>(".path-connections").hidden = active;
    dialog.querySelector<HTMLElement>(".path-actions").hidden = active;
    dialog.querySelector<HTMLElement>(".path-export").hidden = !active;
    notes.hidden = !active;
    hint.textContent = active ? "Read-only notes from this path, in order." :
      "Skip a connection to try another route. Your map links stay intact.";
    if (active && route) {
      const entries = pathNotes(route, state.thoughts);
      renderPathNotes(notes, entries);
      notes.scrollTop = 0;
      markdown = pathMarkdown(entries);
    } else {
      notes.replaceChildren();
      markdown = "";
    }
    showSearch(active);
  }

  links.onclick = () => setReading(false);
  read.onclick = () => setReading(true);
  save.onclick = () => download(markdown);
  copy.onclick = async function copyHandler() {
    const content = markdown;
    let message: string;
    try {
      await navigator.clipboard.writeText(content);
      message = "Markdown copied.";
    } catch {
      message = "Clipboard unavailable. Download the Markdown file instead.";
    }
    if (dialog.open && copy.onclick === copyHandler && content === markdown) hint.textContent = message;
  };

  function row(link: Link, from: string, to: string, restore: boolean) {
    const button = document.createElement("button");
    button.type = "button";
    const label = document.createElement("strong");
    const arrow = link.type === "related" ? " ↔ " : link.from === from ? " → " : " ← ";
    label.textContent = titles.get(from) + arrow + titles.get(to);
    const name = document.createElement("small");
    name.textContent = link.name || (link.type === "related" ? "Related" : "Parent and child");
    const action = document.createElement("span");
    action.textContent = restore ? "Restore" : "Skip";
    button.append(label, name, action);
    button.onclick = () => {
      if (restore) draft.delete(link.id);
      else draft.add(link.id);
      render();
    };
    return button;
  }

  function render() {
    route = traceConnections(start, end, state.links, draft);
    read.disabled = !route;
    read.textContent = route ? "Notes (" + route.ids.length + ")" : "Notes";
    const count = route?.links.length;
    dialog.querySelector('.path-connections [role="status"]').textContent = route
      ? "Shortest path · " + count + (count === 1 ? " link" : " links")
      : "No path left. Restore a connection to try again.";
    steps.replaceChildren();
    route?.links.forEach((link, i) => steps.append(row(link, route.ids[i], route.ids[i + 1], false)));
    dialog.querySelector<HTMLElement>(".path-skipped").hidden = !draft.size;
    omissions.replaceChildren();
    for (const link of state.links) {
      if (draft.has(link.id)) omissions.append(row(link, link.from, link.to, true));
    }
    reset.disabled = !draft.size;
    show.disabled = !route && !!draft.size;
    dialog.querySelector("section").scrollTop = 0;
    if (dialog.open) dialog.querySelector<HTMLButtonElement>("section button")?.focus();
  }

  reset.onclick = () => { draft.clear(); render(); };
  show.onclick = () => { dialog.close(); apply(draft); };
  setReading(false);
  render();
  dialog.showModal();
}
