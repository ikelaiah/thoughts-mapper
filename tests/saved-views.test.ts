import { describe, expect, it } from "vitest";
import { sanitizeAppData, sanitizeState } from "../src/app-data";
import { captureView, mapScope, readSavedViews, viewCamera } from "../src/saved-views";

const makeState = () => sanitizeState({
  thoughts: [
    { id: "a", title: "Timeout", note: "Original", favorite: true },
    { id: "b", title: "Slow query", mapPosition: { x: 100, y: 50 } },
    { id: "c", title: "Index" },
  ],
  links: [{ id: "l", from: "a", to: "b" }, { id: "m", from: "b", to: "c" }],
  settings: {
    depth: 2, background: "sage", lineThickness: 4,
    exploration: { root: "a", layoutRoot: "b", expanded: [], collapsed: ["b"] },
  },
  selectedId: "b",
  view: { x: -25, y: 80, scale: 1.5 },
});
const size = { width: 900, height: 600 };
const point = { x: 100, y: 50 };
const capture = (state = makeState()) => captureView("Problem", state, "a", "b", point, size);

describe("saved map views", () => {
  it("leaves older project shapes unchanged until a view is saved", () => {
    const state = makeState();
    expect(state).not.toHaveProperty("savedViews");
    expect(sanitizeState(state)).toEqual(state);
  });

  it("copies branch decisions without copying notes, links or appearance", () => {
    const state = makeState();
    const saved = capture(state);
    state.settings.exploration!.collapsed.length = 0;
    expect(saved.scope.exploration?.collapsed).toEqual(["b"]);
    expect(saved).not.toHaveProperty("thoughts");
    expect(saved).not.toHaveProperty("links");
    expect(saved.scope).not.toHaveProperty("background");
    expect(saved.scope).not.toHaveProperty("lineThickness");
    const restored = mapScope(saved.scope);
    restored.exploration!.expanded.push("a");
    expect(saved.scope.exploration?.expanded).toEqual([]);
  });

  it("restores pan and zoom and follows a repositioned card on a smaller screen", () => {
    const state = makeState();
    const saved = capture(state);
    expect(viewCamera(saved, point, size)).toEqual(state.view);
    const resized = viewCamera(saved, { x: 0, y: 0 }, { width: 450, height: 300 });
    expect(resized).toEqual({ x: 62.5, y: 77.5, scale: 1.5 });
  });

  it("preserves project-specific investigations through backup and snapshot restore", () => {
    const state = makeState();
    state.savedViews = [capture(state)];
    const snapshot = structuredClone(state);
    state.thoughts[0].note = "New evidence";
    state.thoughts[1].title = "Query after rename";
    const data = { projects: [
      { id: "first", state, snapshots: [{ name: "Earlier", state: snapshot }] },
      { id: "second", state: makeState() },
    ] };
    const [first, second] = sanitizeAppData(JSON.parse(JSON.stringify(data))).projects;
    expect(first.state).toEqual(state);
    expect(first.snapshots[0].state).toEqual(snapshot);
    expect(second.state).not.toHaveProperty("savedViews");
  });

  it("keeps a missing target repairable without inventing thoughts", () => {
    const state = sanitizeState({ thoughts: [{id: "c", title: "Index"}], savedViews: [capture()] });
    expect(state.thoughts).toHaveLength(1);
    expect(state.savedViews?.[0]).toMatchObject({ selectedId: "b", name: "Problem" });
    expect(state.savedViews?.[0].scope.exploration).toBeUndefined();
    expect(state.savedViews?.[0].anchor).toBeUndefined();
  });

  it("filters invalid camera data and stale branch IDs in imports", () => {
    const valid = capture();
    valid.scope.exploration!.expanded = ["missing", "c", "c"];
    const views = readSavedViews([
      null, {}, { ...valid, width: 0 }, { ...valid, camera: { x: 0, y: 0, scale: Infinity } },
      { ...valid, camera: { x: 0, y: 0, scale: -1 } }, valid,
    ], new Set(["a", "b", "c"]));
    expect(views).toHaveLength(1);
    expect(views[0].scope.exploration?.expanded).toEqual(["c"]);
  });

  it("clears old depth and direct mode without overwriting style preferences", () => {
    const settings = makeState().settings;
    settings.directOnly = true;
    Object.assign(settings, mapScope({ calmMode: false }));
    expect(settings).toMatchObject({ calmMode: false, background: "sage", lineThickness: 4 });
    expect(settings.directOnly).toBeUndefined();
    expect(settings.exploration).toBeUndefined();
    expect(settings.depth).toBeUndefined();
  });
});
