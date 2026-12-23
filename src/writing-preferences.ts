const key = "thoughts-mapper:writing";
const fonts = { serif: "var(--book)", sans: "var(--sans)", mono: "var(--mono)" };
const widths = { compact: 552, regular: 716, wide: 904 };

export function writingPreferences(input: unknown) {
  const data = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const family = data.family === "sans" || data.family === "mono" ? data.family : "serif";
  const width = data.width === "compact" || data.width === "wide" ? data.width : "regular";
  const size = typeof data.size === "number" && Number.isInteger(data.size) &&
    data.size >= 16 && data.size <= 26 ? data.size : 19;
  return { family, width, size };
}

export function bindWritingPreferences(measure: () => void) {
  const form = document.querySelector<HTMLFormElement>("#writingPreferences");
  const family = form.querySelector<HTMLSelectElement>("[name=family]");
  const width = form.querySelector<HTMLSelectElement>("[name=width]");
  const size = form.querySelector<HTMLInputElement>("[name=size]");
  const output = form.querySelector("output");

  function apply(value: unknown, persist = false) {
    const prefs = writingPreferences(value);
    family.value = prefs.family;
    width.value = prefs.width;
    size.value = String(prefs.size);
    output.value = prefs.size + " px";
    const style = document.body.style;
    style.setProperty("--writing-font", fonts[prefs.family]);
    style.setProperty("--writing-size", prefs.size + "px");
    style.setProperty("--reading-width", widths[prefs.width] + "px");
    measure();
    if (persist) {
      try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Session only */ }
    }
  }
  let stored: unknown;
  try { stored = JSON.parse(localStorage.getItem(key)); } catch { /* Use defaults */ }
  apply(stored);
  form.oninput = () => apply({ family: family.value, width: width.value, size: size.valueAsNumber }, true);
  form.onreset = event => {
    event.preventDefault();
    apply(null, true);
  };
  form.onkeydown = event => {
    if (event.key === "Escape") event.stopPropagation();
  };
}
