import type { Point, PositionMap, ViewState } from "./types";

export function nextCard(key: string, origin: Point, visible: PositionMap): string | null {
  const horizontal = key === "ArrowLeft" || key === "ArrowRight";
  const sign = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  let best = Infinity;
  let result: string | null = null;
  for (const [id, point] of visible) {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const forward = sign * (horizontal ? dx : dy);
    // Layout calculations can leave the same column a fraction of a pixel off.
    if (forward < 0.01) continue;
    // Penalize sideways travel so a slightly staggered row still feels like a row.
    const sideways = horizontal ? dy : dx;
    const score = forward + sideways * sideways / forward;
    if (score < best) {
      best = score;
      result = id;
    }
  }
  return result;
}

export function touchPair(a: Point, b: Point) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
  };
}

// All screen points are relative to the canvas center. Use the starting
// view throughout a gesture so hitting a zoom limit never shifts the anchor.
export function zoomView(view: ViewState, factor: number, anchor: Point, target = anchor): ViewState {
  const scale = Math.min(2.1, Math.max(Math.min(0.35, view.scale), view.scale * factor));
  return {
    scale,
    x: target.x - (anchor.x - view.x) * scale / view.scale,
    y: target.y - (anchor.y - view.y) * scale / view.scale,
  };
}
