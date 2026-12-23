import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditorView } from "@codemirror/view";
import { sanitizeState } from "../src/app-data";
import { colourSchemes, seedState } from "../src/constants";
import { notePositions } from "../src/note-position";
import { writingPreferences } from "../src/writing-preferences";

describe("appearance", () => {
  it.each(Object.entries(colourSchemes))("preserves %s in saved maps", (_, scheme) => {
    const state = sanitizeState({ ...seedState, settings: { ...seedState.settings, ...scheme } });
    expect(state.settings).toMatchObject(scheme);
    expect(sanitizeState(state).settings).toEqual(state.settings);
  });

  it("accepts reading preferences independently of the project", () => {
    const prefs = { family: "mono", width: "wide", size: 26 };
    expect(writingPreferences(prefs)).toEqual(prefs);
    expect(writingPreferences({ family: "sans", width: "compact", size: 16 }).size).toBe(16);
  });

  it("falls back safely for missing and invalid preferences", () => {
    const defaults = { family: "serif", width: "regular", size: 19 };
    expect(writingPreferences(null)).toEqual(defaults);
    expect(writingPreferences({ family: "unknown", width: "__proto__", size: 160 })).toEqual(defaults);
    expect(writingPreferences({ size: 19.2, width: "compact" })).toEqual({ ...defaults, width: "compact" });
  });
});

describe("reading position", () => {
  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const panel = {
      contains: () => true, clientHeight: 440, scrollTop: 720,
      getBoundingClientRect: () => ({ top: 0 }),
    };
    const host = { closest: () => panel, offsetHeight: 2000 } as unknown as HTMLElement;
    const selection = { anchor: 42, head: 12 };
    const view = {
      state: { selection: { main: selection } }, documentTop: 0, lineBlockAtHeight: () => ({ from: 0 }),
    } as unknown as EditorView;
    let frame: () => void;
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => { frame = callback; return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
    return { panel, selection, positions: notePositions(view, host), flush: () => frame?.() };
  }

  it("isolates identical thought IDs across projects and restores a backwards selection", () => {
    const { panel, positions, selection, flush } = setup();
    positions.switchNote("one", "a", 100);
    positions.reset();
    expect(positions.switchNote("two", "a", 100)).toBeUndefined();
    positions.restore();
    flush();
    expect(panel.scrollTop).toBe(0);
    selection.anchor = 8;
    expect(positions.switchNote("one", "a", 100)).toEqual({ anchor: 42, head: 12 });
    positions.restore();
    flush();
    expect(panel.scrollTop).toBe(720);
  });

  it("clamps offsets after shortening a note and cancels pending scrolls on reset", () => {
    const { positions, panel, flush } = setup();
    positions.switchNote("one", "a", 100);
    positions.switchNote("one", "b", 0);
    expect(positions.switchNote("one", "a", 9)).toEqual({ anchor: 9, head: 9 });
    positions.restore();
    positions.reset();
    panel.scrollTop = 45;
    flush();
    expect(panel.scrollTop).toBe(45);
  });
});
