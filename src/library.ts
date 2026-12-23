import { fold, nearWord, parseQuery, sourceRange, type TextRange } from "./search";
import type { Thought, AppData, ProjectState } from "./types";

const cache = new WeakMap<Thought, {title:string; note:string; body:string; mentions:string[]}>();

export function wikiTitles(text: string) {
  const prose = text.replace(/^\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\s*\1\s*$|(?![\s\S]))|`+[^`\n]+`+/gm, "");
  return [...new Set(Array.from(prose.matchAll(/(?<!\\)\[\[([^\[\]\n]{1,80})\]\]/g), m => m[1].trim()).filter(Boolean))];
}

export function indexed(thought: Thought) {
  let entry = cache.get(thought);
  const {title,note} = thought;
  if (!entry || entry.title !== title || entry.note !== note) {
    entry = { title, note, body: note.toLowerCase(), mentions: wikiTitles(note) };
    cache.set(thought,entry);
  }
  return entry;
}

export type Visit = { projectId: string; id: string };
export const sameVisit = (a: Visit, b: Visit) => a?.projectId === b.projectId && a?.id === b.id;
export type Shelf = "all" | "favorites" | "recent";

export type SearchScope = "all" | "current" | "connected" | "inbox" | "favorites" | "recent";
export type NoteMatch = {
  thought: Thought; projectId: string; project: string; kind: string; inbox: boolean;
  score: number; terms: string[]; approximate: boolean; passage?: TextRange;
};

const bodyCache = new WeakMap<Thought, {source: string; folded: string}>();
function bodyFor(thought: Thought) {
  let cached = bodyCache.get(thought);
  if (!cached || cached.source !== thought.note) {
    cached = { source: thought.note, folded: fold(thought.note) };
    bodyCache.set(thought, cached);
  }
  return cached.folded;
}

export function passageRange(match: NoteMatch) {
  if (match.passage) return sourceRange(match.thought.note, match.passage, bodyFor(match.thought));
}

export function findNotes(data: AppData, live: ProjectState, query: string, shelf: Shelf, recent: Visit[],
  tag: string, inboxOnly: boolean, scope?: SearchScope): NoteMatch[] {
  const { terms, filters, phrases } = parseQuery(query);
  const titleTerms = filters.filter(f => f.field === "title").map(f => f.value);
  const highlights = [...terms, ...titleTerms];
  const phrase = highlights.join(" ");
  const fuzzy = terms.length === 1 && !phrases.size && /^\p{L}{4,}$/u.test(terms[0]);
  const ranked = !!scope || !!query;
  const matches: NoteMatch[] = [];
  const alternatives: NoteMatch[] = [];
  const neighbors = new Set<string>();
  if (scope === "connected") {
    for (const link of live.links) {
      if (link.from === live.selectedId) neighbors.add(link.to);
      if (link.to === live.selectedId) neighbors.add(link.from);
    }
  }
  for (const project of data.projects) {
    const current = project.id === data.activeProjectId;
    if (!current && (scope === "current" || scope === "connected" || (!scope && !query && shelf === "all"))) continue;
    const projectName = fold(project.name);
    const state = current ? live : project.state;
    const connected = new Set<string>();
    for (const link of state.links) {
      connected.add(link.from);
      connected.add(link.to);
    }
    const kinds = new Map(state.kinds.map(k => [k.id,k.name]));
    const ranks = new Map<string, number>();
    recent.forEach((v, i) => { if (v.projectId === project.id) ranks.set(v.id, i); });
    for (const thought of state.thoughts) {
      const linked = connected.has(thought.id);
      const inbox = !thought.standalone && !linked;
      if (((inboxOnly || scope === "inbox") && !inbox) || (tag && !thought.tags.includes(tag))) continue;
      if ((shelf === "favorites" || scope === "favorites") && !thought.favorite) continue;
      if (scope === "connected" && !neighbors.has(thought.id)) continue;
      const rank = ranks.get(thought.id);
      if ((shelf === "recent" || scope === "recent") && rank === undefined) continue;
      const kind = kinds.get(thought.kind) || thought.kind;
      let relevance = 0;
      let passage: TextRange | undefined;
      let approximate = false;
      if (query) {
        const title = fold(thought.title);
        const type = fold(kind);
        const tags = thought.tags.map(fold);
        if (!filters.every(({field, value}) => {
          if (field === "title") return title.includes(value);
          if (field === "type") return type === value;
          if (field === "project") return projectName.includes(value);
          if (field === "tag") return tags.includes(value.replace(/^#/, ""));
          if (value === "favorite") return thought.favorite;
          if (value === "empty") return !thought.note.trim();
          if (value === "linked") return linked;
          return inbox;
        })) continue;
        const meta = [type, projectName, inbox ? "inbox" : "", ...tags.map(t => "#" + t)];
        let missing = false;
        for (const term of terms) {
          if (title.includes(term)) continue;
          if (meta.some(value => value.includes(term))) {
            relevance = Math.max(relevance, 4);
            continue;
          }
          const at = bodyFor(thought).indexOf(term);
          if (at < 0) { missing = true; break; }
          relevance = 5;
          if (!passage || at < passage.from) passage = { from: at, to: at + term.length };
        }
        if (missing) {
          if (!fuzzy || matches.length || !title.split(/[^\p{L}]+/u).some(word => nearWord(terms[0], word))) continue;
          approximate = true;
        }
        if (phrase && !relevance) {
          relevance = title === phrase ? 0 : title.startsWith(phrase) ? 1 : title.includes(phrase) ? 2 : 3;
        }
      }
      // Empty quick search puts the previous note first. Library browsing stays alphabetical.
      const active = current && thought.id === live.selectedId;
      const priority = !query && scope === "all" && active ? 100 :
        rank ?? (thought.favorite ? 60 : current ? 70 : 80);
      const score = relevance * 200 + (ranked || shelf === "recent" ? priority : 0);
      (approximate ? alternatives : matches).push({
        thought, projectId: project.id, project: project.name, kind, inbox, score,
        terms: highlights, approximate, passage,
      });
    }
  }
  return (matches.length ? matches : alternatives).sort((a,b) =>
    a.score - b.score || a.thought.title.localeCompare(b.thought.title));
}
