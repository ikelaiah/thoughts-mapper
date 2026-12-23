import type { EditorView } from "@codemirror/view";

type Position = {
  anchor: number;
  head: number;
  panel?: number;
  workspace?: number;
  firstLine?: number;
};

// Keep offsets only. Never copy note text or persist cursor movement to the project.
export function notePositions(view: EditorView, host: HTMLElement) {
  const panel = host.closest<HTMLElement>(".right-panel");
  const positions = new Map<string, Position>();
  const mode = () => panel.contains(host) ? "panel" : "workspace";
  const scroller = () => mode() === "panel" ? panel : view.scrollDOM;
  let key = "";
  let frame = 0;

  function remember() {
    if (!key) return;
    const { anchor, head } = view.state.selection.main;
    const position = { ...positions.get(key), anchor, head };
    const element = scroller();
    if (element.clientHeight && host.offsetHeight && !frame) {
      position[mode()] = element.scrollTop;
      const top = element.getBoundingClientRect().top - view.documentTop;
      position.firstLine = view.lineBlockAtHeight(Math.max(top, 0)).from;
    }
    positions.delete(key);
    positions.set(key, position);
    if (positions.size > 100) positions.delete(positions.keys().next().value);
  }

  function restore() {
    cancelAnimationFrame(frame);
    const position = positions.get(key);
    const element = scroller();
    const top = position?.[mode()];
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!element.clientHeight || !host.offsetHeight) return;
      if (top !== undefined || !position?.firstLine) {
        element.scrollTop = top ?? 0;
      } else {
        // Different column widths wrap differently. Start at the same text in the other view.
        const line = view.lineBlockAt(Math.min(position.firstLine, view.state.doc.length));
        element.scrollTop += view.documentTop + line.top - element.getBoundingClientRect().top;
      }
    });
  }

  return {
    remember, restore,
    switchNote(project: string, id: string, length: number) {
      remember();
      key = JSON.stringify([project, id]);
      const position = positions.get(key);
      if (position) return { anchor: Math.min(position.anchor, length), head: Math.min(position.head, length) };
    },
    reset() {
      remember();
      key = "";
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
