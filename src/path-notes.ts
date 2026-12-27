import type { Route } from "./investigation";
import type { Thought } from "./types";
import { renderMarkdown } from "./markdown";

type Step = { title: string; note: string; connection: string };

export function pathNotes(route: Route, thoughts: Pick<Thought, "id" | "title" | "note">[]): Step[] {
  const byId = new Map(thoughts.map(t => [t.id, t]));
  return route.ids.map((id, index) => {
    const thought = byId.get(id);
    const link = route.links[index - 1];
    let connection = "";
    if (link) {
      const arrow = link.type === "related" ? "↔" : link.to === id ? "→" : "←";
      connection = arrow + " " + (link.name || (link.type === "related" ? "Related" :
        link.to === id ? "Child" : "Parent"));
    }
    return { title: thought?.title || "Untitled", note: thought?.note || "", connection };
  });
}

// Escape generated labels only. Preserve each author's original Markdown.
export function pathMarkdown(steps: Step[]): string {
  const label = (text: string) => text.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]<>#|~&]/g, "\\$&");
  const lines = ["# Investigation notes"];
  steps.forEach(({ title, note, connection }, i) => {
    if (connection) lines.push("> " + label(connection));
    lines.push("## " + (i + 1) + ". " + label(title));
    if (note) lines.push(note);
  });
  return lines.join("\n\n") + "\n";
}

export function renderPathNotes(container: HTMLElement, steps: Step[]) {
  const fragment = document.createDocumentFragment();
  steps.forEach(({ title, note, connection }, i) => {
    const article = document.createElement("article");
    const caption = document.createElement("small");
    caption.textContent = (i + 1) + " / " + steps.length + "   " + (connection || "Pinned");
    const heading = document.createElement("h3");
    heading.textContent = title;
    const body = document.createElement("div");
    body.className = "path-body";
    if (note.trim()) body.innerHTML = renderMarkdown(note);
    else {
      body.classList.add("empty");
      body.textContent = "No notes yet.";
    }
    article.append(caption, heading, body);
    fragment.append(article);
  });
  container.replaceChildren(fragment);
}
