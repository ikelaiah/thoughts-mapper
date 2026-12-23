import { describe, expect, it } from "vitest";
import { nextCard, touchPair, zoomView } from "../src/map-interaction";

describe("moving between visible cards", () => {
  const origin = { x: 10, y: 35 };
  const cards = new Map([
    ["current", origin],
    ["above", { x: 12, y: -60 }],
    ["right", { x: 130, y: 36 }],
    ["below", { x: 10, y: 110 }],
    ["left", { x: -60, y: 32 }],
  ]);
  it.each([
    ["ArrowRight", "right"],
    ["ArrowUp", "above"],
    ["ArrowLeft", "left"],
    ["ArrowDown", "below"],
  ])("follows %s despite small offsets in the row or column", (key, id) => {
    expect(nextCard(key, origin, cards)).toBe(id);
  });
  it("stops at the edge without wrapping around", () => {
    expect(nextCard("ArrowRight", cards.get("right")!, cards)).toBeNull();
  });
  it("treats a rounding error as the same column", () => {
    const column = new Map([["below", { x: origin.x + 1e-12, y: 110 }]]);
    expect(nextCard("ArrowRight", origin, column)).toBeNull();
  });
  it("prefers the nearer card on the same line", () => {
    const visible = new Map(cards).set("near", { x: 70, y: 35 });
    expect(nextCard("ArrowRight", origin, visible)).toBe("near");
  });
});

describe("map zoom", () => {
  const view = { x: 25, y: -10, scale: 0.75 };
  it("keeps the point under the moving midpoint while panning and scaling", () => {
    const start = touchPair({ x: -10, y: 5 }, { x: 90, y: 5 });
    const end = touchPair({ x: -70, y: 30 }, { x: 130, y: 30 });
    const next = zoomView(view, end.distance / start.distance, start, end);
    expect(next).toEqual({ x: 0, y: 0, scale: 1.5 });
    expect(view).toEqual({ x: 25, y: -10, scale: 0.75 });
  });
  it("anchors wheel zoom with no pan even at the scale limit", () => {
    const anchor = { x: 100, y: -85 };
    const next = zoomView(view, 6, anchor);
    expect(next).toEqual({ scale: 2.1, x: -110, y: 125 });
  });
  it("allows fitted maps below 35 percent without shrinking them further", () => {
    expect(zoomView({ ...view, scale: 0.2 }, 0.5, view).scale).toBe(0.2);
    expect(zoomView(view, 0.1, view).scale).toBe(0.35);
  });
  it("avoids a zero divisor for overlapping touches", () => {
    expect(touchPair(view, view).distance).toBeGreaterThan(0);
  });
});
