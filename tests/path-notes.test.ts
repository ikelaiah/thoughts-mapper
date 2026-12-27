import { expect, it } from "vitest";
import { traceConnections } from "../src/investigation";
import { pathMarkdown, pathNotes } from "../src/path-notes";
import type { Link } from "../src/types";

const thoughts = [
  { id: "d", title: "Private", note: "Off route" },
  { id: "c", title: "京都", note: "  **Plan**\n\n- [x] [[Tokyo]]\n" },
  { id: "a", title: "Tokyo", note: "~~~\nquery\n~~~" },
  { id: "b", title: "Japan", note: "" },
];
const links: Link[] = [
  { id: "direct", from: "a", to: "c", type: "related" },
  { id: "1", from: "b", to: "a", type: "parent", name: "includes" },
  { id: "2", from: "b", to: "c", type: "parent" },
];

it("reads only the previewed detour in travel order and preserves original Markdown", () => {
  const before = structuredClone(thoughts);
  const route = traceConnections("a", "c", links, new Set(["direct"]))!;
  const steps = pathNotes(route, thoughts);
  expect(steps.map(s => s.title)).toEqual(["Tokyo", "Japan", "京都"]);
  expect(steps.map(s => s.connection)).toEqual(["", "← includes", "→ Child"]);
  const text = pathMarkdown(steps);
  expect(text).toContain(thoughts[1].note);
  expect(text).toContain(thoughts[2].note);
  expect(text).not.toContain("Off route");
  expect(thoughts).toEqual(before);
});

it("retains a related link in reverse and escapes generated headings", () => {
  const route = traceConnections("c", "a", links)!;
  const steps = pathNotes(route, thoughts);
  expect(steps[1].connection).toBe("↔ Related");
  steps[1].title = "# label\n[link](url)";
  expect(pathMarkdown(steps)).toContain("## 2. \\# label \\[link\\](url)");
});

it("keeps separate empty steps with identical titles", () => {
  const route = traceConnections("a", "c", links)!;
  const text = pathMarkdown(pathNotes(route, thoughts.map(t => ({ ...t, title: "", note: "" }))));
  expect(text).toContain("## 1. Untitled");
  expect(text).toContain("## 2. Untitled");
});
