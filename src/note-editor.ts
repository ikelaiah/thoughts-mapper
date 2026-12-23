import { EditorState, Prec, StateEffect, StateField, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, keymap, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { type Completion, autocompletion, completionKeymap, startCompletion } from "@codemirror/autocomplete";
import { bindWritingPreferences } from "./writing-preferences";
import { notePositions } from "./note-position";
import { mentionPreview } from "./mention-preview";
import { formatNote, type Format } from "./note-format";
import type { Thought } from "./types";

type Options = {
  thoughts: () => Thought[];
  resolve: (title: string) => Thought | null;
  navigate: (id: string) => void;
  connect: (title: string) => void;
  change: (value: string) => void;
};

class Task extends WidgetType {
  constructor(readonly checked: boolean, readonly label: string) { super(); }
  eq(other: Task) { return this.checked === other.checked && this.label === other.label; }
  toDOM(view: EditorView) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.setAttribute("aria-label", this.label || "Task");
    input.onchange = () => {
      const from = view.posAtDOM(input);
      const marker = view.state.doc.sliceString(from, from + 3);
      if (/^\[[ xX]\]$/.test(marker)) {
        view.dispatch({ changes: { from: from + 1, to: from + 2, insert: this.checked ? " " : "x" }, userEvent: "input.task" });
      }
    };
    return input;
  }
}

// Imported notes must never make automatic requests to remote image hosts.
class ImagePreview extends WidgetType {
  constructor(readonly url: string, readonly alt: string) { super(); }
  eq(other: ImagePreview) { return other.url === this.url && other.alt === this.alt; }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "image-preview";
    button.title = this.url;
    button.textContent = "Load image · " + (this.alt || this.url);
    const label = button.textContent;
    const load = () => {
      const image = document.createElement("img");
      image.alt = this.alt;
      image.referrerPolicy = "no-referrer";
      image.onload = () => {
        button.replaceChildren(image);
        button.title = "Hide image";
        button.onclick = () => {
          button.textContent = label;
          button.title = this.url;
          button.onclick = load;
          view.requestMeasure();
        };
        view.requestMeasure();
      };
      image.onerror = () => { button.textContent = "Image unavailable · Retry"; };
      image.src = this.url;
    };
    button.onclick = load;
    return button;
  }
}

class Table extends WidgetType {
  constructor(readonly rows: string[][]) { super(); }
  toDOM(view: EditorView) {
    const wrapper = document.createElement("div");
    wrapper.className = "note-table";
    wrapper.title = "Edit Markdown table";
    const table = document.createElement("table");
    this.rows.forEach((values, index) => {
      const row = table.insertRow();
      values.forEach(value => {
        const cell = document.createElement(index ? "td" : "th");
        cell.textContent = value;
        row.append(cell);
      });
    });
    wrapper.append(table);
    wrapper.onclick = () => {
      const anchor = view.posAtDOM(wrapper);
      view.dispatch({ selection: { anchor } });
      view.focus();
    };
    return wrapper;
  }
}

const refresh = StateEffect.define<void>();
const showMatch = StateEffect.define<{from: number; to: number}>();
const searchMark = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(showMatch)) continue;
      const {from, to} = effect.value;
      return Decoration.set([Decoration.mark({class: "search-hit"}).range(from, to)]);
    }
    return tr.docChanged || tr.selection ? Decoration.none : value;
  },
  provide: field => EditorView.decorations.from(field),
});

function liveFormatting(options: Options, raw: () => boolean, focused: () => boolean) {
  function decorate(state: EditorState) {
    if (raw()) return Decoration.none;
    const ranges: Range<Decoration>[] = [];
    const { doc } = state;
    const cursor = state.selection.main.head;
    const editing = (from: number, to: number) => focused() && cursor >= from && cursor <= to;
    const hide = (from: number, to: number) => {
      if (to > from) ranges.push(Decoration.replace({}).range(from, to));
    };
    const mark = (from: number, to: number, name: string, attributes?: Record<string, string>) => {
      if (to > from) ranges.push(Decoration.mark({ class: name, attributes }).range(from, to));
    };
    const lineStyle = (pos: number, name: string) =>
      ranges.push(Decoration.line({ class: name }).range(doc.lineAt(pos).from));

    syntaxTree(state).iterate({ enter(ref) {
      const { name, from, to, node } = ref;
      const line = doc.lineAt(from);
      const active = editing(from, to + 1);
      if (/^ATXHeading/.test(name)) {
        lineStyle(from, "md-heading md-h" + name.slice(-1));
      } else if (name === "HeaderMark") {
        if (active) mark(from, to, "md-marker");
        else hide(from, to + (doc.sliceString(to, to + 1) === " " ? 1 : 0));
      } else if (name === "QuoteMark") {
        lineStyle(from, "md-quote");
        if (active) mark(from, to, "md-marker");
        else hide(from, to + (doc.sliceString(to, to + 1) === " " ? 1 : 0));
      } else if (name === "ListMark") {
        lineStyle(from, "md-list");
        if (/^ \[[ xX]\] /.test(doc.sliceString(to, line.to))) hide(from, to + 1);
        else if (!active && /^[-+*]$/.test(doc.sliceString(from, to))) mark(from, to, "md-dot");
        else mark(from, to, "md-bullet");
      } else if (name === "TaskMarker") {
        const checked = doc.sliceString(from, to).toLowerCase() === "[x]";
        if (checked) lineStyle(from, "md-done");
        ranges.push(Decoration.replace({ widget: new Task(checked, doc.sliceString(to, line.to).trim()) }).range(from, to));
      } else if (name === "Table" && !editing(from, to)) {
        const rows: string[][] = [];
        for (let row = node.firstChild; row; row = row.nextSibling) {
          if (row.name === "TableDelimiter") continue;
          const cells: string[] = [];
          let value = "";
          for (let cell = row.firstChild; cell; cell = cell.nextSibling) {
            if (cell.name === "TableCell") value = doc.sliceString(cell.from, cell.to);
            if (cell.name === "TableDelimiter" && cell.from !== row.from) {
              cells.push(value);
              value = "";
            }
          }
          if (row.lastChild?.name === "TableCell") cells.push(value);
          rows.push(cells);
        }
        ranges.push(Decoration.replace({ block: true, widget: new Table(rows) }).range(from, to));
        return false;
      } else if (name === "FencedCode" || name === "CodeBlock" || name === "Table") {
        const last = doc.lineAt(to).number;
        for (let i = line.number; i <= last; i++) {
          lineStyle(doc.line(i).from, "md-code" + (i === line.number ? " md-code-start" : "") +
            (i === last ? " md-code-end" : ""));
        }
        if (name === "FencedCode") {
          for (const fence of node.getChildren("CodeMark")) {
            const row = doc.lineAt(fence.from);
            if (editing(row.from, row.to)) mark(fence.from, fence.to, "md-marker");
            else hide(fence.from, fence.to);
          }
          const language = node.getChild("CodeInfo");
          if (language) mark(language.from, language.to, "md-language");
        }
        return false;
      } else if (["StrongEmphasis", "Emphasis", "Strikethrough", "InlineCode"].includes(name)) {
        mark(from, to, "md-" + name);
        for (let child = node.firstChild; child; child = child.nextSibling) {
          if (!child.name.endsWith("Mark")) continue;
          if (editing(from, to)) mark(child.from, child.to, "md-marker");
          else hide(child.from, child.to);
        }
      } else if (name === "Link" || name === "Image") {
        const wiki = from > 0 && doc.sliceString(from - 1, from) === "[" && doc.sliceString(to, to + 1) === "]";
        if (wiki) {
          const title = doc.sliceString(from + 1, to - 1);
          const target = options.resolve(title);
          if (target && !editing(from - 1, to + 1)) {
            hide(from - 1, from + 1);
            hide(to - 1, to + 1);
            mark(from + 1, to - 1, "md-mention", { "data-thought": target.id, role: "link", "aria-label": "Open " + title });
          } else mark(from, to, target ? "md-edit-link" : "md-missing");
        } else {
          const url = node.getChild("URL");
          const href = url && doc.sliceString(url.from, url.to);
          const end = node.getChildren("LinkMark")[1]?.from;
          const start = from + (name === "Image" ? 2 : 1);
          if (!href || !/^https?:\/\//i.test(href) || editing(from, to)) return false;
          if (name === "Image") {
            const widget = new ImagePreview(href, doc.sliceString(start, end));
            ranges.push(Decoration.replace({ widget }).range(from, to));
          } else if (end > start) {
            hide(from, start);
            hide(end, to);
            mark(start, end, "md-link", { "data-href": href, title: href });
          }
        }
        return false;
      }
    } });
    return Decoration.set(ranges, true);
  }

  return StateField.define({
    create: decorate,
    update(value, tr) {
      if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(refresh)) ||
        syntaxTree(tr.startState) !== syntaxTree(tr.state)) return decorate(tr.state);
      return value;
    },
    provide: field => EditorView.decorations.from(field),
  });
}

export function createNoteEditor(host: HTMLElement, options: Options) {
  let raw = false;
  let focused = false;
  let currentId = "";
  let currentProject = "";
  const preview = mentionPreview(host, options.thoughts, options.navigate);
  const buttons = host.querySelectorAll<HTMLButtonElement>("[data-format]");
  const formats = new Map<string, Format>([
    ["StrongEmphasis", "bold"], ["Emphasis", "italic"], ["Strikethrough", "strike"],
    ["BulletList", "bullet"], ["OrderedList", "numbered"], ["Task", "task"],
    ["InlineCode", "code"], ["FencedCode", "fence"], ["Blockquote", "quote"],
  ]);
  function updateTools(state: EditorState) {
    const { head, empty } = state.selection.main;
    const active = new Set<Format>();
    for (let node = syntaxTree(state).resolveInner(head, -1); node; node = node.parent) {
      if (node.name.startsWith("ATXHeading")) active.add("heading");
      if (formats.has(node.name)) active.add(formats.get(node.name));
    }
    if (active.has("task")) active.delete("bullet");
    for (const button of buttons) {
      const format = button.dataset.format as Format;
      if (format === "mention") {
        const label = empty ? "Link a thought" : "Link selected text to a thought";
        if (button.getAttribute("aria-label") !== label) {
          button.setAttribute("aria-label", label);
          button.title = empty ? "Link a thought ([[) · Alt+Enter previews a link" : label;
        }
        continue;
      }
      if (format === "link" || format === "image" || format === "table") continue;
      const pressed = String(active.has(format));
      if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    }
  }
  let lineEnding = "\n";
  const source = host.querySelector<HTMLButtonElement>("[data-source]");
  const menu = host.querySelector<HTMLDetailsElement>("details");
  const counter = host.querySelector("output");
  const count = (text: string) => {
    const words = text.match(/[\p{L}\p{N}]+/gu)?.length || 0;
    counter.textContent = words + (words === 1 ? " word" : " words");
  };
  const formatting = liveFormatting(options, () => raw, () => focused);
  const extensions = [
    markdown({ base: markdownLanguage }),
    history(),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ "aria-label": "Edit Markdown", spellcheck: "true" }),
    placeholder("Start writing… Type [[ to link a thought."),
    formatting, searchMark,
    autocompletion({
      defaultKeymap: false,
      override: [context => {
        const match = context.matchBefore(/\[\[[^\[\]\n]*$/);
        if (!match) return null;
        const closed = context.state.sliceDoc(context.pos, context.pos + 2) === "]]";
        const typed = match.text.slice(2).trim();
        const complete = (title: string) => (view: EditorView, _item: unknown, from: number, to: number) => {
          const insert = title + "]]";
          view.dispatch({ changes: { from, to: to + (closed ? 2 : 0), insert },
            selection: {anchor: from + insert.length}, userEvent: "input.complete" });
          options.connect(title);
        };
        const choices: Completion[] = options.thoughts().filter(t => t.id !== currentId && t.title)
          .map(t => ({label: t.title, apply: complete(t.title), detail: ""}));
        if (typed && typed.length <= 80 && !options.resolve(typed)) {
          choices.push({label: typed + " · Create linked note", boost: -99, apply: complete(typed)});
        }
        return { from: match.from + 2, options: choices };
      }],
    }),
    Prec.highest(keymap.of(completionKeymap)),
    keymap.of([
      { key: "Alt-Enter", run(view) {
        const { head } = view.state.selection.main;
        const line = view.state.doc.lineAt(head);
        for (const match of line.text.matchAll(/\[\[([^\]]+)\]\]/g)) {
          const start = line.from + match.index;
          if (head < start || head > start + match[0].length) continue;
          const target = options.resolve(match[1]);
          const bounds = view.coordsAtPos(head);
          if (target && bounds) {
            preview.show(target, bounds, true);
            return true;
          }
        }
        return false;
      } },
      { key: "Mod-b", run: () => apply("bold") },
      { key: "Mod-i", run: () => apply("italic") },
      { key: "Mod-Shift-7", run: () => apply("numbered") },
      { key: "Mod-Shift-8", run: () => apply("bullet") },
      ...historyKeymap, indentWithTab, ...defaultKeymap,
    ]),
    EditorView.domEventHandlers({
      mousedown(event) {
        const el = (event.target as Element).closest<HTMLElement>("[data-thought],[data-href]");
        if (!el || event.button !== 0) return false;
        event.preventDefault();
        if (el.dataset.thought) options.navigate(el.dataset.thought);
        else window.open(el.dataset.href, "_blank", "noopener,noreferrer");
        return true;
      },
    }),
    EditorView.updateListener.of(update => {
      if (update.docChanged || update.selectionSet) updateTools(update.state);
      if (update.docChanged) {
        const value = update.state.sliceDoc();
        count(value);
        options.change(value.replace(/\n/g, lineEnding));
      }
      if (update.focusChanged) {
        focused = update.view.hasFocus;
        queueMicrotask(() => update.view.dispatch({ effects: refresh.of() }));
      }
    }),
  ];
  const view = new EditorView({ extensions, parent: host.querySelector(".writing-area") });
  const positions = notePositions(view, host);
  bindWritingPreferences(() => view.requestMeasure());
  function apply(format: Format) {
    view.dispatch({ ...formatNote(view.state, format), scrollIntoView: true, userEvent: "input.format" });
    view.focus();
    if (format === "mention" && view.state.selection.main.empty) startCompletion(view);
    return true;
  }
  host.addEventListener("mousedown", event => {
    if ((event.target as Element).closest(".writing-tools button")) event.preventDefault();
  });
  host.addEventListener("click", event => {
    const button = (event.target as Element).closest("button");
    if (!button?.closest(".writing-tools")) return;
    menu.open = false;
    if (button === source) {
      raw = !raw;
      host.classList.toggle("source-mode", raw);
      source.setAttribute("aria-pressed", String(raw));
      source.title = raw ? "Return to live formatting" : "Show Markdown source";
      view.dispatch({ effects: refresh.of() });
    } else if (button.dataset.format) apply(button.dataset.format as Format);
    else if (button.dataset.action === "undo") undo(view);
    else if (button.dataset.action === "redo") redo(view);
    view.focus();
  });
  host.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      event.stopPropagation();
      menu.open = false;
      view.focus();
    }
  });
  document.addEventListener("pointerdown", e => {
    if (!menu.contains(e.target as Node)) menu.open = false;
  });
  return {
    remember: positions.remember,
    restore: positions.restore,
    load(thought: Thought, project: string) {
      if (project === currentProject && currentId === thought.id && view.state.sliceDoc().replace(/\n/g, lineEnding) === thought.note) {
        view.dispatch({ effects: refresh.of() });
        return;
      }
      preview.hide();
      currentId = thought.id;
      currentProject = project;
      lineEnding = thought.note.match(/\r\n?|\n/)?.[0] || "\n";
      const doc = thought.note.replace(/\r\n?/g, "\n");
      const selection = positions.switchNote(project, thought.id, doc.length);
      view.setState(EditorState.create({ doc, extensions, selection }));
      positions.restore();
      updateTools(view.state);
      count(thought.note);
      menu.open = false;
    },
    move(parent: HTMLElement) {
      if (host.parentElement !== parent) {
        preview.hide();
        positions.remember();
        parent.append(host);
        view.requestMeasure();
        positions.restore();
      }
    },
    // Search ranges use the original Markdown. CodeMirror normalizes CRLF to LF.
    // Put a caret at the match so typing never replaces the highlighted text.
    reveal(range: { from: number; to: number }, original: string) {
      const doc = view.state.doc;
      const offset = (pos: number) => original.indexOf("\r") < 0 ? pos :
        original.slice(0, pos).replace(/\r\n?/g, "\n").length;
      const from = offset(range.from), to = offset(range.to);
      requestAnimationFrame(() => {
        if (view.state.doc !== doc || from >= to || to > doc.length) return;
        view.dispatch({selection: {anchor: from}, effects: [
          showMatch.of({from, to}), EditorView.scrollIntoView(from, {y: "center"}),
        ]});
      });
    },
    focus() { view.focus(); },
    reset() { positions.reset(); currentId = ""; },
  };
}
