import { connectionDistances } from "./graph-queries";
import type { Link, MapSettings } from "./types";

export type MapDepth = 1 | 2 | 3 | "all";
export type Exploration = { root: string; layoutRoot?: string; expanded: string[]; collapsed: string[] };
export type Branch = { open: boolean; count: number };

export function mapDepth(settings: MapSettings): MapDepth {
  return settings.directOnly ? 1 : settings.depth ?? "all";
}

export function exploreMap(root: string, links: Link[], depth: MapDepth, saved?: Exploration) {
  const distance = connectionDistances(root, links);
  const branches = new Map<string, Branch>();
  const visible = new Set([root]);
  const expanded = new Set(saved?.expanded);
  const collapsed = new Set(saved?.collapsed);
  const outward = new Map<string, Set<string>>();
  // Orient the traversal by distance, independently of link direction. Each
  // reachable card can have multiple paths in, including across related links.
  for (const {from, to} of links) {
    const a = distance.get(from);
    const b = distance.get(to);
    if (a === undefined || b === undefined || a === b) continue;
    const [near, far] = a < b ? [from, to] : [to, from];
    if (!outward.has(near)) outward.set(near, new Set());
    outward.get(near).add(far);
  }
  // BFS insertion order means all incoming paths have been considered before
  // visiting a card. A closed branch cannot hide a shared child of an open one.
  for (const [id, level] of distance) {
    const next = outward.get(id);
    if (!visible.has(id) || !next) continue;
    const open = !collapsed.has(id) && (depth === "all" || level < depth || expanded.has(id));
    if (open) for (const child of next) visible.add(child);
    branches.set(id, {open, count: next.size});
  }
  for (const [id, branch] of branches) {
    if (!branch.open) {
      branch.count = [...outward.get(id)].filter(child => !visible.has(child)).length;
    }
  }
  return { visible, branches, distance };
}

export function setBranch(view: Exploration, id: string, open: boolean): Exploration {
  const expanded = new Set(view.expanded);
  const collapsed = new Set(view.collapsed);
  (open ? expanded : collapsed).add(id);
  (open ? collapsed : expanded).delete(id);
  return {...view, expanded: [...expanded], collapsed: [...collapsed]};
}
