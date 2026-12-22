import type { ColumnOptions, LinkRelation, MapSettings, NodeBox, Point, PositionMap, RowOptions, Thought, ViewState } from "./types";

export type OverlapResolutionOptions = {
  gap?: number;
  lockedIds?: Iterable<string>;
  maxIterations?: number;
};

export type FitViewOptions = {
  padding?: number;
  minScale?: number;
  maxScale?: number;
};

export function calculateFitView(
  thoughts: Thought[],
  positions: PositionMap,
  getThoughtNodeBox: (id: string) => NodeBox,
  graphRect: { width: number; height: number },
  options: FitViewOptions = {},
): ViewState | null {
  if (!thoughts.length) return null;

  const padding = options.padding ?? 115;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  thoughts.forEach((thought) => {
    const position = positions.get(thought.id) || thought;
    const box = getThoughtNodeBox(thought.id);
    minX = Math.min(minX, position.x - box.width / 2);
    maxX = Math.max(maxX, position.x + box.width / 2);
    minY = Math.min(minY, position.y - box.height / 2);
    maxY = Math.max(maxY, position.y + box.height / 2);
  });

  const width = maxX - minX + padding * 2;
  const height = maxY - minY + padding * 2;
  const scale = clamp(
    Math.min(graphRect.width / width, graphRect.height / height),
    options.minScale ?? 0.5,
    options.maxScale ?? 1.7,
  );

  return {
    scale,
    x: -((minX + maxX) / 2) * scale,
    y: -((minY + maxY) / 2) * scale,
  };
}

export function getCurvePath(from: Point, to: Point, vertical = Math.abs(to.y - from.y) >= Math.abs(to.x - from.x)): string {
  const start = `M ${from.x} ${from.y}`;
  if (from.x === to.x || from.y === to.y) return `${start} L ${to.x} ${to.y}`;
  const x = (from.x + to.x) / 2;
  const y = (from.y + to.y) / 2;
  return vertical
    ? `${start} C ${from.x} ${y}, ${to.x} ${y}, ${to.x} ${to.y}`
    : `${start} C ${x} ${from.y}, ${x} ${to.y}, ${to.x} ${to.y}`;
}

// Leave each card perpendicular to its edge, including during refocus animations.
export function routeCurve(
  from: Point,
  to: Point,
  a: NodeBox,
  b: NodeBox,
  related: boolean,
  settings: Pick<MapSettings, "lineEndpoint" | "lineThickness">,
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const spaceY = Math.abs(dy) - (a.height + b.height) / 2;
  const spaceX = Math.abs(dx) - (a.width + b.width) / 2;
  const vertical = spaceX <= 0 || (!related && spaceY > 0);
  const space = vertical ? spaceY : spaceX;
  const gap = settings.lineEndpoint === "floating" ? clamp(space / 5, 0, 10 + settings.lineThickness) : 0;
  const anchor = (point: Point, box: NodeBox, sign: number) => ({
    x: point.x + (vertical ? 0 : sign * Math.sign(dx) * (box.width / 2 + gap)),
    y: point.y + (vertical ? sign * Math.sign(dy) * (box.height / 2 + gap) : 0),
  });
  return getCurvePath(anchor(from, a, 1), anchor(to, b, -1), vertical);
}

export function getNodeBox({
  id,
  selectedId,
  thought,
  isConnected,
  depthEffects,
  mobile,
  isInboxThought,
  getKindName,
}: {
  id: string;
  selectedId: string | null;
  thought: Thought | undefined;
  isConnected: boolean;
  depthEffects: boolean;
  mobile: boolean;
  isInboxThought: (id: string) => boolean;
  getKindName: (id: string) => string;
}): NodeBox {
  const isActive = depthEffects && id === selectedId;
  const isNear = depthEffects && isConnected;
  const scale = depthEffects
    ? mobile ? (isActive ? 1.04 : isNear ? 0.94 : 0.86) : isActive ? 1.08 : isNear ? 0.98 : 0.88
    : 1;
  const baseWidth = getContentNodeWidth(thought, {
    min: depthEffects
      ? mobile ? (isActive ? 128 : isNear ? 105 : 100) : isActive ? 164 : isNear ? 142 : 124
      : mobile ? 126 : 142,
    max: depthEffects
      ? mobile ? (isActive ? 210 : isNear ? 184 : 160) : isActive ? 228 : isNear ? 210 : 184
      : mobile ? 184 : 210,
    titleLimit: depthEffects ? isActive ? 24 : isNear ? 18 : 15 : 18,
    isInboxThought,
    getKindName,
  });
  const baseHeight = depthEffects
    ? mobile ? (isActive ? 72 : isNear ? 68 : 58) : isActive ? 78 : isNear ? 72 : 62
    : mobile ? 58 : 62;
  const hitBaseWidth = mobile ? Math.max(baseWidth + 28, 72 / scale) : baseWidth;
  const hitBaseHeight = mobile ? Math.max(baseHeight + 22, 56 / scale) : baseHeight;
  return {
    baseWidth,
    baseHeight,
    hitBaseWidth,
    hitBaseHeight,
    width: baseWidth * scale,
    height: baseHeight * scale,
    scale,
  };
}

function getContentNodeWidth(
  thought: Thought | undefined,
  {
    min,
    max,
    titleLimit,
    isInboxThought,
    getKindName,
  }: {
    min: number;
    max: number;
    titleLimit: number;
    isInboxThought: (id: string) => boolean;
    getKindName: (id: string) => string;
  },
): number {
  if (!thought) return min;
  const title = trimLabel(thought.title, titleLimit);
  const kind = isInboxThought(thought.id) ? "inbox" : getKindName(thought.kind);
  const titleWidth = estimateNodeTitleWidth(title);
  const kindWidth = kind.length * 6.3;
  return Math.round(clamp(Math.max(titleWidth, kindWidth) + 34, min, max));
}

function estimateNodeTitleWidth(title: string): number {
  return String(title || "").length * 8.4;
}

export function getTrimmedLinkEndpoints(
  from: Point,
  to: Point,
  fromBox: NodeBox,
  toBox: NodeBox,
  settings: Pick<MapSettings, "lineEndpoint" | "lineThickness">,
): { from: Point; to: Point } {
  const baseFrom = trimPointToBox(from, to, fromBox, settings, 0);
  const baseTo = trimPointToBox(to, from, toBox, settings, 0);
  if (settings.lineEndpoint === "touching") {
    return { from: baseFrom, to: baseTo };
  }

  const dx = baseTo.x - baseFrom.x;
  const dy = baseTo.y - baseFrom.y;
  const length = Math.hypot(dx, dy);
  if (length <= 1) {
    return getMinimalLinkEndpoints(from, to, settings);
  }

  const floatingGap = clamp(10 + settings.lineThickness * 1.25, 11, 16);
  const gapPerSide = Math.min(floatingGap, length * 0.18);
  const unitX = dx / length;
  const unitY = dy / length;
  return {
    from: {
      x: baseFrom.x + unitX * gapPerSide,
      y: baseFrom.y + unitY * gapPerSide,
    },
    to: {
      x: baseTo.x - unitX * gapPerSide,
      y: baseTo.y - unitY * gapPerSide,
    },
  };
}

function getMinimalLinkEndpoints(from: Point, to: Point, settings: Pick<MapSettings, "lineEndpoint">): { from: Point; to: Point } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const unitX = dx / length;
  const unitY = dy / length;
  const size = settings.lineEndpoint === "floating" ? 22 : 12;
  const center = {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
  };
  return {
    from: { x: center.x - unitX * size * 0.5, y: center.y - unitY * size * 0.5 },
    to: { x: center.x + unitX * size * 0.5, y: center.y + unitY * size * 0.5 },
  };
}

function trimPointToBox(
  center: Point,
  target: Point,
  box: NodeBox,
  settings: Pick<MapSettings, "lineEndpoint" | "lineThickness">,
  extraGap = 0,
): Point {
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  if (dx === 0 && dy === 0) return center;
  const edgeInset = settings.lineEndpoint === "touching" ? -0.5 : settings.lineThickness;
  const halfWidth = box.width / 2 + edgeInset + extraGap;
  const halfHeight = box.height / 2 + edgeInset + extraGap;
  const scale = Math.min(Math.abs(halfWidth / dx) || Infinity, Math.abs(halfHeight / dy) || Infinity);
  return {
    x: center.x + dx * scale,
    y: center.y + dy * scale,
  };
}

// Interpolate in screen space. With changing zoom, linear world coordinates
// would make even a stationary card drift across the canvas between frames.
export function cameraPositionProgress(startScale: number, endScale: number, progress: number) {
  const scale = interpolate(startScale, endScale, progress);
  return scale > 0 ? progress * endScale / scale : progress;
}

export function interpolatePositions(thoughts: Thought[], fromPositions: PositionMap, toPositions: PositionMap, progress: number): PositionMap {
  const positions: PositionMap = new Map();
  thoughts.forEach((thought) => {
    const from = fromPositions.get(thought.id) || thought;
    const to = toPositions.get(thought.id) || thought;
    positions.set(thought.id, {
      x: interpolate(from.x, to.x, progress),
      y: interpolate(from.y, to.y, progress),
    });
  });
  return positions;
}

export function arrangeHorizontalThoughtRow(
  positions: PositionMap,
  thoughts: Thought[],
  centerX: number,
  y: number,
  getThoughtNodeBox: (id: string) => NodeBox,
  options: RowOptions = {},
): void {
  if (!thoughts.length) return;
  const gap = options.gap ?? 34;
  const ordered = [...thoughts].sort((a, b) => a.x - b.x || a.title.localeCompare(b.title));
  const widths = ordered.map((thought) => getThoughtNodeBox(thought.id).width);
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(ordered.length - 1, 0);
  let cursor = centerX - totalWidth / 2;
  ordered.forEach((thought, index) => {
    const width = widths[index];
    positions.set(thought.id, { x: cursor + width / 2, y });
    cursor += width + gap;
  });
}

export function arrangeVerticalThoughtColumn(
  positions: PositionMap,
  thoughts: Thought[],
  edgeX: number,
  centerY: number,
  getThoughtNodeBox: (id: string) => NodeBox,
  options: ColumnOptions = {},
): void {
  if (!thoughts.length) return;
  const gap = options.gap ?? 34;
  const side = options.side || "left";
  const ordered = [...thoughts].sort((a, b) => a.y - b.y || a.title.localeCompare(b.title));
  const boxes = ordered.map((thought) => getThoughtNodeBox(thought.id));
  const totalHeight = boxes.reduce((sum, box) => sum + box.height, 0) + gap * Math.max(ordered.length - 1, 0);
  let cursor = centerY - totalHeight / 2;
  ordered.forEach((thought, index) => {
    const box = boxes[index];
    const x = side === "left" ? edgeX - box.width / 2 : edgeX + box.width / 2;
    positions.set(thought.id, { x, y: cursor + box.height / 2 });
    cursor += box.height + gap;
  });
}

export function resolveThoughtOverlaps(
  positions: PositionMap,
  thoughts: Thought[],
  getThoughtNodeBox: (id: string) => NodeBox,
  options: OverlapResolutionOptions = {},
): void {
  if (thoughts.length < 2) return;

  const gap = Math.max(0, options.gap ?? 24);
  const maxIterations = Math.max(1, options.maxIterations ?? 120);
  const lockedIds = new Set(options.lockedIds || []);
  const ordered = [...new Map(thoughts.map((thought) => [thought.id, thought])).values()]
    .filter((thought) => positions.has(thought.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const boxes = new Map(ordered.map((thought) => [thought.id, getThoughtNodeBox(thought.id)]));
  const epsilon = 0.01;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let collisionCount = 0;

    for (let firstIndex = 0; firstIndex < ordered.length - 1; firstIndex += 1) {
      const first = ordered[firstIndex];
      const firstBox = boxes.get(first.id);
      if (!firstBox) continue;

      for (let secondIndex = firstIndex + 1; secondIndex < ordered.length; secondIndex += 1) {
        const second = ordered[secondIndex];
        const secondBox = boxes.get(second.id);
        const firstPosition = positions.get(first.id);
        const secondPosition = positions.get(second.id);
        if (!secondBox || !firstPosition || !secondPosition) continue;

        const deltaX = secondPosition.x - firstPosition.x;
        const deltaY = secondPosition.y - firstPosition.y;
        const overlapX = (firstBox.width + secondBox.width) / 2 + gap - Math.abs(deltaX);
        const overlapY = (firstBox.height + secondBox.height) / 2 + gap - Math.abs(deltaY);
        if (overlapX <= epsilon || overlapY <= epsilon) continue;
        if (lockedIds.has(first.id) && lockedIds.has(second.id)) continue;

        collisionCount += 1;
        if (overlapX <= overlapY) {
          separateOverlappingPair(
            firstPosition,
            secondPosition,
            "x",
            overlapX + epsilon,
            getSeparationDirection(deltaX, first.id, second.id),
            lockedIds.has(first.id),
            lockedIds.has(second.id),
          );
        } else {
          separateOverlappingPair(
            firstPosition,
            secondPosition,
            "y",
            overlapY + epsilon,
            getSeparationDirection(deltaY, first.id, second.id),
            lockedIds.has(first.id),
            lockedIds.has(second.id),
          );
        }
      }
    }

    if (!collisionCount) break;
  }
}

function separateOverlappingPair(
  first: Point,
  second: Point,
  axis: "x" | "y",
  distance: number,
  direction: number,
  firstLocked: boolean,
  secondLocked: boolean,
): void {
  if (firstLocked) {
    second[axis] += distance * direction;
    return;
  }
  if (secondLocked) {
    first[axis] -= distance * direction;
    return;
  }

  const halfDistance = distance / 2;
  first[axis] -= halfDistance * direction;
  second[axis] += halfDistance * direction;
}

function getSeparationDirection(delta: number, firstId: string, secondId: string): number {
  if (Math.abs(delta) > 0.001) return delta > 0 ? 1 : -1;
  return firstId.localeCompare(secondId) <= 0 ? 1 : -1;
}

export function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

export function easeOutCubic(value: number): number {
  return 1 - Math.pow(1 - value, 3);
}

function trimLabel(label: string, length: number): string {
  return label.length > length ? `${label.slice(0, length - 1)}...` : label;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// Preserve the user's zoom and pan while following a chain of notes.
// Only move the camera far enough to reveal an off-screen selection.
export function revealCard(view: ViewState, point: Point, box: NodeBox, viewport: { width: number; height: number }, top = 78): ViewState {
  const pan = (offset: number, position: number, size: number, extent: number, margin: number, start = margin) => {
    const screen = offset + position * view.scale;
    const space = (extent - size * view.scale) / 2;
    return offset + (clamp(screen, Math.min(0, start - space), Math.max(0, space - margin)) - screen);
  };
  return {
    scale: view.scale,
    x: pan(view.x, point.x, box.width, viewport.width, 12),
    y: pan(view.y, point.y, box.height, viewport.height, 78, top),
  };
}

export type CardBounds = Point & { width: number; height: number };

// A line through an intervening card looks like two links. Route aligned
// endpoints along a clear side of the row or column when one is available.
export function bypassCard(a: CardBounds, b: CardBounds, cards: CardBounds[], gap: number, routes: CardBounds[] = []) {
  const vertical = Math.abs(a.x - b.x) < 20;
  if (!vertical && Math.abs(a.y - b.y) >= 20) return null;
  const axis = vertical ? "y" : "x";
  const cross = vertical ? "x" : "y";
  const size = vertical ? "width" : "height";
  const length = vertical ? "height" : "width";
  const [start, end] = a[axis] < b[axis] ? [a,b] : [b,a];
  if (end[axis] - start[axis] < (start[length] + end[length]) / 2 + 65) return null;
  const middle = (a[cross] + b[cross]) / 2;
  const blocked = cards.filter(card => card !== a && card !== b &&
    card[axis] > start[axis] && card[axis] < end[axis] &&
    Math.abs(card[cross] - middle) < card[size] / 2 + 4);
  if (!blocked.length) return null;

  const point = (x: number, y: number) => vertical ? { x, y } : { x:y, y:x };
  const pair = (x: number, y: number) => {
    const p = point(x, y);
    return p.x + " " + p.y;
  };
  for (const side of [1,-1]) {
    const edge = (card: CardBounds) => card[cross] + side * card[size] / 2;
    const lane = side * Math.max(...[a,b,...blocked].map(card => side * edge(card))) + side * 28;
    const occupied = cards.concat(routes).some(card => card !== a && card !== b &&
      card[axis] + card[length]/2 >= start[axis] && card[axis] - card[length]/2 <= end[axis] &&
      Math.abs(card[cross] - lane) < card[size]/2 + 4);
    if (occupied) continue;
    const top = start[axis], bottom = end[axis];
    const bend = lane - side * 14;
    const path = [
      "M",pair(edge(start) + side * gap,top),
      "L",pair(bend,top),"Q",pair(lane,top),pair(lane,top + 14),
      "L",pair(lane,bottom - 14),"Q",pair(lane,bottom),pair(bend,bottom),
      "L",pair(edge(end) + side * gap,bottom),
    ].join(" ");
    const label = point(lane, (top + bottom)/2);
    const track = { ...label, width: vertical ? 12 : bottom - top, height: vertical ? bottom - top : 12 };
    return { path, label, track };
  }
  return null;
}
