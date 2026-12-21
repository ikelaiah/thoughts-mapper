import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { formatNote, type Format } from "../src/note-format";

function selected(doc: string, anchor = 0, head = doc.length) {
  return EditorState.create({ doc, selection: { anchor, head } });
}

function apply(state: EditorState, command: Format) {
  return state.update(formatNote(state, command)).state;
}

describe("formatting Markdown selections", () => {
  it("combines bold and italic without losing the selection", () => {
    const bold = apply(selected("go west", 3), "bold");
    const both = apply(bold, "italic");
    expect(both.sliceDoc()).toBe("go ***west***");
    expect(apply(both, "italic").sliceDoc()).toBe("go **west**");
    expect(apply(both, "bold").sliceDoc()).toBe("go *west*");
  });

  it("inserts the cursor inside a thought mention", () => {
    const result = apply(selected("See ", 4), "mention");
    expect(result.sliceDoc()).toBe("See [[]]");
    expect(result.selection.main.head).toBe(6);
  });

  it("selects the destination for a new web link", () => {
    const result = apply(selected("Guide"), "link");
    const { from, to } = result.selection.main;
    expect(result.sliceDoc()).toBe("[Guide](https://)");
    expect(result.sliceDoc(from, to)).toBe("https://");
  });

  it("toggles a checklist without affecting the next line", () => {
    const tasks = apply(selected("A\nB\nC", 0, 4), "task");
    expect(tasks.sliceDoc()).toBe("- [ ] A\n- [ ] B\nC");
    expect(apply(tasks, "task").sliceDoc()).toBe("A\nB\nC");
  });

  it("numbers all selected lines, even for backwards selections", () => {
    const numbered = apply(selected("A\nB", 3, 0), "numbered");
    expect(numbered.sliceDoc()).toBe("1. A\n2. B");
    expect(apply(numbered, "numbered").sliceDoc()).toBe("A\nB");
  });

  it("keeps a cursor in place while toggling a heading", () => {
    const heading = apply(selected("Heading", 2, 2), "heading");
    expect(heading.selection.main.head).toBe(5);
    expect(apply(heading, "heading").selection.main.head).toBe(2);
  });

  it("preserves code and surrounding text when fencing a selection", () => {
    const fenced = apply(selected("Try 1 + 2 today", 4, 9), "fence");
    expect(fenced.sliceDoc()).toBe("Try \n```\n1 + 2\n```\n today");
  });
});
