import { describe, expect, it } from "vitest";
import { sanitizeState } from "../src/app-data";
import { markdownFilesToState, projectToJsonCanvas, projectToMarkdownFiles } from "../src/interoperability";
import { placeCard } from "../src/map-placement";

const anchor = { x: 140, y: -80, width: 156, height: 72 };
const size = { width: 174, height: 70 };

describe("stable map placement", () => {
  it("places parents above and children below the source", () => {
    expect(placeCard(anchor, size, [anchor], "child-of").y).toBeLessThan(anchor.y);
    expect(placeCard(anchor, size, [anchor], "parent-of").y).toBeGreaterThan(anchor.y);
  });

  it("keeps a free drop point and finds space when the requested spot is taken", () => {
    const point = { x: 522, y: 104 };
    expect(placeCard(anchor, size, [anchor], "related", point)).toEqual(point);
    const other = placeCard(anchor, size, [anchor], "related", anchor);
    expect(other.y).toBe(anchor.y);
    expect(Math.abs(other.x - anchor.x)).toBeGreaterThan((size.width + anchor.width) / 2);
  });

  it("grows a crowded branch without moving its neighbors", () => {
    const occupied = [anchor];
    for (let i = 0; i < 32; i++) {
      const point = placeCard(anchor, size, occupied, "related");
      for (const card of occupied) {
        expect(Math.abs(card.x - point.x) >= (size.width + card.width) / 2 + 30 ||
          Math.abs(card.y - point.y) >= (size.height + card.height) / 2 + 30).toBe(true);
      }
      occupied.push({ ...size, ...point });
    }
  });

  it("keeps manual positions and the original coordinates through backup and Markdown", () => {
    const thought = { id: "a", title: "Timeout", x: 14, y: 20, mapPosition: { x: 88.5, y: -212 } };
    const state = sanitizeState({ thoughts: [thought] });
    const backup = sanitizeState(JSON.parse(JSON.stringify(state)));
    expect(backup.thoughts[0]).toMatchObject(thought);
    const files = projectToMarkdownFiles("Troubleshooting", state);
    expect(sanitizeState(markdownFilesToState(files)).thoughts[0]).toMatchObject(thought);
    expect(projectToJsonCanvas(state).nodes[0]).toMatchObject({ x: 89, y: -212 });
  });

  it("leaves legacy maps unpinned and ignores invalid locations", () => {
    const state = sanitizeState({ thoughts: [
      { id: "a", x: 20, y: 30 }, { id: "b", mapPosition: { x: Infinity, y: 20 } },
      { id: "c", mapPosition: { x: 42 } },
    ] });
    expect(state.thoughts.every(t => !t.mapPosition)).toBe(true);
    expect(projectToJsonCanvas(state).nodes[0]).toMatchObject({ x: 20, y: 30 });
  });
});
