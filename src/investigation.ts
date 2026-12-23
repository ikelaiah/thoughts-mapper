import type { AppElements, Link, ProjectState, Thought } from "./types";
import { renderMarkdown } from "./markdown";

export type Route = { ids: string[]; links: Link[] };

// Follow hierarchy in either direction, retaining the original link for its label and arrow.
export function traceConnections(start: string, end: string, links: Link[]): Route | null {
  if (start === end) return { ids: [start], links: [] };
  const neighbors = new Map<string, Link[]>();
  for (const link of links) {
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
  selected: Thought | null, resolve: (title: string) => Thought | null) {
  const { traceBar, traceRoute, traceReference, tracePin, traceCompare } = els;
  traceBar.hidden = !pinned || !selected;
  const same = pinned === selected;
  traceReference.hidden = traceBar.hidden || same;
  if (traceBar.hidden) return null;
  tracePin.hidden = same;
  traceCompare.textContent = same ? "Open note" : "Compare";
  const route = traceConnections(pinned.id, selected.id, state.links);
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
