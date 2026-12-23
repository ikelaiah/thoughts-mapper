import type { AppElements, Thought } from "./types";
import type { SavedView, MapScope } from "./saved-views";

function describe(scope: MapScope, scale: number) {
  const depth = scope.depth ?? "all";
  const mode = !scope.calmMode ? "Whole map" : scope.directOnly ? "Direct links"
    : depth === "all" ? "All levels" : depth === 1 ? "1 level" : depth + " levels";
  return mode + " · " + Math.round(scale * 100) + "%";
}

function button(label: string, action: () => void) {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = label;
  el.onclick = action;
  return el;
}

type ViewActions = {
  current: SavedView | null;
  placed: Set<string>;
  change: (views: SavedView[]) => void;
  open: (view: SavedView) => void;
  resolve: (id: string) => Thought | null;
};

export function openViewPicker(els: AppElements, project: string, saved: SavedView[], actions: ViewActions) {
  const { viewPicker, viewForm, viewProject, viewSummary, viewName, viewSave, viewList, viewFeedback } = els;
  const { current: here, resolve, placed } = actions;
  let views = saved;
  const title = (view: SavedView) => {
    const thought = resolve(view.selectedId);
    if (!thought) return "Thought removed · Edit to replace";
    if (!placed.has(view.selectedId)) return "Thought in Inbox · Place it on the map";
    const selection = thought.title;
    if (!view.pinnedId || view.pinnedId === view.selectedId) return selection;
    return (resolve(view.pinnedId)?.title || "Pin removed") + " → " + selection;
  };
  viewProject.textContent = project;
  viewSummary.textContent = here
    ? (here.pinnedId ? "Investigate · " : "") + describe(here.scope, here.camera.scale)
    : "Select a card on the map to save a view.";
  viewFeedback.textContent = "";
  viewName.value = here ? title(here).slice(0, 80) : "";
  viewName.parentElement.hidden = !here;
  viewForm.querySelector("label").hidden = !here;
  viewName.oninput = () => { viewSave.disabled = !viewName.value.trim(); };
  viewSave.disabled = !here;

  function commit(next: SavedView[], message: string, index: number) {
    views = next;
    actions.change(views);
    viewFeedback.textContent = message;
    render();
    const row = viewList.children[index];
    const target = row?.querySelector<HTMLButtonElement>("button:enabled");
    (target || (here ? viewName : viewPicker.querySelector("header button") as HTMLButtonElement)).focus();
  }

  function edit(row: HTMLElement, view: SavedView, index: number) {
    const form = document.createElement("form");
    form.className = "edit-view";
    const field = document.createElement("input");
    field.value = view.name;
    field.required = true;
    field.maxLength = 80;
    field.setAttribute("aria-label", "Rename view");
    const cancel = button("Cancel", () => {
      render();
      viewList.children[index].querySelector<HTMLButtonElement>(".view-edit").focus();
    });
    const remove = button("Remove", () => {
      const text = document.createElement("span");
      text.textContent = "Remove this view? Your notes and links will stay.";
      const confirm = button("Remove view", () => {
        commit(views.filter(v => v !== view), "View removed", Math.max(0, index - 1));
      });
      confirm.className = "remove-view";
      form.replaceChildren(text, cancel, confirm);
      cancel.focus();
    });
    remove.className = "remove-view";
    const update = document.createElement("input");
    update.type = "checkbox";
    const label = document.createElement("label");
    label.append(update, " Replace with the current map view");
    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "Save";
    save.className = "view-submit";
    field.oninput = () => { save.disabled = !field.value.trim(); };
    form.onsubmit = event => {
      event.preventDefault();
      const name = field.value.trim();
      if (!name) return;
      const replacement = { ...(update.checked ? here : view), name };
      commit(views.map(v => v === view ? replacement : v), "View updated", index);
    };
    form.append(field);
    if (here) form.append(label);
    form.append(remove, cancel, save);
    row.replaceChildren(form);
    field.select();
  }

  function render() {
    viewList.replaceChildren();
    if (!views.length) {
      const hint = document.createElement("p");
      hint.textContent = "Return to the same branches, zoom and investigation pin. Your notes and connections stay up to date.";
      viewList.append(hint);
      return;
    }
    views.forEach((view, index) => {
      const row = document.createElement("div");
      row.className = "view-row";
      const open = button("", () => {
        viewPicker.close();
        actions.open(view);
      });
      open.className = "view-open";
      open.disabled = !placed.has(view.selectedId);
      const name = document.createElement("strong");
      name.textContent = view.name;
      const info = document.createElement("small");
      info.textContent = title(view) + " · " + describe(view.scope, view.camera.scale);
      const icon = document.createElement("span");
      icon.className = view.pinnedId ? "view-pin" : "view-mark";
      icon.setAttribute("aria-hidden", "true");
      open.append(icon, name, info);
      open.title = info.textContent;
      const manage = button("Edit", () => {
        if (viewList.querySelector(".edit-view")) render();
        edit(viewList.children[index] as HTMLElement, view, index);
      });
      manage.className = "view-edit";
      manage.setAttribute("aria-label", "Edit " + view.name);
      row.append(open, manage);
      viewList.append(row);
    });
  }

  viewForm.onsubmit = event => {
    event.preventDefault();
    const name = viewName.value.trim();
    if (!name || !here) return;
    commit([{ ...here, name }, ...views], "Saved " + name, 0);
    viewName.value = "";
    viewSave.disabled = true;
  };
  render();
  viewPicker.showModal();
  viewPicker.scrollTop = 0;
  if (here && !window.matchMedia("(pointer: coarse)").matches) viewName.select();
}
