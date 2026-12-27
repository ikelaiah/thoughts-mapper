import { expect, it } from "vitest";
import { sanitizeAppData } from "../src/app-data";
import { planConnections } from "../src/connect-picker";

function fixture() {
  return sanitizeAppData({
    thoughts: ["a","b","c","d","e"].map(id => ({ id, title: id, note: "Keep this" })),
    links: [
      { id: "1", from: "b", to: "a", type: "parent", name: "Caused by" },
      { id: "2", from: "a", to: "c", type: "related", name: "Reference" },
    ],
  }).projects[0].state;
}

it("skips self, missing, duplicate, reversed and named connections without changing the project", () => {
  const state = fixture();
  const before = structuredClone(state);
  const batch = planConnections(state, "a", ["a","b","c","missing","d","d","e"], "parent-of");
  expect(batch.map(item => item.target.id)).toEqual(["d","e"]);
  expect(new Set(batch.map(item => item.link.id)).size).toBe(2);
  expect(state).toEqual(before);
  expect(planConnections(state, "missing", ["a"], "related")).toEqual([]);
});

it.each([
  ["child-of", "d", "a", "parent"],
  ["related", "a", "d", "related"],
  ["parent-of", "a", "d", "parent"],
] as const)("places the selected thought using %s", (relation, from, to, type) => {
  const state = fixture();
  const [{ link }] = planConnections(state, "a", ["d"], relation);
  expect(link).toMatchObject({ from, to, type });
  state.links.push(link);
  expect(planConnections(state, "a", ["d"], relation)).toEqual([]);
});
