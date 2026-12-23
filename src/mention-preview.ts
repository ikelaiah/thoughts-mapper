import type { Thought } from "./types";

export function mentionPreview(host: HTMLElement, thoughts: () => Thought[], navigate: (id: string) => void) {
  const card = document.createElement("aside");
  card.className = "mention-preview";
  card.hidden = true;
  card.setAttribute("aria-label", "Linked thought preview");
  const title = document.createElement("strong");
  const excerpt = document.createElement("p");
  const open = document.createElement("button");
  open.type = "button";
  open.textContent = "Open thought →";
  card.append(title, excerpt, open);
  document.body.append(card);
  let timer = 0;
  let held: HTMLElement | null = null;
  let returnFocus: HTMLElement | null = null;

  function hide() {
    clearTimeout(timer);
    card.hidden = true;
    held = null;
  }
  function show(thought: Thought, bounds: DOMRect | { left: number; top: number; bottom: number }, keyboard = false) {
    clearTimeout(timer);
    title.textContent = thought.title;
    excerpt.textContent = thought.note.slice(0, 400).replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/^#+\s+/gm, "").trim() || "No notes yet";
    open.onclick = () => { hide(); navigate(thought.id); };
    card.hidden = false;
    const x = Math.min(bounds.left, innerWidth - card.offsetWidth - 12);
    const y = bounds.bottom + card.offsetHeight + 16 > innerHeight
      ? bounds.top - card.offsetHeight - 8 : bounds.bottom + 8;
    card.style.left = Math.max(12, x) + "px";
    card.style.top = Math.max(12, y) + "px";
    returnFocus = document.activeElement as HTMLElement;
    if (keyboard) open.focus({ preventScroll: true });
  }
  const link = (event: Event) => (event.target as Element).closest<HTMLElement>(".md-mention");
  function schedule(event: PointerEvent) {
    const el = link(event);
    if (!el) return;
    hide();
    timer = window.setTimeout(() => {
      const thought = thoughts().find(t => t.id === el.dataset.thought);
      if (!el.isConnected || !thought) return;
      if (event.pointerType === "touch") held = el;
      show(thought, el.getBoundingClientRect());
    }, event.pointerType === "touch" ? 450 : 280);
  }
  function leave() {
    clearTimeout(timer);
    timer = window.setTimeout(hide, 220);
  }
  host.addEventListener("pointerover", event => {
    if (event.pointerType === "mouse") schedule(event);
  });
  host.addEventListener("pointerout", event => {
    if (event.pointerType === "mouse" && link(event)) leave();
  });
  host.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") schedule(event);
  });
  host.addEventListener("pointerup", event => {
    if (event.pointerType === "touch") clearTimeout(timer);
  });
  host.addEventListener("pointercancel", hide);
  host.addEventListener("contextmenu", event => {
    if (link(event)) event.preventDefault();
  });
  host.addEventListener("mousedown", event => {
    if (held && held === link(event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  card.onpointerenter = () => clearTimeout(timer);
  card.onpointerleave = event => { if (event.pointerType === "mouse") leave(); };
  document.addEventListener("pointerdown", event => {
    if (!card.contains(event.target as Node)) hide();
  }, true);
  document.addEventListener("scroll", event => {
    if (event.target !== card) hide();
  }, true);
  document.addEventListener("keydown", event => {
    if (card.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (card.contains(document.activeElement)) returnFocus?.focus({ preventScroll: true });
      hide();
    } else if (!card.contains(document.activeElement)) hide();
  }, true);
  window.addEventListener("resize", hide);
  return { hide, show };
}
