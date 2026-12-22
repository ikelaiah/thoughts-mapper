import { describe, expect, it } from "vitest";
import { sanitizeState } from "../src/app-data";
import { bypassCard, revealCard } from "../src/graph-layout";
import { connectionDistances } from "../src/graph-queries";

const map = sanitizeState({
  thoughts: [..."abcdefxy"].map(id => ({ id, title: id })),
  links: ["ab", "cb", "cd", "de", "ec", "df", "xy"].map(([from, to], index) => ({
    id: String(index), from, to, type: index % 2 ? "related" : "parent",
  })),
  settings: {calmMode: true},
});

describe("following connected notes", () => {
  it("includes every reachable branch from either end, even across cycles", () => {
    for (const id of "abcdef") {
      expect([...connectionDistances(id, map.links, map.settings.directOnly).keys()].sort()).toEqual([..."abcdef"]);
    }
    expect(connectionDistances("a", map.links).get("f")).toBe(4);
  });

  it("remembers the direct-only option when a project is saved", () => {
    const saved = sanitizeState({...map, settings: {...map.settings, directOnly: true}});
    expect([...connectionDistances("b", saved.links, saved.settings.directOnly).keys()].sort()).toEqual([..."abc"]);
  });

  it("only pans far enough to reveal the selection without changing zoom", () => {
    const view = {scale: 1.5, x: 90, y: 50};
    const area = {width: 600, height: 500};
    const card = {width: 120, height: 60, baseWidth: 120, baseHeight: 60, hitBaseWidth: 120, hitBaseHeight: 60, scale: 1};
    expect(revealCard(view, {x: 0,y: 0}, card, area)).toEqual(view);
    expect(revealCard(view, {x: 300,y: 0}, card, area)).toEqual({...view, x: -252});
  });

  it("keeps the selection below the open-note controls while browsing", () => {
    const card = {width: 120, height: 60, baseWidth: 120, baseHeight: 60, hitBaseWidth: 120, hitBaseHeight: 60, scale: 1};
    const view = {scale: 1, x: 0, y: 0};
    const area = {width: 390, height: 844};
    const result = revealCard(view, {x: 0, y: -350}, card, area, 134);
    expect(result.y - 350 + area.height / 2 - card.height / 2).toBe(134);
    expect(result.scale).toBe(1);
  });

  it("routes separate links around intervening cards without sharing the same track", () => {
    const cards = [0,100,200,300].map(y => ({x:0, y, width:100, height:60}));
    const [a,b,c,d] = cards;
    expect(bypassCard(a,b,cards,0)).toBeNull();
    const first = bypassCard(a,c,cards,0);
    const second = bypassCard(b,d,cards,0,[first.track]);
    expect(first.label.x).toBeGreaterThan(50);
    expect(second.label.x).toBeLessThan(-50);
  });
});
