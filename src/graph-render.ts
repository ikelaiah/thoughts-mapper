import { kindPath } from "./kind-icon";
import { NODE_CREATE_HANDLE_GAP } from "./constants";
import { type CardBounds, bypassCard, getCurvePath, getTrimmedLinkEndpoints, routeCurve } from "./graph-layout";
import type { AppElements, CreateHandlePreview, GraphDepthStyle, GraphEffects, Link, NodeBox, PositionMap, ProjectState, SvgAttrs, Thought } from "./types";

type RenderItem = {
  element: SVGElement;
  priority: number;
};

export type LinkGroupPresentationOptions = {
  useCalmDepthStyles: boolean;
  isActiveLink: boolean;
  isSelectedLink: boolean;
  isPreviewLink: boolean;
  isAppearing: boolean;
  isLeaving: boolean;
  isFocusLink: boolean;
  hasSelectedThought: boolean;
  depthOpacity?: number;
};

export function getLinkGroupPresentation(options: LinkGroupPresentationOptions): { className: string; opacity: number } {
  const {
    useCalmDepthStyles,
    isActiveLink,
    isSelectedLink,
    isPreviewLink,
    isAppearing,
    isLeaving,
    isFocusLink,
    hasSelectedThought,
    depthOpacity,
  } = options;
  const classes = ["link-group"];
  if (isActiveLink) classes.push("active");
  if (isSelectedLink) classes.push("selected");
  if (useCalmDepthStyles && isPreviewLink) classes.push("preview");
  if (isAppearing) classes.push("appearing");
  if (isLeaving) classes.push("leaving");
  if (useCalmDepthStyles && isFocusLink && !isActiveLink) classes.push("context");
  if (useCalmDepthStyles && hasSelectedThought && !isFocusLink && !isSelectedLink && !isLeaving) classes.push("dimmed");

  const canUseDepthOpacity =
    useCalmDepthStyles &&
    depthOpacity !== undefined &&
    !isActiveLink &&
    !isSelectedLink &&
    !isPreviewLink &&
    !isLeaving;
  return {
    className: classes.join(" "),
    opacity: canUseDepthOpacity ? depthOpacity : 1,
  };
}

export type GraphRenderContext = {
  highlightsOnly: boolean;
  state: ProjectState;
  els: Pick<AppElements, "linksLayer" | "nodesLayer">;
  graphEffects: GraphEffects;
  createHandlePreview: CreateHandlePreview | null;
  hoverThoughtId: string | null;
  selectedLinkId: string | null;
  getVisualPositions: () => PositionMap;
  getGraphFocusId: () => string | null;
  getDirectFocusFamilyIds: (id: string | null) => string[];
  getSecondaryFocusFamilyIds: (id: string | null) => string[];
  getFocusFamilyIds: (id: string | null) => string[];
  getCalmDepthStyles: (id: string | null) => Map<string, GraphDepthStyle>;
  getPreviewFamilyIds: (id: string | null) => string[];
  getGraphRenderThoughts: () => Thought[];
  getGraphRenderNodeBox: (id: string) => NodeBox;
  getLinkDirectionText: (link: Link) => string;
  getKindName: (id: string) => string;
  getKindColor: (id: string) => string;
  isCalmMode: () => boolean;
  isMobileLayout: () => boolean;
  isInboxThought: (id: string) => boolean;
  svg: (tag: string, attrs?: SvgAttrs, text?: string) => SVGElement;
};

// Measure in local SVG units so zooming never changes the text of a card.
let textContext: CanvasRenderingContext2D;
function fitLabel(value: string, width: number, size: number, weight: number) {
  textContext ??= document.createElement("canvas").getContext("2d");
  textContext.font = `${weight} ${size}px "DM Sans", "Segoe UI", Arial, sans-serif`;
  const measure = (text: string) => textContext.measureText(text).width;
  if (measure(value) <= width) return value;
  const chars = Array.from(value);
  let low = 0;
  let high = chars.length;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (measure(chars.slice(0, mid).join("") + "…") <= width) low = mid;
    else high = mid;
  }
  return chars.slice(0, low).join("") + "…";
}

function cardTitle(title: string, width: number, size: number) {
  const first = fitLabel(title, width, size, 680);
  if (title === first) return [title];
  const prefix = first.slice(0, -1);
  const lastSpace = prefix.lastIndexOf(" ");
  const split = lastSpace > prefix.length / 2 ? lastSpace : prefix.length;
  return [title.slice(0, split), fitLabel(title.slice(split).trimStart(), width, size, 680)];
}

// Retain unchanged SVG groups. Only insert replacements, preserving paint order.
function updateLayer(layer: SVGGElement, next: SVGElement[], incremental: boolean) {
  if (!incremental) return layer.replaceChildren(...next);
  const keep = new Set(next);
  for (const child of Array.from(layer.children)) {
    if (!keep.has(child as SVGElement)) child.remove();
  }
  let current = layer.firstElementChild;
  for (const item of next) {
    if (item === current) current = current.nextElementSibling;
    else layer.insertBefore(item, current);
  }
}

export function renderGraphView(ctx: GraphRenderContext) {
  const {
    state,
    els,
    graphEffects,
    createHandlePreview,
    hoverThoughtId,
    selectedLinkId,
    getVisualPositions,
    getGraphFocusId,
    getDirectFocusFamilyIds,
    getSecondaryFocusFamilyIds,
    getFocusFamilyIds,
    getCalmDepthStyles,
    getPreviewFamilyIds,
    getGraphRenderThoughts,
    getGraphRenderNodeBox,
    getLinkDirectionText,
    getKindName,
    getKindColor,
    isCalmMode,
    isMobileLayout,
    isInboxThought,
    svg,
  } = ctx;

  const previousNodes = new Map<string, SVGElement>();
  const previousLinks = new Map<string, SVGElement>();
  if (ctx.highlightsOnly) {
    for (const node of Array.from(els.nodesLayer.children) as SVGElement[]) previousNodes.set(node.dataset.id, node);
    for (const link of Array.from(els.linksLayer.children) as SVGElement[]) previousLinks.set(link.dataset.linkId, link);
  }
  const positions = getVisualPositions();
  const graphFocusId = getGraphFocusId();
  const directFocusIds = new Set(getDirectFocusFamilyIds(graphFocusId));
  const secondaryFocusIds = new Set(getSecondaryFocusFamilyIds(graphFocusId));
  const visibleFocusIds = new Set(getFocusFamilyIds(graphFocusId));
  const calmDepthStyles = getCalmDepthStyles(graphFocusId);
  const useCalmDepthStyles = Boolean(isCalmMode() && graphFocusId);
  const useNodeDepthEffects = useCalmDepthStyles;
  const getNodeDepthStyle = (id: string): GraphDepthStyle | null => calmDepthStyles.get(id) || null;
  const shouldHideThought = (id: string): boolean => {
    if (!useCalmDepthStyles) return false;
    if (graphEffects.dimThoughts.has(id)) return false;
    return !calmDepthStyles.has(id);
  };
  const boxes = new Map<string, NodeBox>();
  const getBox = (id: string) => {
    if (!boxes.has(id)) boxes.set(id, getGraphRenderNodeBox(id));
    return boxes.get(id);
  };
  const getStyledNodeBox = (id: string): NodeBox => {
    const box = getBox(id);
    const depthStyle = getNodeDepthStyle(id);
    if (!depthStyle || depthStyle.scale === 1) return box;
    return {
      ...box,
      scale: box.scale * depthStyle.scale,
      width: box.width * depthStyle.scale,
      height: box.height * depthStyle.scale,
    };
  };
  const getLinkDepthStyle = (fromId: string, toId: string): GraphDepthStyle | null => {
    const fromStyle = getNodeDepthStyle(fromId);
    const toStyle = getNodeDepthStyle(toId);
    if (!fromStyle) return toStyle;
    if (!toStyle) return fromStyle;
    return fromStyle.level >= toStyle.level ? fromStyle : toStyle;
  };
  const previewId = hoverThoughtId && hoverThoughtId !== graphFocusId ? hoverThoughtId : null;
  const previewIds = new Set(getPreviewFamilyIds(previewId));
  const linkRenderItems = [
    ...state.links.map((link) => ({
      link,
      effect: graphEffects.appearingLinkIds.has(link.id) ? "appearing" : "",
      visualId: link.id,
    })),
    ...graphEffects.leavingLinks.map((effect) => ({
      link: effect.link,
      effect: "leaving",
      visualId: effect.id,
    })),
  ];

  const visibleThoughts = getGraphRenderThoughts().filter(t => !shouldHideThought(t.id));
  const byId = new Map(visibleThoughts.map(t => [t.id, t]));
  // A highlight pass uses the same positions and card dimensions. A route
  // can still reveal obstacles, so invalidate all detours if visibility changed.
  const reusePaths = ctx.highlightsOnly && !graphEffects.dimThoughts.size &&
    !graphEffects.leavingLinks.length && previousNodes.size === byId.size &&
    visibleThoughts.every(t => previousNodes.has(t.id)) &&
    state.links.every(link => !byId.has(link.from) || !byId.has(link.to) || previousLinks.has(link.id));
  const bounds = new Map((reusePaths ? [] : visibleThoughts).map(t => {
    const {x,y} = positions.get(t.id) || t;
    const {width,height} = getStyledNodeBox(t.id);
    return [t.id, {x,y,width,height}];
  }));
  const cards = [...bounds.values()];
  const routes: CardBounds[] = [];
  const linkElements = linkRenderItems
    .map(({ link, effect, visualId }): RenderItem | null => {
      const from = byId.get(link.from);
      const to = byId.get(link.to);
      if (!from || !to) return null;
      if (shouldHideThought(link.from) || shouldHideThought(link.to)) return null;
      const isActiveLink = link.from === state.selectedId || link.to === state.selectedId;
      const isSelectedLink = link.id === selectedLinkId;
      const isFocusLink = visibleFocusIds.has(link.from) && visibleFocusIds.has(link.to);
      const isPreviewLink = Boolean(previewId && previewIds.has(link.from) && previewIds.has(link.to));
      const isAppearing = effect === "appearing";
      const isLeaving = effect === "leaving";
      const linkDepthStyle = getLinkDepthStyle(link.from, link.to);
      const linkPresentation = getLinkGroupPresentation({
        useCalmDepthStyles,
        isActiveLink,
        isSelectedLink,
        isPreviewLink,
        isAppearing,
        isLeaving,
        isFocusLink,
        hasSelectedThought: Boolean(state.selectedId),
        depthOpacity: linkDepthStyle?.opacity,
      });
      const priority = isLeaving ? 1 : isSelectedLink ? 5 : isAppearing ? 4 : isActiveLink ? 3 : isPreviewLink ? 2 : isFocusLink ? 1 : 0;
      const prior = reusePaths && previousLinks.get(visualId);
      if (prior && prior.getAttribute("class") === linkPresentation.className &&
          Number(prior.style.opacity || 1) === linkPresentation.opacity) return { element: prior, priority };
      const thickness = state.settings.lineThickness + (isSelectedLink || isPreviewLink ? 0.8 : isActiveLink ? 0.45 : 0);
      const lineClass = `link-line ${link.type === "related" ? "related" : "parent"}${isActiveLink ? " active" : ""}${isSelectedLink ? " selected" : ""}${isPreviewLink ? " preview" : ""}${isAppearing ? " appearing" : ""}${
        isFocusLink && !isActiveLink ? " context" : ""
      }`;
      if (prior) {
        prior.setAttribute("class", linkPresentation.className);
        prior.style.opacity = linkPresentation.opacity < 1 ? String(linkPresentation.opacity) : "";
        const line = prior.querySelector<SVGElement>(".link-line");
        line.setAttribute("class", lineClass);
        line.style.strokeWidth = thickness + "px";
        prior.querySelector(".relation-label")?.classList.toggle("active", isActiveLink || isSelectedLink);
        return { element: prior, priority };
      }
      const fromPos = positions.get(from.id) || from;
      const toPos = positions.get(to.id) || to;
      const fromNodeBox = getStyledNodeBox(link.from);
      const toNodeBox = getStyledNodeBox(link.to);
      const endpoints = getTrimmedLinkEndpoints(fromPos, toPos, fromNodeBox, toNodeBox, state.settings);
      const detour = state.settings.connectionType === "curve" && !isLeaving && bounds.has(from.id) && bounds.has(to.id)
        ? bypassCard(bounds.get(from.id), bounds.get(to.id), cards, state.settings.lineEndpoint === "floating" ? 10 : 0, routes)
        : null;
      if (detour) routes.push(detour.track);
      const path = state.settings.connectionType === "curve"
        ? detour?.path ?? routeCurve(fromPos, toPos, fromNodeBox, toNodeBox, link.type === "related", state.settings)
        : null;
      const groupAttrs: SvgAttrs = {
        class: linkPresentation.className,
        "data-link-id": visualId,
      };
      if (linkPresentation.opacity < 1) groupAttrs.style = `opacity: ${linkPresentation.opacity}`;
      const group = svg("g", groupAttrs);
      group.append(svg("title", {}, `${from.title} ${getLinkDirectionText(link)} ${to.title}`));
      const linkAttrs: SvgAttrs = {
        class: lineClass,
        style: `stroke-width: ${thickness}px`,
      };
      if (isAppearing) linkAttrs.pathLength = 1;
      const hitAttrs: SvgAttrs = {
        class: "link-hit",
        "data-link-id": visualId,
      };
      const linkElement =
        state.settings.connectionType === "curve"
          ? svg("path", {
              ...linkAttrs,
              d: path,
            })
          : svg("line", {
              ...linkAttrs,
              x1: endpoints.from.x,
              y1: endpoints.from.y,
              x2: endpoints.to.x,
              y2: endpoints.to.y,
            });
      const hitElement =
        state.settings.connectionType === "curve"
          ? svg("path", {
              ...hitAttrs,
              d: path,
            })
          : svg("line", {
              ...hitAttrs,
              x1: endpoints.from.x,
              y1: endpoints.from.y,
              x2: endpoints.to.x,
              y2: endpoints.to.y,
            });
      group.append(hitElement);
      group.append(linkElement);

      if (!isLeaving && link.name) {
        const label = svg(
          "text",
          {
            class: `relation-label${isActiveLink || isSelectedLink ? " active" : ""}`,
            x: detour?.label.x ?? (fromPos.x + toPos.x) / 2,
            y: (detour?.label.y ?? (fromPos.y + toPos.y) / 2) - 8,
          },
          link.name,
        );
        group.append(label);
      }
      return { element: group, priority };
    })
    .filter((item): item is RenderItem => Boolean(item))
    .sort((a, b) => a.priority - b.priority)
    .map((item) => item.element);
  if (createHandlePreview) {
    const previewAttrs: SvgAttrs = {
      class: `create-drag-line${createHandlePreview.ready ? " ready" : ""}`,
    };
    const previewLine = state.settings.connectionType === "curve"
      ? svg("path", {
          ...previewAttrs,
          d: getCurvePath(createHandlePreview.from, createHandlePreview.to),
        })
      : svg("line", {
          ...previewAttrs,
          x1: createHandlePreview.from.x,
          y1: createHandlePreview.from.y,
          x2: createHandlePreview.to.x,
          y2: createHandlePreview.to.y,
        });
    const previewGroup = svg("g", {
      class: `create-drag-preview${createHandlePreview.ready ? " ready" : ""}`,
    });
    previewGroup.append(
      previewLine,
      svg("circle", {
        class: "create-drag-end",
        cx: createHandlePreview.to.x,
        cy: createHandlePreview.to.y,
        r: createHandlePreview.ready ? 6 : 4.5,
      }),
    );
    linkElements.push(previewGroup);
  }
  updateLayer(els.linksLayer, linkElements, ctx.highlightsOnly);

  const nodeElements = visibleThoughts
    .map((thought): RenderItem | null => {
      const thoughtEffect = graphEffects.dimThoughts.get(thought.id);
      const position = thoughtEffect?.position || positions.get(thought.id) || thought;
      const isActive = thought.id === graphFocusId;
      const isConnected = directFocusIds.has(thought.id) && !isActive;
      const isSecondaryFocus = useNodeDepthEffects && secondaryFocusIds.has(thought.id);
      const isDimmed = Boolean(useNodeDepthEffects && graphFocusId && (!directFocusIds.has(thought.id) || isSecondaryFocus));
      const isPreview = thought.id === previewId;
      const isPreviewRelated = previewIds.has(thought.id) && !isPreview;
      const isDeleting = thoughtEffect?.mode === "deleting";
      const isSoftDisconnected = graphEffects.dimThoughts.has(thought.id) && !isDeleting;
      const depthClass = !useNodeDepthEffects
        ? ""
        : isActive
        ? " focus-node"
        : isConnected || isPreview
          ? " near-node"
          : isSecondaryFocus || isPreviewRelated
            ? " mid-node"
            : isDimmed
              ? " far-node"
              : "";
      const priority = isActive ? 4 : isPreview ? 3 : isConnected || isPreviewRelated ? 2 : isDimmed ? 0 : 1;
      const className = `node${depthClass}${isActive ? " active" : ""}${isConnected ? " connected" : ""}${isSecondaryFocus ? " secondary-focus" : ""}${isDimmed ? " dimmed" : ""}${isSoftDisconnected ? " soft-disconnected" : ""}${isDeleting ? " deleting" : ""}${
          isPreview ? " preview" : ""
        }${isPreviewRelated ? " preview-related" : ""}`;
      const prior = previousNodes.get(thought.id);
      if (prior && prior.getAttribute("class") === className) return { element: prior, priority };
      const box = getBox(thought.id);
      const depthStyle = getNodeDepthStyle(thought.id);
      const scale = box.scale * (depthStyle?.scale ?? 1);
      const nodeWidth = box.baseWidth;
      const nodeHeight = box.baseHeight;
      const nodeHitWidth = box.hitBaseWidth;
      const nodeHitHeight = box.hitBaseHeight;
      const nodeRadius = 13;
      const titleLines = cardTitle(thought.title || "Untitled", nodeWidth - 16, isActive || isMobileLayout() ? 17 : 16);
      const kindText = isInboxThought(thought.id) ? "Inbox" : getKindName(thought.kind);
      const showKindLabel = (!!depthStyle || isActive || isConnected || isPreview || isPreviewRelated || state.view.scale >= 1.2);
      const showCreateHandles = !isDeleting && !isSoftDisconnected && (isActive || isPreview);
      const nodeOpacity = isDeleting
        ? 1
        : isSoftDisconnected
          ? 0.3
          : useNodeDepthEffects && depthStyle && !isPreview && !isPreviewRelated
            ? depthStyle.opacity
            : isDimmed && !isPreview && !isPreviewRelated
              ? 0.36
              : 1;
      const group = svg("g", {
        class: className,
        transform: `translate(${position.x} ${position.y}) scale(${scale})`,
        "data-id": thought.id,
        role: "group",
        "aria-label": thought.title + " · " + kindText,
        "aria-current": String(isActive),
        "data-kind": thought.kind,
        style: "--kind:" + getKindColor(thought.kind),
        opacity: nodeOpacity,
      });
      group.append(svg("title", {}, `${thought.title} · ${kindText}`));

      group.append(
        svg("rect", {
          class: "node-hit",
          x: -nodeHitWidth / 2,
          y: -nodeHitHeight / 2,
          width: nodeHitWidth,
          height: nodeHitHeight,
          rx: 22,
          ry: 22,
        }),
      );
      group.append(
        svg("rect", {
          class: "node-shell",
          x: -nodeWidth / 2,
          y: -nodeHeight / 2,
          width: nodeWidth,
          height: nodeHeight,
          rx: nodeRadius,
          ry: nodeRadius,
        }),
      );
      if (showKindLabel && titleLines.length === 1) {
        const label = fitLabel(kindText, nodeWidth - 38, 13, 550);
        const left = -(textContext.measureText(label).width + 20) / 2;
        group.append(
          svg("path", {
            class: "kind-glyph", d: kindPath(thought.kind), fill: "none",
            transform: `translate(${left} -21) scale(.65)`,
            "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round",
          }),
          svg("text", { class: "node-kind", x: 10, y: -13 }, label),
        );
      }
      titleLines.forEach((text, index) => {
        const y = titleLines.length > 1 ? index * 21 - 10 : showKindLabel ? 12 : 1;
        group.append(svg("text", { class: "node-title", y }, text));
      });
      const branch = depthStyle?.branch;
      if (branch) {
        const label = branch.open ? "Collapse branch" : branch.count
          ? "Show " + branch.count + " more" : "Keep shared thoughts visible through this branch";
        const labelText = branch.open ? "−" : branch.count ? String(branch.count) : "↗";
        const toggle = svg("g", {
          class: "branch-toggle " + (branch.open ? "open" : "closed"),
          transform: "translate(" + (nodeWidth / 2 - 5) + " " + (-nodeHeight / 2 + 3) + ")",
          "data-id": thought.id,
          role: "button", tabindex: "0", "aria-label": label + " · " + thought.title,
          "aria-expanded": String(branch.open),
        });
        toggle.append(
          svg("title", {}, label),
          svg("circle", { r: 18, fill: "transparent" }),
          svg("rect", { x: -Math.max(12, labelText.length * 4 + 5), y: -12, width: Math.max(24, labelText.length * 8 + 10), height: 24, rx: 12 }),
          svg("text", { y: 4.5, "text-anchor": "middle" }, labelText),
        );
        group.append(toggle);
      }
      if (showCreateHandles) {
        const handleGap = NODE_CREATE_HANDLE_GAP;
        const handles = [
          { direction: "top", relation: "child-of", x: 0, y: -nodeHeight / 2 - handleGap, title: "Add above" },
          { direction: "right", relation: "related", x: nodeWidth / 2 + handleGap, y: 0, title: "Add beside" },
          { direction: "bottom", relation: "parent-of", x: 0, y: nodeHeight / 2 + handleGap, title: "Add below" },
          { direction: "left", relation: "related", x: -nodeWidth / 2 - handleGap, y: 0, title: "Add beside" },
        ];
        const handleGroup = svg("g", { class: "node-create-handles" });
        handles.forEach((handle) => {
          const handleElement = svg("g", {
            class: "node-create-handle",
            transform: `translate(${handle.x} ${handle.y})`,
            "data-id": thought.id,
            "data-direction": handle.direction,
            "data-relation": handle.relation,
          });
          handleElement.append(
            svg("title", {}, handle.title),
            svg("circle", {
              class: "node-handle-hit",
              r: 22,
            }),
            svg("circle", { class: "node-handle-button", r: 10 }),
            svg("line", { class: "node-handle-plus-line", x1: -3.6, y1: 0, x2: 3.6, y2: 0 }),
            svg("line", { class: "node-handle-plus-line", x1: 0, y1: -3.6, x2: 0, y2: 3.6 }),
          );
          handleGroup.append(handleElement);
        });
        group.append(handleGroup);
      }
      return { element: group, priority };
    })
    .filter((item): item is RenderItem => Boolean(item))
    .sort((a, b) => a.priority - b.priority)
    .map((item) => item.element);
  updateLayer(els.nodesLayer, nodeElements, ctx.highlightsOnly);
  return getNodeDepthStyle(graphFocusId)?.branch;
}
