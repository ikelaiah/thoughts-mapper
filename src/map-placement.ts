import type { CardBounds } from "./graph-layout";
import type { LinkRelation, Point } from "./types";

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
