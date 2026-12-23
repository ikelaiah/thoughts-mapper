import type { CardBounds } from "./graph-layout";
import type { Link, LinkRelation, Point } from "./types";

// Search in the requested direction, leaving existing cards exactly where they are.
// Bound the search and fall back to the outer edge on unusually dense maps.
export function placeCard(
  anchor: CardBounds, size: Pick<CardBounds, "width" | "height">,
  occupied: CardBounds[], relation: LinkRelation, drop?: Point | null,
): Point {
  const gap = 30;
  const free = (p: Point) => occupied.every(card =>
    Math.abs(card.x - p.x) >= (size.width + card.width) / 2 + gap ||
    Math.abs(card.y - p.y) >= (size.height + card.height) / 2 + gap);
  if (drop && free(drop)) return { x: drop.x, y: drop.y };

  const beside = relation === "related";
  const stepX = size.width + gap;
  const stepY = size.height + gap;
  const dx = (anchor.width + size.width) / 2 + 70;
  const dy = (anchor.height + size.height) / 2 + 90;
  for (let row = 0; row <= occupied.length; row++) {
    for (const offset of [0, 1, -1, 2, -2]) {
      if (beside) {
        for (const side of [1, -1]) {
          const p = { x: anchor.x + side * (dx + row * stepX), y: anchor.y + offset * stepY };
          if (free(p)) return p;
        }
      } else {
        const sign = relation === "child-of" ? -1 : 1;
        const p = { x: anchor.x + offset * stepX, y: anchor.y + sign * (dy + row * stepY) };
        if (free(p)) return p;
      }
    }
  }
  // Also handle imported cards with unusually large dimensions.
  const bottom = occupied.reduce((y, card) => Math.max(y, card.y + card.height / 2), anchor.y);
  return { x: anchor.x, y: bottom + size.height / 2 + gap };
}

// Measure whole subtrees before placing siblings. This keeps their paths in
// separate columns, including space for cards hidden by the current depth.
// Mixed graphs and multi-parent branches use the general graph layout.
export function treePositions(
  root: Point & { id: string }, links: Link[], width: (id: string) => number,
  gap: number, levelGap: number,
): Map<string, Point> | null {
  const children = new Map<string, string[]>();
  const incoming = new Set<string>();
  const mixed = new Set<string>();
  for (const link of links) {
    if (link.type === "related") {
      mixed.add(link.from);
      mixed.add(link.to);
      continue;
    }
    if (incoming.has(link.to)) mixed.add(link.to);
    incoming.add(link.to);
    if (!children.has(link.from)) children.set(link.from, []);
    children.get(link.from).push(link.to);
  }
  if (incoming.has(root.id)) return null;
  const order = [root.id];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (mixed.has(id)) return null;
    for (const child of children.get(id) || []) order.push(child);
  }
  const widths = new Map<string, number>();
  const spans = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i];
    const row = children.get(id) || [];
    const span = row.reduce((sum, child) => sum + widths.get(child), 0) + Math.max(0, row.length - 1) * gap;
    spans.set(id, span);
    widths.set(id, Math.max(width(id), span));
  }
  const points = new Map([[root.id, {x: root.x, y: root.y}]]);
  for (const id of order) {
    const {x, y} = points.get(id);
    let left = x - spans.get(id) / 2;
    for (const child of children.get(id) || []) {
      points.set(child, { x: left + widths.get(child) / 2, y: y + levelGap });
      left += widths.get(child) + gap;
    }
  }
  return points;
}
