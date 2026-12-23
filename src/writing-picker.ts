import type { AppElements, Thought } from "./types";
import type { Visit } from "./library";

type Match = Visit & { title: string; project: string };

export function bindWritingPicker(els: AppElements, options: {
  current: () => Thought | null;
  find: (query: string) => Match[];
  visit: (match: Visit) => void;
  create: (title: string, linked: boolean) => void;
}) {
  const { writingPicker: dialog, writingQuery: input, writingResults: results,
    createWritingNote: create, linkWritingNote: link } = els;
  let highlighted = -1;
  function render() {
    highlighted = -1;
    const query = input.value.trim();
    const matches = options.find(query.toLowerCase());
    const current = options.current();
    link.hidden = !current;
    link.title = current ? "Link to " + current.title : "";
    create.disabled = link.disabled = !query;
    results.replaceChildren();
    for (const match of matches) {
      const button = document.createElement("button");
      button.type = "button";
      const title = document.createElement("strong");
      title.textContent = match.title || "Untitled";
      const project = document.createElement("span");
      project.textContent = match.project;
      button.append(title, project);
      button.onclick = () => {
        dialog.close();
        options.visit(match);
      };
      results.append(button);
    }
    if (!matches.length) results.textContent = query ? "No matches. Press Enter to create a note in Inbox." : "Type a title for your first note.";
    results.scrollTop = 0;
  }
  function open() {
    input.value = "";
    render();
    dialog.showModal();
    input.focus();
  }
  function add(linked: boolean) {
    const title = input.value.trim();
    if (!title) return;
    dialog.close();
    options.create(title, linked);
  }
  input.oninput = render;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
      return;
    }
    const rows = results.querySelectorAll("button");
    if (event.key === "Enter") {
      event.preventDefault();
      if (rows.length) rows[Math.max(0, highlighted)].click();
      else add(false);
    } else if (rows.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      highlighted = highlighted === -1 && step === -1 ? rows.length - 1 : (highlighted + step + rows.length) % rows.length;
      rows.forEach((row, i) => row.classList.toggle("highlight", i === highlighted));
      rows[highlighted].scrollIntoView({block: "nearest"});
    }
  };
  create.onclick = () => add(false);
  link.onclick = () => add(true);
  els.findWritingNote.onclick = open;
  return open;
}
