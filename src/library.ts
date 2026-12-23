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

export function findNotes(data: AppData, live: ProjectState, query: string, shelf: Shelf, recent: Visit[], tag: string, inboxOnly: boolean) {
  const matches: {thought:Thought; projectId:string; project:string; kind:string; inbox:boolean; score:number}[] = [];
  const terms = query.split(/\s+/);
  for (const project of data.projects) {
    const current = project.id === data.activeProjectId;
    if (!current && !query && shelf === "all") continue;
    const state = current ? live : project.state;
    const connected = new Set(state.links.flatMap(l => [l.from,l.to]));
    const kinds = new Map(state.kinds.map(k => [k.id,k.name]));
    for (const thought of state.thoughts) {
      const inbox = !thought.standalone && !connected.has(thought.id);
      if ((inboxOnly && !inbox) || (tag && !thought.tags.includes(tag))) continue;
      if (shelf === "favorites" && !thought.favorite) continue;
      const rank = shelf === "recent" ? recent.findIndex(v => sameVisit(v,{projectId:project.id,id:thought.id})) : 0;
      if (rank < 0) continue;
      const kind = kinds.get(thought.kind) || thought.kind;
      let score = rank;
      if (query) {
        const title = thought.title.toLowerCase();
        const meta = [kind,project.name,...thought.tags.map(t => "#"+t)].join(" ").toLowerCase();
        if (!terms.every(t => title.includes(t) || meta.includes(t) || indexed(thought).body.includes(t))) continue;
        score += 100 * (title === query ? 0 : title.startsWith(query) ? 1 : title.includes(query) ? 2 : 3);
      }
      matches.push({thought,projectId:project.id,project:project.name,kind,inbox,score});
    }
  }
  return matches.sort((a,b) => a.score-b.score || a.thought.title.localeCompare(b.thought.title));
}
