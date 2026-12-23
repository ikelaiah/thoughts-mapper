import type { MapSettings, Point, ProjectState, ViewState } from "./types";
import type { Exploration } from "./map-exploration";
import { clone } from "./utils";

export type MapScope = Pick<MapSettings, "calmMode" | "depth" | "directOnly" | "exploration">;
export type SavedView = {
  name: string;
  selectedId: string;
  pinnedId?: string;
  anchor?: string;
  scope: MapScope;
  camera: ViewState;
  width: number;
  height: number;
};

type Size = { width: number; height: number };

export function mapScope({ calmMode, depth, directOnly, exploration }: MapScope): MapScope {
  return { calmMode, depth, directOnly, exploration: exploration && clone(exploration) };
}

// Keep the selected card at the same point within the viewport even when
// automatic layout moves it after a note is added or the screen changes.
export function captureView(name: string, state: ProjectState, pinned: string | null,
  anchor: string | null, position: Point, size: Size): SavedView {
  const { x, y, scale } = state.view;
  return {
    name: name.trim().slice(0, 80),
    selectedId: state.selectedId,
    ...(pinned ? { pinnedId: pinned } : {}),
    ...(anchor ? { anchor } : {}),
    scope: mapScope(state.settings),
    camera: { x: x + position.x * scale, y: y + position.y * scale, scale },
    width: size.width, height: size.height,
  };
}

export function viewCamera(saved: SavedView, position: Point, size: Size): ViewState {
  const { x, y, scale } = saved.camera;
  return {
    x: x * (size.width / saved.width) - position.x * scale,
    y: y * (size.height / saved.height) - position.y * scale,
    scale,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function readExploration(value: unknown, ids: Set<string>): Exploration | undefined {
  if (!isRecord(value) || typeof value.root !== "string" || !ids.has(value.root)) return;
  const valid = (items: unknown) => Array.isArray(items)
    ? [...new Set(items.filter(id => typeof id === "string" && ids.has(id)))] : [];
  return {
    root: value.root,
    ...(typeof value.layoutRoot === "string" && ids.has(value.layoutRoot) ? { layoutRoot: value.layoutRoot } : {}),
    expanded: valid(value.expanded),
    collapsed: valid(value.collapsed),
  };
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

// Keep a named view if a target disappears. The user can repoint it to
// another card, or recover the original thought with Undo.
export function readSavedViews(value: unknown, ids: Set<string>): SavedView[] {
  if (!Array.isArray(value)) return [];
  const views: SavedView[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.name !== "string" || !item.name.trim() ||
        typeof item.selectedId !== "string" || !item.selectedId) continue;
    const { camera, scope, width, height } = item;
    if (!isRecord(camera) || !isRecord(scope) || !finite(width) || width < 1 || !finite(height) || height < 1) continue;
    const { x, y, scale } = camera;
    if (!finite(x) || !finite(y) || !finite(scale) || scale <= 0 || scale > 2.1) continue;
    const { depth } = scope;
    views.push({
      name: item.name.trim().slice(0, 80),
      selectedId: item.selectedId,
      ...(typeof item.pinnedId === "string" && item.pinnedId ? { pinnedId: item.pinnedId } : {}),
      ...(typeof item.anchor === "string" && ids.has(item.anchor) ? { anchor: item.anchor } : {}),
      scope: {
        calmMode: scope.calmMode !== false,
        ...(scope.directOnly === true ? { directOnly: true } : {}),
        ...(depth === 1 || depth === 2 || depth === 3 || depth === "all" ? { depth } : {}),
        exploration: readExploration(scope.exploration, ids),
      },
      camera: { x, y, scale }, width, height,
    });
  }
  return views;
}
