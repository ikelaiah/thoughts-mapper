import type { AppElements, Link, LinkRelation, ProjectState, Thought } from "./types";
import { passageRange, type NoteMatch } from "./library";
import { excerpt, highlight } from "./search";
import { makeId } from "./utils";

function neighbors(anchor: string, links: Link[]) {
  const ids = new Set<string>();
  for (const link of links) {
    if (link.from === anchor) ids.add(link.to);
    if (link.to === anchor) ids.add(link.from);
  }
  return ids;
}

// A batch only adds connections. Never repurpose an existing named or reversed link.
export function planConnections(state: ProjectState, anchor: string, ids: Iterable<string>, relation: LinkRelation) {
  const thoughts = new Map(state.thoughts.map(t => [t.id, t]));
  const blocked = neighbors(anchor, state.links);
  const additions: { target: Thought; link: Link }[] = [];
  if (!thoughts.has(anchor)) return additions;
  for (const id of ids) {
    const target = thoughts.get(id);
    if (!target || anchor === id || blocked.has(id)) continue;
    blocked.add(id);
    additions.push({ target, link: {
      id: makeId("l"),
      from: relation === "child-of" ? id : anchor,
      to: relation === "child-of" ? anchor : id,
      type: relation === "related" ? "related" : "parent",
    } });
  }
  return additions;
}

export function openConnections(els: AppElements, anchor: Thought, links: Link[],
  search: (query: string) => NoteMatch[], apply: (ids: Iterable<string>, relation: LinkRelation) => void) {
  const { connectDialog: dialog, connectQuery: input, connectChoices: list, connectPicked: picks,
    connectDirection: direction, connectApply: submit, connectStatus: status } = els;
  const linked = neighbors(anchor.id, links);
  const selected = new Map<string, Thought>();
  let relation: LinkRelation = "related";
  let matches: NoteMatch[] = [];
  let cursor = -1;
  let available = 0;
  const rows: HTMLButtonElement[] = [];
  const more = document.createElement("button");
  more.type = "button";
  more.textContent = "Show more";
  more.onclick = () => append();
  els.connectAnchor.textContent = anchor.title;
  els.connectAnchor.title = anchor.title;
  input.value = "";

  function choose(next: LinkRelation) {
    relation = next;
    for (const button of direction.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.relation === relation));
    }
  }
  direction.onclick = event => {
    const button = (event.target as Element).closest("button");
    if (button) choose(button.dataset.relation as LinkRelation);
  };
  choose("related");

  function update() {
    const count = selected.size;
    submit.disabled = !count;
    submit.textContent = count ? "Link " + count + (count === 1 ? " thought" : " thoughts") : "Link thoughts";
    status.textContent = cursor < 0 ? available + " available" :
      matches[cursor].thought.title + (selected.has(matches[cursor].thought.id) ? " selected" : "");
    picks.replaceChildren();
    for (const thought of selected.values()) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = thought.title + " ×";
      chip.setAttribute("aria-label", "Remove " + thought.title + " from selection");
      chip.onclick = () => {
        selected.delete(thought.id);
        update();
        input.focus();
      };
      picks.append(chip);
    }
    rows.forEach((row, i) => {
      if (!row.disabled) row.setAttribute("aria-pressed", String(selected.has(matches[i].thought.id)));
    });
  }

  function toggle(thought: Thought) {
    if (!selected.delete(thought.id)) selected.set(thought.id, thought);
    update();
    picks.scrollTop = picks.scrollHeight;
  }

  function append() {
    more.remove();
    const end = Math.min(matches.length, rows.length + 40);
    while (rows.length < end) {
      const match = matches[rows.length];
      const { thought, terms, kind, inbox } = match;
      const row = document.createElement("button");
      row.type = "button";
      row.className = "connect-row";
      row.disabled = linked.has(thought.id);
      const name = document.createElement("strong");
      highlight(name, thought.title, terms);
      const info = document.createElement("small");
      const body = thought.note && excerpt(thought.note, passageRange(match));
      highlight(info, [inbox ? "Inbox" : kind, ...thought.tags.map(t => "#" + t), body].filter(Boolean).join(" · "), terms);
      row.append(name, info);
      if (row.disabled) {
        const label = document.createElement("span");
        label.textContent = "Linked";
        row.append(label);
      } else row.setAttribute("aria-pressed", String(selected.has(thought.id)));
      row.onclick = () => toggle(thought);
      rows.push(row);
      list.append(row);
    }
    if (rows.length < matches.length) list.append(more);
  }

  function render() {
    const found = search(input.value.trim()).filter(m => m.thought.id !== anchor.id);
    const candidates = found.filter(m => !linked.has(m.thought.id));
    available = candidates.length;
    matches = candidates.concat(found.filter(m => linked.has(m.thought.id)));
    cursor = -1;
    rows.length = 0;
    list.replaceChildren();
    append();
    if (!matches.length) list.textContent = input.value.trim()
      ? "No matching thoughts in this project." : "Create another thought in this project to link it here.";
    list.scrollTop = 0;
    update();
  }

  input.oninput = render;
  input.onkeydown = event => {
    if (event.isComposing || event.ctrlKey || event.metaKey) return;
    const down = event.key === "ArrowDown";
    if (event.key === "Enter") {
      event.preventDefault();
      if (available) toggle(matches[Math.max(0, cursor)].thought);
    } else if (available && (down || event.key === "ArrowUp")) {
      event.preventDefault();
      rows[cursor]?.classList.remove("highlight");
      if (down && cursor === rows.length - 1 && rows.length < available) append();
      const limit = Math.min(available, rows.length);
      cursor = cursor < 0 && !down ? limit - 1 : (cursor + (down ? 1 : -1)) % limit;
      rows[cursor].classList.add("highlight");
      rows[cursor].scrollIntoView({block: "nearest"});
      status.textContent = matches[cursor].thought.title;
    }
  };
  dialog.onkeydown = event => {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      submit.click();
    }
  };
  submit.onclick = () => {
    if (!selected.size) return;
    dialog.close();
    apply(selected.keys(), relation);
  };
  render();
  dialog.showModal();
}
