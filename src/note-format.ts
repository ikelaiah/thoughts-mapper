import type { EditorState, TransactionSpec } from "@codemirror/state";

const inline = {
  bold: ["**", "**", "bold text"],
  italic: ["*", "*", "italic text"],
  strike: ["~~", "~~", "text"],
  code: ["`", "`", "code"],
  mention: ["[[", "]]", ""],
  link: ["[", "](https://)", "link text"],
  image: ["![", "](https://)", "image description"],
};

const blocks = {
  heading: "## ",
  bullet: "- ",
  task: "- [ ] ",
  quote: "> ",
  numbered: "1. ",
};

export type Format = keyof typeof inline | keyof typeof blocks | "table" | "fence";

export function formatNote(state: EditorState, format: Format): TransactionSpec {
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to);
  const doc = state.doc;
  if (format in inline) {
    const [before, after, fallback] = inline[format as keyof typeof inline];
    // Italic and bold share a delimiter. Only odd runs include italic.
    const stars = doc.sliceString(Math.max(0, from - 3), from).match(/\*+$/)?.[0].length || 0;
    const wrapped = (format !== "italic" || stars % 2 === 1) && from >= before.length && doc.sliceString(from - before.length, from) === before &&
      doc.sliceString(to, to + after.length) === after;
    if (wrapped) {
      const start = from - before.length;
      return {
        changes: { from: start, to: to + after.length, insert: text },
        selection: { anchor: start, head: start + text.length },
      };
    }
    const content = text || fallback;
    const anchor = from + before.length;
    const end = anchor + content.length;
    return {
      changes: { from, to, insert: before + content + after },
      selection: format === "link" || format === "image"
        ? { anchor: end + 2, head: end + after.length - 1 }
        : { anchor, head: end },
    };
  }
  if (format === "table" || format === "fence") {
    const prefix = (from > doc.lineAt(from).from ? "\n" : "") + (format === "table" ? "| " : "```\n");
    const content = text || (format === "table" ? "Column 1" : "code");
    const suffix = format === "table" ? " | Column 2 |\n| --- | --- |\n| A | B |\n" : "\n```\n";
    const anchor = from + prefix.length;
    return {
      changes: { from, to, insert: prefix + content + suffix },
      selection: { anchor, head: anchor + content.length },
    };
  }

  const first = doc.lineAt(from);
  const last = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to);
  const lines = doc.sliceString(first.from, last.to).split("\n");
  const prefix = blocks[format as keyof typeof blocks];
  const remove = lines.every(line => format === "numbered" ? /^\d+\. /.test(line) :
    format === "task" ? /^- \[[ xX]\] /.test(line) : line.startsWith(prefix));
  const insert = lines.map((line, index) => {
    const marker = format === "numbered" ? (index + 1) + ". " : prefix;
    if (remove) {
      if (format === "numbered") return line.replace(/^\d+\. /, "");
      return line.slice(prefix.length);
    }
    return marker + line;
  }).join("\n");
  const end = first.from + insert.length;
  return {
    changes: { from: first.from, to: last.to, insert },
    selection: from === to ? { anchor: Math.max(first.from, from + end - last.to) } : { anchor: first.from, head: end },
  };
}
