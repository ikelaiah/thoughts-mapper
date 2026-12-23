import { describe, expect, it } from "vitest";
import { traceConnections } from "../src/investigation";
import type { Link } from "../src/types";

const links: Link[] = [
  { id: "1", from: "a", to: "b", type: "parent", name: "depends on" },
  { id: "2", from: "b", to: "c", type: "parent" },
  { id: "3", from: "c", to: "d", type: "related" },
  { id: "4", from: "e", to: "d", type: "parent" },
  { id: "5", from: "a", to: "e", type: "related" },
];

describe("tracing a pinned thought", () => {
  it("chooses the shorter branch through a cycle even when listed last", () => {
    expect(traceConnections("a", "d", links)).toEqual({
      ids: ["a", "e", "d"], links: [links[4], links[3]],
    });
  });

  it("allows reverse navigation and preserves directional labels", () => {
    const before = structuredClone(links);
    expect(traceConnections("c", "a", links)).toEqual({
      ids: ["c", "b", "a"], links: [links[1], links[0]],
    });
    expect(links).toEqual(before);
  });

  it("distinguishes the pinned note from a disconnected one", () => {
    expect(traceConnections("a", "a", [])).toEqual({ ids: ["a"], links: [] });
    expect(traceConnections("a", "z", links)).toBeNull();
  });

  it("handles duplicate connections and self links deterministically", () => {
    const duplicate = { ...links[0], id: "duplicate" };
    const self = { ...links[0], to: "a" };
    expect(traceConnections("a", "b", [self, ...links, duplicate])?.links).toEqual([links[0]]);
  });

  it("traces long paths without recursive traversal", () => {
    const chain = Array.from({length: 5000}, (_, i): Link => ({
      id: String(i), from: String(i), to: String(i + 1), type: "parent",
    }));
    expect(traceConnections("5000", "0", chain)?.ids).toHaveLength(5001);
  });
});
