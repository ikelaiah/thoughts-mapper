import { openConnections, planConnections } from "./connect-picker";
import { kindPath } from "./kind-icon";
import { captureView, mapScope, viewCamera, type MapScope, type SavedView } from "./saved-views";
import { openViewPicker } from "./view-picker";
import { nextCard, touchPair, zoomView } from "./map-interaction";
import { openPathDialog, renderInvestigation, type Route } from "./investigation";
import { bindWritingPicker } from "./writing-picker";
import { exploreMap, mapDepth, setBranch, type Exploration, type MapDepth } from "./map-exploration";
import { placeCard, treePositions } from "./map-placement";
import { Recovery } from "./recovery";
import { excerpt, highlight } from "./search";
import { findNotes, passageRange, indexed, sameVisit, wikiTitles, type Visit, type Shelf } from "./library";
import { createNoteEditor } from "./note-editor";
import {
  arrangeHorizontalThoughtRow,
  arrangeVerticalThoughtColumn,
  calculateFitView,
  easeOutCubic,
  getNodeBox as calculateNodeBox,
  interpolate,
  interpolatePositions,
  cameraPositionProgress,
  revealCard,
  resolveThoughtOverlaps,
} from "./graph-layout";
import { createProject, sanitizeAppData, sanitizeState } from "./app-data";
import { connectionDistances, createGraphQueries, uniqueThoughts } from "./graph-queries";
import { renderGraphView } from "./graph-render";
import {
  jsonCanvasToState,
  markdownFilesToState,
  opmlDocumentToState,
  projectToJsonCanvas,
  projectToMarkdownBundle,
  projectToMarkdownFiles,
  projectToOpml,
  slugifyFilename,
  type TextFile,
} from "./interoperability";
import { renderMarkdown } from "./markdown";
import { normalizeKindName, normalizeTags, sanitizeKindColor, sanitizeKindId } from "./normalizers";
import {
  DEFAULT_KIND_ID,
  HISTORY_LIMIT,
  LINK_DRAW_DURATION,
  NEW_KIND_VALUE,
  NODE_CREATE_CLICK_THRESHOLD,
  NODE_CREATE_DRAG_THRESHOLD,
  NODE_CREATE_HANDLE_GAP,
  colourSchemes,
  defaultKindDefinitions,
  kindColourPalette,
  seedState,
  templateCatalog,
} from "./constants";
import { loadIndexedState, loadLocalState, openDatabase, persistIndexedState, persistLocalState } from "./storage";
import { collectAppElements } from "./ui-elements";
import { bindUiEvents } from "./ui-events";
import { clamp, clone, makeId } from "./utils";
import type {
  AddKindOptions,
  AddThoughtOptions,
  AppData,
  CenterOptions,
  CreateHandleDirection,
  CreateHandlePreview,
  CreateKindOptions,
  DetailsTabId,
  GraphDepthStyle,
  GraphEffects,
  GraphTransitionOptions,
  Link,
  LinkRenderEffect,
  LinkRelation,
  LinkType,
  MapSettings,
  MobileLibraryOptions,
  NodeBox,
  PointerMode,
  PointerStart,
  Point,
  PositionMap,
  ProjectSnapshot,
  ProjectState,
  RetargetRelation,
  SelectThoughtOptions,
  StageViewId,
  SvgAttrs,
  Thought,
  ThoughtAttachment,
  ThoughtRenderEffect,
  ViewState,
} from "./types";

type ToolbarIconId = "menu" | "details" | "present" | "exit" | "fit" | "settings" | "more";

const toolbarIcons: Record<ToolbarIconId, string> = {
  menu: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3zM9 4v16"/></svg>',
  details: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v16H3zM15 4v16"/></svg>',
  present: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M12 16v4M8 20h8"/></svg>',
  exit: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="2"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
  fit: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/><path d="M9 12h6M12 9v6"/></svg>',
  settings: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M19.8 7.5 17.2 9M6.8 15l-2.6 1.5"/></svg>',
  more: '<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><circle class="toolbar-icon-dot" cx="6" cy="12" r="1.6"/><circle class="toolbar-icon-dot" cx="12" cy="12" r="1.6"/><circle class="toolbar-icon-dot" cx="18" cy="12" r="1.6"/></svg>',
};

function setToolbarIcon(button: HTMLButtonElement, icon: ToolbarIconId, label: string): void {
  button.innerHTML = `${toolbarIcons[icon]}<span class="toolbar-label">${label}</span>`;
  button.title = label;
  button.setAttribute("aria-label", label);
}

let state: ProjectState = clone(seedState);
const {
  getAncestorEntries,
  getChildThoughts,
  getConnectedThoughts,
  getConnections,
  getDescendantEntries,
  getGraphThoughts,
  getInboxThoughts,
  getParentThoughts,
  getRelatedThoughts,
  getSiblingThoughts,
  getThought,
  getThoughtByTitle,
  hasLinkBetween,
  isInboxThought,
} = createGraphQueries(() => state);
let appData: AppData | null = null;
let db: IDBDatabase | null = null;
let storageMode = "indexeddb";
let saveTimer: number | undefined;
let statusTimer: number | undefined;
let graphRect = { width: 1, height: 1 };
type PanelSide = "left" | "right";
type ReviewModeId = "unplaced" | "orphaned" | "missing-mentions" | "open-questions" | "stale-notes" | "unchecked-tasks";
type ReviewItem = {
  id: string;
  thought: Thought;
  title: string;
  note: string;
  mode: ReviewModeId;
  missingTitle?: string;
};
type CommandPaletteMode = "root" | "create" | "connect" | "jump" | "tag" | "export";
type CommandPaletteItem = {
  id: string;
  title: string;
  meta: string;
  action: () => void;
};
type PresentationSnapshot = {
  stageView: StageViewId;
  walkStartId: string | null;
  sidebarHidden: boolean;
  detailsHidden: boolean;
  mobileLibraryOpen: boolean;
  mobileDetailsOpen: boolean;
  mobileCaptureOpen: boolean;
};
type DepthLayoutOptions = {
  verticalGap: number;
  sideGap: number;
  rowGap: number;
  selectedX: number;
};
const PANEL_WIDTH_RULES: Record<PanelSide, { storageKey: string; defaultValue: number; min: number; max: number }> = {
  left: { storageKey: "thoughts-mapper:left-panel-width", defaultValue: 260, min: 240, max: 460 },
  right: { storageKey: "thoughts-mapper:right-panel-width", defaultValue: 458, min: 300, max: 560 },
};
let panelWidths: Record<PanelSide, number> = {
  left: readPanelWidth("left"),
  right: readPanelWidth("right"),
};
let panelResize: { side: PanelSide; startX: number; startWidth: number; pointerId: number; handle: HTMLElement } | null = null;
const touches = new Map<number, Point>();
let pinch: { start: ReturnType<typeof touchPair>; view: ViewState } | null = null;
let pointerMode: PointerMode | null = null;
let pointerStart: PointerStart | null = null;
let focusAnimation: number | null = null;
let focusPositions: PositionMap | null = null;
let pendingGraphTransition: number | null = null;
let createHandlePreview: CreateHandlePreview | null = null;
const graphEffects: GraphEffects = {
  appearingLinkIds: new Set<string>(),
  leavingLinks: [] as LinkRenderEffect[],
  dimThoughts: new Map<string, ThoughtRenderEffect>(),
};
let contextAnchorId: string | null = null;
let pendingNodeCreatePosition: Point | null = null;
let contextLinkId: string | null = null;
let hoverThoughtId: string | null = null;
let hoverClearTimer: number | undefined;
let selectedLinkId: string | null = null;
let undoStack: string[] = [];
let redoStack: string[] = [];
let showInboxOnly = false;
const pinKey = "thoughts-mapper:library-pinned";
let libraryPinned = false;
try { libraryPinned = localStorage.getItem(pinKey) === "true"; } catch { /* Session only. */ }
let sidebarHidden = !libraryPinned;
let detailsHidden = true;
// Keep the layout anchored while the reader explores the same connected map.
let layoutAnchor: string | null = null;

let newProjectPanelOpen = false;
let moreMenuOpen = false;
let inboxReviewOpen = false;
let inboxReviewIndex = 0;
let reviewMode: ReviewModeId = "unplaced";
let noteWorkspaceOpen = false;
let activeDetailsTab: DetailsTabId = "notes";
let stageView: StageViewId = "map";
let pinnedThoughtId: string | null = null;
let skippedLinks = new Set<string>();
let traceDestination: string | null = null;
let investigationRoute: Route | null = null;
let walkStartId: string | null = null;
let presentationMode = false;
let presentationSnapshot: PresentationSnapshot | null = null;
let commandPaletteOpen = false;
let commandPaletteMode: CommandPaletteMode = "root";
let commandPaletteActiveIndex = 0;
let snapshotPanelOpen = false;
const mobileLayoutQuery = window.matchMedia("(max-width: 980px)");
let mobileLibraryOpen = false;
let mobileDetailsOpen = false;
let mobileCaptureOpen = false;
let wasMobileLayout: boolean | null = null;
let projectControlsHome: Comment | null = null;
let sidebarActionsHome: Comment | null = null;

const els = collectAppElements();
let shelf: Shelf = "all";
let recent: Visit[] = [];
type VisitFrame = Visit & {
  view: ViewState;
  anchor: string | null;
  scope: MapScope;
  pin: string | null;
  savedJump: boolean;
};
let trail: VisitFrame[] = [];
let cursor = -1;
let navigating = false;
const recentKey = "thoughts-mapper-recent";
try {
  const stored = JSON.parse(localStorage.getItem(recentKey) || "[]");
  if (Array.isArray(stored)) recent = stored.filter(v => v?.id && v?.projectId).slice(0,50);
} catch { /* Private browsing can disable local storage. */ }

function visitExists(v: Visit) {
  const source = v.projectId === appData.activeProjectId ? state : appData.projects.find(p => p.id === v.projectId)?.state;
  return source?.thoughts.some(t => t.id === v.id);
}

function nextVisit(step: number) {
  let index = cursor + step;
  while (trail[index] && !visitExists(trail[index])) index += step;
  return index;
}

function rememberView() {
  const frame = trail[cursor];
  if (navigating || frame?.projectId !== appData.activeProjectId || frame.id !== state.selectedId) return;
  frame.view = { ...state.view };
  frame.anchor = layoutAnchor;
  frame.scope = mapScope(state.settings);
  frame.pin = pinnedThoughtId;
}

function recordVisit(savedJump = false) {
  const v = {projectId: appData.activeProjectId, id: state.selectedId};
  if (v.id && !navigating && (savedJump || !sameVisit(trail[cursor], v))) {
    trail = [...trail.slice(0, cursor + 1), {
      ...v, view: { ...state.view }, anchor: layoutAnchor, scope: mapScope(state.settings), pin: pinnedThoughtId, savedJump,
    }].slice(-100);
    cursor = trail.length-1;
  }
  if (v.id && !sameVisit(recent[0],v)) {
    recent = [v,...recent.filter(r => !sameVisit(r,v))].slice(0,50);
    try { localStorage.setItem(recentKey,JSON.stringify(recent)); } catch { /* Keep in memory. */ }
  }
  els.backButton.disabled = !trail[nextVisit(-1)];
  els.forwardButton.disabled = !trail[nextVisit(1)];
}

function openVisit(v: Visit, browse = false) {
  activeDetailsTab = "notes";
  if (v.projectId !== appData.activeProjectId) {
    els.projectSelect.value = v.projectId;
    switchProject(v.id);
    if (!browse) openMobileDetails();
  } else selectThought(v.id, { browse });
  setDetailsTab("notes");
}

function moveVisit(step: number) {
  const index = nextVisit(step);
  if (!trail[index]) return;
  rememberView();
  // Ordinary visits keep the current investigation. Crossing a saved-view
  // jump restores both sides of the jump, including same-card depth changes.
  const restoreScope = trail.slice(Math.min(index, cursor) + 1, Math.max(index, cursor) + 1).some(v => v.savedJump);
  cursor = index;
  navigating = true;
  const frame = trail[index];
  try {
    openVisit(frame, isMobileLayout() && !mobileDetailsOpen);
    clearPendingGraphTransition();
    stopFocusAnimation();
    layoutAnchor = frame.anchor;
    if (restoreScope) {
      applyViewScope(frame.scope, frame.pin);
      refreshInvestigation();
      renderStageView();
    } else state.settings.exploration = frame.scope.exploration;
    focusPositions = computeFocusPositions();
    state.view = { ...frame.view };
    renderGraph();
    persistState();
  } finally { navigating = false; }
}

function applyViewScope(scope: MapScope, pin?: string) {
  // Only restore map navigation. Theme, line styles and card positions stay live.
  Object.assign(state.settings, mapScope(scope));
  skippedLinks.clear();
  pinnedThoughtId = getThought(pin)?.id || null;
  applySettings();
}

function showSavedViews() {
  closeMoreMenu();
  // Capture before a mobile keyboard can resize the map under the dialog.
  const id = getGraphFocusId();
  const current = id && stageView === "map" && !presentationMode && !noteWorkspaceOpen
    ? captureView("", state, pinnedThoughtId, layoutAnchor, getVisualPositions().get(id), graphRect)
    : null;
  openViewPicker(els, getActiveProject().name, state.savedViews || [], {
    current,
    resolve: getThought,
    placed: new Set(getGraphThoughts().map(t => t.id)),
    change(views) {
      pushHistory();
      if (views.length) state.savedViews = views;
      else delete state.savedViews;
      persistState();
    },
    open: restoreView,
  });
}

function restoreView(view: SavedView) {
  if (!getThought(view.selectedId) || isInboxThought(view.selectedId)) return;
  rememberView();
  clearPendingGraphTransition();
  stopFocusAnimation();
  hoverThoughtId = null;
  selectedLinkId = null;
  lastNoteEdit = 0;
  activeDetailsTab = "notes";
  els.sections.open = false;
  setStageView("map");
  measureGraph();
  state.selectedId = view.selectedId;
  layoutAnchor = view.anchor || null;
  applyViewScope(view.scope, view.pinnedId);
  focusPositions = computeFocusPositions();
  const position = focusPositions.get(view.selectedId);
  state.view = viewCamera(view, position, graphRect);
  if (graphRect.width !== view.width || graphRect.height !== view.height) {
    state.view = revealSelection(state.view, position, view.selectedId);
  }
  recordVisit(true);
  render();
  persistState();
  focusCanvas();
}

function bindLibrary() {
  els.markdownFilesInput.onchange = importMarkdown;
  els.bundleButton.onclick = exportBundle;
  els.backButton.onclick = () => moveVisit(-1);
  els.forwardButton.onclick = () => moveVisit(1);
  els.favoriteButton.onclick = () => {
    const t = getSelectedThought();
    if (!t) return;
    pushHistory();
    t.favorite = !t.favorite;
    renderThoughtList();
    renderDetails();
    persistState();
  };
  els.libraryTabs.querySelectorAll("button").forEach(b => b.onclick = () => {
    shelf = b.dataset.shelf as Shelf;
    showInboxOnly = false;
    renderThoughtList();
  });
  let index = -1;
  els.searchInput.addEventListener("input", () => {
    index = -1;
    els.thoughtList.scrollTop = 0;
  });
  els.searchInput.onkeydown = event => {
    if (event.isComposing || !["ArrowUp","ArrowDown","Enter"].includes(event.key)) return;
    event.preventDefault();
    const rows = [...els.thoughtList.querySelectorAll("button")];
    if (!rows.length) return;
    if (event.key === "Enter") {
      (rows[index] || rows[0]).click();
      index = -1;
      return;
    }
    index = (index + (event.key === "ArrowUp" ? (index < 0 ? 0 : -1) : 1) + rows.length) % rows.length;
    rows.forEach((row,i) => row.classList.toggle("highlight",i === index));
    rows[index].scrollIntoView({block:"nearest"});
  };
}

function openTitleMatch(anchor: string, title: string, relation: LinkRelation) {
  const target = getThoughtByTitle(title);
  if (!target) return false;
  if (anchor !== target.id && !hasLinkBetween(anchor, target.id)) addLink(anchor, target.id, relation);
  selectThought(target.id);
  return true;
}

function connectTitle(title: string) {
  const anchor = state.selectedId;
  const target = getThoughtByTitle(title);
  if (!anchor || anchor === target?.id) return;
  if (!target) {
    addThought(title,anchor,"related",{select:false});
    if (directView()) fitToGraph();
  } else if (!hasLinkBetween(anchor,target.id)) {
    addLink(anchor,target.id,"related");
    persistState();
  }
}

const editor = createNoteEditor(els.noteEditor, {
  thoughts: () => state.thoughts,
  resolve: getThoughtByTitle,
  navigate: id => selectThought(id),
  connect: connectTitle,
  change: updateSelectedNote,
});

const openFinder = bindWritingPicker(els, {
  current: getSelectedThought,
  writing: () => noteWorkspaceOpen || !getSelectedThought(),
  find: (query, scope) => findNotes(appData, state, query, "all", recent, "", false, scope),
  visit: (match, write) => {
    const { projectId, thought } = match;
    openVisit({ projectId, id: thought.id }, true);
    if (write) {
      openNoteWorkspace();
      const range = passageRange(match);
      if (range) editor.reveal(range, match.thought.note);
    } else if (isInboxThought(thought.id)) {
      showSelectedNote();
    } else {
      if (stageView !== "map") setStageView("map");
      focusCanvas();
    }
  },
  create: (title, linked) => {
    activeDetailsTab = "notes";
    addThought(title, linked ? state.selectedId : null, "related", {browse: true});
    openNoteWorkspace();
  },
});

const recovery = new Recovery();
init();

async function init() {
  try {
    db = await openDatabase();
    appData = sanitizeAppData((await loadIndexedState(db)) || loadLocalState() || seedState);
  } catch {
    storageMode = "localstorage";
    appData = sanitizeAppData(loadLocalState() || seedState);
  }
  state = clone(getActiveProject().state);
  await recovery.start(appData,storageMode === "localstorage" ? null : db);
  setupResponsiveManagementSlots();
  applyPanelWidths();
  bindEvents();
  bindWorkspaceTools();
  bindCanvasTools();
  bindNoteSheet();
  bindLibrary();
  syncResponsiveLayout();
  measureGraph();
  render();
  requestAnimationFrame(() => fitToGraph());
}

function persistState() {
  els.noteSaveState.textContent = els.saveState.textContent = "Saving…";
  clearTimeout(statusTimer);
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveChanges, 180);
}

async function saveChanges() {
  saveTimer = undefined;
  syncActiveProject();
  try {
    if (storageMode === "localstorage") persistLocalState(appData);
    else if (db) await persistIndexedState(db, appData);
    recovery.changed(appData);
    if (saveTimer === undefined) els.noteSaveState.textContent = els.saveState.textContent = "Saved";
  } catch {
    els.noteSaveState.textContent = els.saveState.textContent = "Save failed";
    els.noteSaveState.title = "Download a JSON backup from Data before closing the app.";
  }
}

function flushChanges() {
  if (saveTimer !== undefined) {
    clearTimeout(saveTimer);
    void saveChanges();
  }
}
window.addEventListener("pagehide",flushChanges);
document.addEventListener("visibilitychange",() => {
  if (document.hidden) flushChanges();
});

function setStatus(message, duration = 1400) {
  els.saveState.textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    els.saveState.textContent = els.noteSaveState.textContent || "Saved";
  }, duration);
}

function getActiveProject() {
  let project = appData.projects.find((item) => item.id === appData.activeProjectId);
  if (!project) {
    project = appData.projects[0] || createProject("Thoughts Mapper", seedState);
    appData.projects = [project];
    appData.activeProjectId = project.id;
  }
  return project;
}

function syncActiveProject() {
  if (!appData) return;
  const project = getActiveProject();
  project.state = sanitizeState(state);
  project.updatedAt = new Date().toISOString();
}

function bindEvents() {
  bindUiEvents(els, {
    onResize: () => {
      const previousWidth = graphRect.width;
      syncResponsiveLayout();
      applyPanelWidths();
      measureGraph();
      if (previousWidth !== graphRect.width) fitToGraph();
      renderGraph();
    },
    startLeftPanelResize: (event) => startPanelResize(event, "left"),
    startRightPanelResize: (event) => startPanelResize(event, "right"),
    resetLeftPanelWidth: () => resetPanelWidth("left"),
    resetRightPanelWidth: () => resetPanelWidth("right"),
    closeMobilePanels,
    switchProject,
    renameActiveProject,
    toggleNewProjectPanel,
    createProjectFromSelectedTemplate,
    renderThoughtList,
    onQuickCaptureSubmit,
    toggleMobileCapture,
    closeMobileCapture,
    onMobileCaptureSubmit,
    handleInboxFilterClick: () => {
      const inboxThoughts = getInboxThoughts();
      if (inboxThoughts.length) {
        openInboxReview("unplaced");
        return;
      }
      showInboxOnly = !showInboxOnly;
      renderThoughtList();
    },
    openReview: () => openInboxReview(getFirstPopulatedReviewMode()),
    exportMap,
    exportMarkdown,
    exportMarkdownFolder,
    exportOpml,
    exportJsonCanvas,
    exportSvg,
    exportPng,
    openSnapshotPanel,
    importMap,
    importMarkdown,
    importOpml,
    importJsonCanvas,
    toggleSidebar,
    toggleDetailsPanel,
    toggleMoreMenu,
    undoAndCloseMoreMenu: () => {
      undo();
      closeMoreMenu();
    },
    redoAndCloseMoreMenu: () => {
      redo();
      closeMoreMenu();
    },
    fitToGraph: () => fitToGraph(true),
    centerAndCloseMoreMenu: () => {
      centerSelected();
      closeMoreMenu();
    },
    openSettingsAndCloseMoreMenu: () => {
      openSettings();
      closeMoreMenu();
    },
    closeSettings,
    onColourSchemeChange: () => {
      const scheme = colourSchemes[els.colourSchemeInput.value] || colourSchemes.paper;
      pushHistory();
      state.settings.theme = scheme.theme;
      state.settings.background = scheme.background;
      applySettings();
      persistState();
    },
    onCalmModeChange: () => {
      pushHistory();
      state.settings.calmMode = els.calmModeInput.checked;
      layoutAnchor = null;
      applySettings();
      renderGraph();
      persistState();
      fitToGraph();
    },
    onLineThicknessInput: () => {
      pushHistory();
      state.settings.lineThickness = Number(els.lineThicknessInput.value);
      applySettings();
      renderGraph();
      persistState();
    },
    onConnectionTypeChange: () => {
      pushHistory();
      state.settings.connectionType = els.connectionTypeInput.value as MapSettings["connectionType"];
      applySettings();
      renderGraph();
      persistState();
    },
    onLineEndpointChange: () => {
      pushHistory();
      state.settings.lineEndpoint = els.lineEndpointInput.value as MapSettings["lineEndpoint"];
      applySettings();
      renderGraph();
      persistState();
    },
    resetViewAndCloseMoreMenu: () => {
      resetView();
      closeMoreMenu();
    },
    showMapView: () => switchMapWorkspace(false),
    showOutlineView: () => setStageView("outline"),
    showWalkView: () => setStageView("walk"),
    togglePresentationMode,
    previousWalkThought,
    nextWalkThought,
    showWalkThoughtOnMap,
    showDetailsTab: () => setDetailsTab("details"),
    showNotesTab: () => setDetailsTab("notes"),
    showLinksTab: () => setDetailsTab("links"),
    showSourcesTab: () => setDetailsTab("sources"),
    onTitleInput: () => renameSelected(els.titleInput.value),
    onKindChange: () => {
      const selected = getSelectedThought();
      if (!selected) return;
      if (els.kindInput.value === NEW_KIND_VALUE) {
        createKindFromPrompt({ assignToThoughtId: selected.id });
        return;
      }
      pushHistory();
      selected.kind = els.kindInput.value;
      touchThought(selected);
      render();
      persistState();
    },
    onKindDefaultClick: () => {
      const selected = getSelectedThought();
      if (!selected || state.defaultKindId === selected.kind) return;
      pushHistory();
      state.defaultKindId = selected.kind;
      render();
      persistState();
    },
    addKindFromSettings,
    onNewKindNameKeydown: (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      addKindFromSettings();
    },
    onTagChange: () => {
      const selected = getSelectedThought();
      if (!selected) return;
      pushHistory();
      selected.tags = normalizeTags(els.tagInput.value);
      touchThought(selected);
      render();
      persistState();
    },
    openNoteWorkspace,
    closeNoteWorkspace,
    onLinkSubmit: (event) => {
      event.preventDefault();
      const target = resolveLinkTarget(els.linkTargetInput.value);
      addLink(state.selectedId, target?.id || null, els.linkRelationInput.value as LinkRelation);
      if (target) els.linkTargetInput.value = "";
    },
    onConnectedThoughtSubmit: (event) => {
      event.preventDefault();
      const selected = getSelectedThought();
      const title = els.connectedThoughtTitleInput.value.trim();
      if (!selected || !title) return;
      els.connectedThoughtTitleInput.value = "";
      const relation = els.connectedThoughtRelationInput.value as LinkRelation;
      if (openTitleMatch(selected.id, title, relation)) return;
      addThought(title, selected.id, relation);
      setStatus("Connected thought created");
    },
    onAttachmentSubmit,
    renderRelationshipPreviews,
    onReviewModeChange,
    placeInboxThought,
    closeInboxReview,
    previousInboxReviewThought,
    nextInboxReviewThought,
    placeInboxReviewAsChild: () => placeInboxReviewThought("child-of"),
    placeInboxReviewAsParent: () => placeInboxReviewThought("parent-of"),
    placeInboxReviewRelated: () => placeInboxReviewThought("related"),
    keepInboxReviewThought,
    openReviewNote,
    fixCurrentReviewItem,
    closeCommandPalette,
    onCommandPaletteInput: () => {
      commandPaletteActiveIndex = 0;
      renderCommandPalette();
    },
    onCommandPaletteKeydown,
    createSnapshot,
    closeSnapshotPanel,
    deleteSelectedThought,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    clearHoverThought,
    onGraphContextMenu,
    onWheel,
    onNodeCreateSubmit,
    closeContextMenu,
    onLinkEditSubmit,
    unlinkContextLink,
    renderLinkRetargetOptions,
    retargetContextLink,
    onDocumentPointerMove,
    onDocumentPointerUp,
    onDocumentPointerDown,
    onKeyDown: (event) => {
      if (event.defaultPrevented || event.isComposing || els.shortcutGuide.open || els.writingPicker.open || els.viewPicker.open || els.connectDialog.open || els.pathDialog.open ||
        (CSS.supports("selector(:popover-open)") && document.querySelector("#writingPreferences:popover-open"))) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
          !isTextEditing(event.target) && !commandPaletteOpen && !snapshotPanelOpen &&
          !presentationMode && !inboxReviewOpen && els.settingsPage.hidden && els.contextMenu.hidden &&
          (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        moveVisit(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (canvasShortcut(event)) {
        event.preventDefault();
        return;
      }
      if (event.key === "Escape" && (els.sections.open || !els.contextMenu.hidden)) {
        els.sections.open = false;
        closeContextMenu();
        return;
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !isTextEditing(event.target)
        && !commandPaletteOpen && !snapshotPanelOpen && !presentationMode && !noteWorkspaceOpen && els.contextMenu.hidden) {
        event.preventDefault();
        startNote(els.newNote);
        return;
      }
      if (noteWorkspaceOpen && event.key === "Escape" && !commandPaletteOpen) {
        closeNoteWorkspace();
        return;
      }
      if (presentationMode && handlePresentationKeyDown(event)) return;
      if ((event.ctrlKey || event.metaKey) && (event.key.toLowerCase() === "p" || event.key === "/")) {
        event.preventDefault();
        openCommandPalette();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (event.shiftKey) focusQuickCapture();
        else showFinder();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && !isTextEditing(event.target)) {
        event.preventDefault();
        if (noteWorkspaceOpen) showFinder();
        else focusSearch();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !isTextEditing(event.target)) {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y" && !isTextEditing(event.target)) {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === "Escape") {
        const overlay = !els.settingsPage.hidden || commandPaletteOpen || snapshotPanelOpen || inboxReviewOpen || moreMenuOpen;
        if (!overlay && !sidebarHidden && !libraryPinned && !isMobileLayout()) {
          closeLibraryDrawer();
          focusCanvas();
        } else if (!overlay && !detailsHidden && !isMobileLayout() && els.detailsPanel.contains(event.target as Node)) {
          toggleDetailsPanel();
          focusCanvas();
        }
        closeCommandPalette();
        closeSnapshotPanel();
        closeNoteWorkspace();
        closeContextMenu();
        closeSettings();
        closeMoreMenu();
        closeInboxReview();
        closeMobilePanels();
        closeMobileCapture();
      }
    },
  });
  document.addEventListener("fullscreenchange", () => {
    if (presentationMode && !document.fullscreenElement) {
      exitPresentationMode({ exitFullscreen: false });
    }
  });
}
function setupResponsiveManagementSlots() {
  projectControlsHome = document.createComment("project-controls-home");
  els.projectControls.before(projectControlsHome);
  sidebarActionsHome = document.createComment("sidebar-actions-home");
  els.sidebarActions.before(sidebarActionsHome);
}

function isMobileLayout() {
  return mobileLayoutQuery.matches;
}

function syncResponsiveLayout() {
  const mobile = isMobileLayout();
  if (wasMobileLayout !== mobile) {
    if (mobile) {
      mobileLibraryOpen = false;
      mobileDetailsOpen = false;
    } else {
      mobileCaptureOpen = false;
    }
    wasMobileLayout = mobile;
  }
  moveManagementControls(mobile);
  renderPanelState();
  renderMobileCapture();
}

function moveManagementControls(mobile) {
  if (!projectControlsHome || !sidebarActionsHome) return;
  if (mobile) {
    els.mobileManagement.append(els.projectControls, els.sidebarActions);
    return;
  }

  projectControlsHome.after(els.projectControls);
  sidebarActionsHome.after(els.sidebarActions);
}

function measureGraph() {
  const bounds = els.graph.getBoundingClientRect();
  graphRect = {
    width: Math.max(bounds.width, 1),
    height: Math.max(bounds.height, 1),
  };
}

function readPanelWidth(side: PanelSide) {
  const rule = PANEL_WIDTH_RULES[side];
  try {
    const stored = Number(window.localStorage.getItem(rule.storageKey) ?? rule.defaultValue);
    if (Number.isFinite(stored)) return clamp(stored, rule.min, rule.max);
  } catch {
    // Layout preferences are optional; blocked storage should not affect the app.
  }
  return rule.defaultValue;
}

function applyPanelWidths() {
  clampPanelWidths();
  els.appShell.style.setProperty("--left-panel-width", `${panelWidths.left}px`);
  els.appShell.style.setProperty("--right-panel-width", `${panelWidths.right}px`);
  updatePanelResizeHandleValues();
}

function clampPanelWidths() {
  (Object.keys(PANEL_WIDTH_RULES) as PanelSide[]).forEach((side) => {
    const rule = PANEL_WIDTH_RULES[side];
    panelWidths[side] = clamp(panelWidths[side], rule.min, getPanelMaxWidth(side));
  });
}

function getPanelMaxWidth(side: PanelSide) {
  const rule = PANEL_WIDTH_RULES[side];
  const otherSide: PanelSide = side === "left" ? "right" : "left";
  const otherHidden = otherSide === "left" ? sidebarHidden : detailsHidden;
  const otherWidth = otherHidden || isMobileLayout() ? 0 : panelWidths[otherSide];
  const minimumStageWidth = 440;
  const available = window.innerWidth - otherWidth - minimumStageWidth;
  return Math.max(rule.min, Math.min(rule.max, available));
}

function updatePanelResizeHandleValues() {
  els.leftResizeHandle.setAttribute("aria-valuemin", String(PANEL_WIDTH_RULES.left.min));
  els.leftResizeHandle.setAttribute("aria-valuemax", String(getPanelMaxWidth("left")));
  els.leftResizeHandle.setAttribute("aria-valuenow", String(Math.round(panelWidths.left)));
  els.rightResizeHandle.setAttribute("aria-valuemin", String(PANEL_WIDTH_RULES.right.min));
  els.rightResizeHandle.setAttribute("aria-valuemax", String(getPanelMaxWidth("right")));
  els.rightResizeHandle.setAttribute("aria-valuenow", String(Math.round(panelWidths.right)));
}

function startPanelResize(event: PointerEvent, side: PanelSide) {
  if (isMobileLayout() || (side === "left" && sidebarHidden) || (side === "right" && detailsHidden)) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  panelResize = {
    side,
    startX: event.clientX,
    startWidth: panelWidths[side],
    pointerId: event.pointerId,
    handle,
  };
  handle.setPointerCapture(event.pointerId);
  document.body.classList.add("panel-resizing");
}

function onDocumentPointerMove(event: PointerEvent) {
  if (!panelResize) return;
  event.preventDefault();
  const deltaX = event.clientX - panelResize.startX;
  const width = panelResize.side === "left"
    ? panelResize.startWidth + deltaX
    : panelResize.startWidth - deltaX;
  setPanelWidth(panelResize.side, width);
}

function onDocumentPointerUp(event: PointerEvent) {
  if (!panelResize || event.pointerId !== panelResize.pointerId) return;
  try {
    panelResize.handle.releasePointerCapture(event.pointerId);
  } catch {
    // The pointer can already be released if the browser cancels the drag.
  }
  panelResize = null;
  document.body.classList.remove("panel-resizing");
  persistPanelWidths();
  refreshGraphAfterPanelChange();
}

function setPanelWidth(side: PanelSide, width: number) {
  const rule = PANEL_WIDTH_RULES[side];
  panelWidths[side] = clamp(width, rule.min, getPanelMaxWidth(side));
  applyPanelWidths();
  measureGraph();
  renderGraph();
}

function resetPanelWidth(side: PanelSide) {
  panelWidths[side] = PANEL_WIDTH_RULES[side].defaultValue;
  applyPanelWidths();
  persistPanelWidths();
  refreshGraphAfterPanelChange();
}

function persistPanelWidths() {
  try {
    (Object.keys(PANEL_WIDTH_RULES) as PanelSide[]).forEach((side) => {
      window.localStorage.setItem(PANEL_WIDTH_RULES[side].storageKey, String(Math.round(panelWidths[side])));
    });
  } catch {
    // Non-critical preference persistence.
  }
}

function render() {
  syncSelectedLink();
  renderProjectControls();
  applySettings();
  renderPanelState();
  renderMoreMenu();
  renderHistoryControls();
  renderThoughtList();
  renderDetails();
  renderStageView();
  renderOutline();
  renderWalk();
  renderNoteWorkspace();
  renderKindSettings();
  renderInboxReview();
  renderCommandPalette();
  renderSnapshotPanel();
  renderGraph();
}

function applySettings() {
  document.body.dataset.theme = state.settings.theme;
  document.body.dataset.background = state.settings.background;
  els.colourSchemeInput.value = getColourSchemeId(state.settings.theme, state.settings.background);
  els.calmModeInput.checked = state.settings.calmMode;
  els.lineThicknessInput.value = String(state.settings.lineThickness);
  els.lineThicknessValue.value = state.settings.lineThickness.toFixed(1);
  els.lineThicknessValue.textContent = `${state.settings.lineThickness.toFixed(1)} px`;
  els.connectionTypeInput.value = state.settings.connectionType;
  els.lineEndpointInput.value = state.settings.lineEndpoint;
}

function getColourSchemeId(theme, background) {
  const match = Object.entries(colourSchemes).find(([, scheme]) => scheme.theme === theme && scheme.background === background);
  if (match) return match[0];
  if (background === "eink") return "light-eink";
  if (background === "leaves") return "light-leaves";
  if (background === "fireflies") return "dark-fire";
  if (background === "starfield") return "dark-starfield";
  if (background === "high-contrast") return "high-contrast";
  if (background === "presentation") return "presentation";
  return theme === "dark" ? "dark-calm" : "light-mint";
}

function renderProjectControls() {
  const currentTemplate = els.templateSelect.value;
  const activeProject = getActiveProject();
  els.mapProject.textContent = activeProject.name;
  els.projectControls.classList.toggle("collapsed", !newProjectPanelOpen);
  els.newProjectPanel.hidden = !newProjectPanelOpen;
  els.newProjectToggleButton.textContent = newProjectPanelOpen ? "Cancel new project" : "New project";
  els.projectSelect.replaceChildren(
    ...appData.projects.map((project) => {
      const option = document.createElement("option");
      option.value = project.id;
      option.textContent = project.name;
      return option;
    }),
  );
  els.projectSelect.value = appData.activeProjectId;
  if (document.activeElement !== els.projectNameInput) {
    els.projectNameInput.value = activeProject.name;
  }
  els.templateSelect.replaceChildren(
    optionElement("", "Choose template"),
    ...templateCatalog.map((template) => optionElement(template.id, template.name)),
  );
  els.templateSelect.value = templateCatalog.some((template) => template.id === currentTemplate) ? currentTemplate : "";
}

function toggleNewProjectPanel() {
  newProjectPanelOpen = !newProjectPanelOpen;
  renderProjectControls();
  if (newProjectPanelOpen) {
    requestAnimationFrame(() => els.newProjectNameInput.focus());
  }
}

function switchProject(targetId?: string) {
  const nextProjectId = els.projectSelect.value;
  if (!nextProjectId || nextProjectId === appData.activeProjectId) return;
  rememberView();
  syncActiveProject();
  clearTimeout(saveTimer);
  appData.activeProjectId = nextProjectId;
  state = clone(getActiveProject().state);
  resetProjectSessionState();
  if (typeof targetId === "string") state.selectedId = targetId;
  render();
  if (!navigating) requestAnimationFrame(() => fitToGraph());
  persistState();
  setStatus("Project switched");
}

function createProjectFromSelectedTemplate() {
  const template = templateCatalog.find((item) => item.id === els.templateSelect.value);
  if (!template) return;
  rememberView();
  syncActiveProject();
  clearTimeout(saveTimer);
  const projectName = els.newProjectNameInput.value.trim() || template.name;
  const project = createProject(projectName, createTemplateState(template));
  appData.projects.push(project);
  appData.activeProjectId = project.id;
  state = clone(project.state);
  els.templateSelect.value = "";
  els.newProjectNameInput.value = "";
  newProjectPanelOpen = false;
  resetProjectSessionState();
  render();
  requestAnimationFrame(() => fitToGraph());
  persistState();
  els.manageProject.open = false;
  setStatus("Project created");
}

function renameActiveProject() {
  const project = getActiveProject();
  const name = els.projectNameInput.value.trim();
  if (!name || name === project.name) {
    els.projectNameInput.value = project.name;
    return;
  }
  project.name = name.slice(0, 80);
  project.updatedAt = new Date().toISOString();
  renderProjectControls();
  persistState();
  setStatus("Project renamed");
}

function resetProjectSessionState() {
  pinnedThoughtId = null;
  skippedLinks.clear();
  investigationRoute = null;
  if (draft) endInline();
  els.notePeek.hidden = true;
  layoutAnchor = null;
  stopFocusAnimation();
  clearPendingGraphTransition();
  closeContextMenu();
  els.sections.open = false;
  editor.reset();
  els.detailsPanel.parentElement.scrollTop = 0;
  lastNoteEdit = 0;
  undoStack = [];
  redoStack = [];
  showInboxOnly = false;
  focusPositions = null;
  walkStartId = null;
  hoverThoughtId = null;
  contextAnchorId = null;
  contextLinkId = null;
  selectedLinkId = null;
  els.searchInput.value = "";
  els.tagFilterInput.value = "";
}

function createTemplateState(template) {
  const rootId = `template-${template.id}-root`;
  const thoughts = [
    {
      id: rootId,
      title: template.root,
      kind: "project",
      note: `Starter map for ${template.name}.`,
      tags: normalizeTags(template.tags || []),
      attachments: [],
      updatedAt: new Date().toISOString(),
      x: 0,
      y: 0,
    },
  ];
  const links = [];
  const spacing = 210;
  const startX = -((template.children.length - 1) * spacing) / 2;

  template.children.forEach(([title, kind, note], index) => {
    const id = `template-${template.id}-${index + 1}`;
    thoughts.push({
      id,
      title,
      kind,
      note,
      tags: normalizeTags(template.tags || []),
      attachments: [],
      updatedAt: new Date().toISOString(),
      x: startX + index * spacing,
      y: 235,
    });
    links.push({ id: `template-${template.id}-link-${index + 1}`, from: rootId, to: id, type: "parent" });
  });

  if (template.children.length >= 4) {
    links.push({ id: `template-${template.id}-related-1`, from: `template-${template.id}-1`, to: `template-${template.id}-2`, type: "related" });
    links.push({ id: `template-${template.id}-related-2`, from: `template-${template.id}-3`, to: `template-${template.id}-4`, type: "related" });
  }

  return sanitizeState({
    kinds: clone(state?.kinds || seedState.kinds),
    defaultKindId: state?.defaultKindId || DEFAULT_KIND_ID,
    thoughts,
    links,
    selectedId: rootId,
    view: { x: 0, y: 0, scale: 1 },
    settings: clone(seedState.settings),
  });
}

function kindIcon(kind: string) {
  const icon = document.createElement("span");
  icon.className = "kind-symbol";
  icon.style.setProperty("--kind",getKindDisplayColor(kind));
  icon.innerHTML = '<svg viewBox="0 0 24 24" class="ui-icon"><path d="' + kindPath(kind) + '"/></svg>';
  return icon;
}

function updateLibrarySelection() {
  // A selection alone leaves the list order and any loaded pages intact.
  if (shelf === "recent" || els.searchInput.value) return renderThoughtList();
  recordVisit();
  for (const row of els.thoughtList.querySelectorAll<HTMLButtonElement>(".thought-row")) {
    row.classList.toggle("active", row.dataset.project === appData.activeProjectId && row.dataset.id === state.selectedId);
  }
}

function renderThoughtList() {
  const query = els.searchInput.value.trim().toLowerCase();
  const inboxThoughts = getInboxThoughts();
  const tags = getAllTags();
  const previousTag = els.tagFilterInput.value;
  els.tagFilterInput.replaceChildren(
    optionElement("", "All tags"),
    ...tags.map((tag) => optionElement(tag, `#${tag}`)),
  );
  els.tagFilterInput.value = tags.includes(previousTag) ? previousTag : "";
  const tagFilter = els.tagFilterInput.value;
  els.inboxCount.textContent = String(inboxThoughts.length);
  els.inboxFilterButton.classList.toggle("active", showInboxOnly);
  els.reviewButton.classList.toggle("active", inboxReviewOpen);
  recordVisit();
  els.libraryTabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.shelf === shelf)));
  const thoughts = findNotes(appData,state,query,shelf,recent,tagFilter,showInboxOnly);
  els.thoughtCount.textContent = String(thoughts.length);
  els.thoughtList.replaceChildren();
  let offset = 0;
  const more = document.createElement("button");
  more.type = "button";
  more.textContent = "Show more notes";
  more.onclick = appendBatch;
  function appendBatch() {
    more.remove();
    els.thoughtList.append(...thoughts.slice(offset,offset+100).map(match => {
      const {thought,projectId,project,kind: kindName,inbox} = match;
      const button = document.createElement("button");
      const active = projectId === appData.activeProjectId && thought.id === state.selectedId;
      button.dataset.project = projectId;
      button.dataset.id = thought.id;
      button.className = "thought-row" + (active ? " active" : "");
      button.type = "button";
      button.onclick = () => {
        closeLibraryDrawer();
        openVisit({projectId,id:thought.id});
        if (!isMobileLayout() && isInboxThought(thought.id) && detailsHidden) toggleDetailsPanel();
        if (!isMobileLayout() && sidebarHidden && stageView === "map") focusCanvas();
        if (query) els.searchInput.blur();
      };
      const dot = kindIcon(thought.kind);
      const text = document.createElement("span");
      text.className = "thought-row-text";
      const name = document.createElement("span");
      name.className = "thought-name";
      highlight(name, (thought.favorite ? "★ " : "") + thought.title, match.terms);
      const kind = document.createElement("span");
      kind.className = "thought-kind";
      kind.textContent = [match.approximate ? "Similar title" : "", query || shelf !== "all" ? project : "", inbox ? "Inbox" : ""]
        .filter(Boolean)
        .join(" · ");
      button.title = [thought.title, kindName, ...thought.tags].join(" · ");
      text.append(name);
      const hit = passageRange(match);
      if (hit) {
        const snippet = document.createElement("span");
        snippet.className = "result-excerpt";
        highlight(snippet, excerpt(thought.note, hit, 18), match.terms);
        text.append(snippet);
      }
      if (kind.textContent) text.append(kind);
      button.append(dot, text);
      return button;
    }));
    offset += 100;
    if (offset < thoughts.length) els.thoughtList.append(more);
  }
  appendBatch();
  if (!thoughts.length) els.thoughtList.textContent = query || tagFilter ? "No matching thoughts."
    : showInboxOnly ? "Your inbox is empty."
    : shelf === "favorites" ? "Use the star above a note to save it here." : "No notes yet.";
}

function renderDetails() {
  refreshInvestigation();
  renderBrowseBar();
  const selected = getSelectedThought();
  els.detailsEmpty.hidden = Boolean(selected);
  els.detailsPanel.hidden = !selected;
  els.stagePrompt.hidden = Boolean(selected);
  renderDetailsTabs();
  if (!selected) return;

  els.favoriteButton.setAttribute("aria-pressed",String(!!selected.favorite));
  els.favoriteButton.title = selected.favorite ? "Remove from favorites" : "Add to favorites";
  els.favoriteButton.setAttribute("aria-label",els.favoriteButton.title);
  els.noteTags.textContent = selected.tags.length ? selected.tags.map(tag => "#" + tag).join("  ") : "Add tags";
  els.selectedType.textContent = getKindName(selected.kind);
  const selectedKindColor = getKindDisplayColor(selected.kind);
  els.selectedType.style.background = colorWithAlpha(selectedKindColor, isEinkTheme() ? 0.12 : 0.14);
  els.selectedType.style.color = selectedKindColor;
  if (els.titleInput.value !== selected.title) els.titleInput.value = selected.title;
  resizeTitle();
  renderKindInspector(selected);
  els.tagInput.value = selected.tags.join(", ");
  editor.load(selected, appData.activeProjectId);
  els.openNoteWorkspaceButton.disabled = false;

  if (activeDetailsTab === "links" || activeDetailsTab === "details") renderLinkChoices(selected);
  const connected = getConnections(selected.id);
  els.connectionCount.textContent = String(connected.length);
  const shortcuts = els.noteConnections;
  shortcuts.replaceChildren();
  els.shortcutCount.textContent = String(connected.length);
  els.connectionList.replaceChildren(
    ...connected.map(({ linkId, linkName, thought, role }) => {
      const item = document.createElement("div");
      item.className = "connection-item connection-row";
      if (linkName) item.title = linkName;

      const openButton = document.createElement("button");
      openButton.className = "connection-open";
      openButton.type = "button";
      openButton.addEventListener("click", () => selectThought(thought.id));

      const dot = document.createElement("span");
      dot.className = "thought-dot";
      dot.style.background = getKindDisplayColor(thought.kind);
      const name = document.createElement("span");
      name.className = "thought-name";
      name.textContent = thought.title;
      const roleBadge = document.createElement("span");
      roleBadge.className = "relation-badge";
      roleBadge.textContent = getConnectionRoleLabel(role);
      openButton.append(dot, name, roleBadge);
      const shortcut = openButton.cloneNode(true) as HTMLButtonElement;
      shortcut.onclick = () => selectThought(thought.id);
      shortcut.title = linkName || thought.title;
      shortcuts.append(shortcut);

      const unlinkButton = document.createElement("button");
      unlinkButton.className = "connection-unlink";
      unlinkButton.type = "button";
      unlinkButton.textContent = "Remove";
      unlinkButton.title = `Remove the connection between ${selected.title} and ${thought.title}`;
      unlinkButton.addEventListener("click", () => removeConnection(linkId));

      const editButton = document.createElement("button");
      editButton.className = "connection-action connection-edit";
      editButton.type = "button";
      editButton.textContent = "Edit";
      editButton.title = `Edit the connection between ${selected.title} and ${thought.title}`;
      editButton.addEventListener("click", () => openLinkContextMenuFromElement(linkId, editButton));

      unlinkButton.classList.add("connection-action");
      item.append(openButton, editButton, unlinkButton);
      return item;
    }),
  );
  renderMentionPanels(selected);
  renderAttachmentPanel(selected);
}

function ensureWalkStart() {
  const graphIds = new Set(getGraphThoughts().map((thought) => thought.id));
  if (walkStartId && graphIds.has(walkStartId)) return;
  walkStartId = getPreferredWalkStartId();
}

function getPreferredWalkStartId(): string | null {
  const selected = state.selectedId ? getThought(state.selectedId) : null;
  return selected && !isInboxThought(selected.id) ? selected.id : null;
}

function refreshInvestigation() {
  const pinned = getThought(pinnedThoughtId);
  const selected = getSelectedThought();
  if (pinnedThoughtId && (!pinned || !selected)) {
    pinnedThoughtId = null;
    renderStageView();
  }
  if (!pinned || pinned.id === selected?.id || traceDestination !== selected?.id) skippedLinks.clear();
  traceDestination = selected?.id ?? null;
  if (skippedLinks.size) {
    const existing = new Set(state.links.map(link => link.id));
    for (const id of skippedLinks) if (!existing.has(id)) skippedLinks.delete(id);
  }
  investigationRoute = renderInvestigation(els, state, pinned, selected, getThoughtByTitle, skippedLinks);
}

function switchMapWorkspace(investigate: boolean) {
  closeMoreMenu();
  if (investigate && !getSelectedThought()) {
    focusSearch();
    return;
  }
  pinnedThoughtId = investigate ? state.selectedId : null;
  setStageView("map");
  refreshInvestigation();
  renderStageView();
  renderGraph();
  focusCanvas();
}

function setStageView(view: StageViewId) {
  closeMoreMenu();
  if (stageView === view) {
    if (view === "walk") {
      ensureWalkStart();
      renderWalk();
    }
    return;
  }
  const leavingWalk = stageView === "walk" && view !== "walk";
  if (view === "walk") ensureWalkStart();
  if (leavingWalk && !presentationMode) walkStartId = null;
  stageView = view;
  renderStageView();
  if (view === "outline") {
    renderOutline();
    return;
  }
  if (view === "walk") {
    renderWalk();
    return;
  }
  requestAnimationFrame(() => {
    measureGraph();
    renderGraph();
  });
}

function renderStageView() {
  const outlineActive = stageView === "outline";
  const walkActive = stageView === "walk";
  const nonMapActive = outlineActive || walkActive;
  els.mapStage.classList.toggle("outline-mode", outlineActive);
  els.mapStage.classList.toggle("walk-mode", walkActive);
  els.outlineView.hidden = !outlineActive;
  els.walkView.hidden = !walkActive;
  const investigating = !!pinnedThoughtId && !nonMapActive;
  els.mapStage.classList.toggle("investigating", investigating);
  for (const [button, active] of [
    [els.mapViewButton, !nonMapActive && !investigating],
    [els.investigateMode, investigating],
    [els.outlineViewButton, outlineActive],
    [els.walkViewButton, walkActive],
  ] as const) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  els.graph.setAttribute("aria-hidden", String(nonMapActive));
  els.fitButton.disabled = nonMapActive;
  els.fitButton.title = nonMapActive ? "Switch to map view to fit the map" : "Fit map";
  els.fitButton.setAttribute("aria-label", els.fitButton.title);
  els.zoomFactor.hidden = nonMapActive;
  els.stagePrompt.hidden = nonMapActive || Boolean(getSelectedThought());
  renderBrowseBar();
}

function renderBrowseBar() {
  const selected = getSelectedThought();
  const browse = selected && stageView === "map" && !presentationMode &&
    (isMobileLayout() ? !mobileDetailsOpen && !mobileLibraryOpen : detailsHidden);
  els.browseBar.hidden = !browse;
  if (noteWorkspaceOpen) {
    const status = els.noteEditor.querySelector(".writing-status");
    if (els.backButton.parentElement !== status) status.prepend(els.backButton, els.forwardButton);
  } else if (browse && pinnedThoughtId) {
    els.browseBar.hidden = true;
    if (els.backButton.parentElement !== els.traceBar) els.traceBar.prepend(els.backButton, els.forwardButton);
  } else if (browse) {
    els.openSelection.textContent = (selected.note ? "Open · " : "Write · ") + selected.title;
    if (els.backButton.parentElement !== els.browseBar) els.browseBar.prepend(els.backButton, els.forwardButton);
  } else if (els.backButton.parentElement !== els.favoriteButton.parentElement) {
    els.favoriteButton.before(els.backButton, els.forwardButton);
  }
}

function renderOutline() {
  if (stageView !== "outline") return;
  const project = getActiveProject();
  const graphThoughts = getGraphThoughts().slice().sort(compareThoughtsByTitle);
  const inboxThoughts = getInboxThoughts().slice().sort(compareThoughtsByTitle);
  const roots = getOutlineRoots(graphThoughts);
  const outlineContext = createOutlineContext();
  const rootNodes = roots.map((thought) => buildOutlineNode(thought, new Set(), outlineContext, null));
  const otherPlaced = graphThoughts
    .filter((thought) => !outlineContext.placedIds.has(thought.id))
    .map((thought) => buildOutlineNode(thought, new Set(), outlineContext, null));
  const sections = [
    createOutlineSection("Map roots", rootNodes),
    createOutlineSection("Other placed thoughts", otherPlaced),
    createOutlineThoughtSection("Inbox", inboxThoughts),
  ].filter(Boolean);

  els.outlineTitle.textContent = project.name;
  els.outlineSummary.textContent = `${graphThoughts.length} placed · ${inboxThoughts.length} inbox`;
  els.outlineTree.replaceChildren(
    ...(sections.length
      ? sections
      : [outlineEmptyState("No thoughts yet")]),
  );
}

function getOutlineRoots(graphThoughts: Thought[]): Thought[] {
  const graphIds = new Set(graphThoughts.map((thought) => thought.id));
  const childIds = new Set(
    state.links
      .filter((link) => link.type !== "related" && graphIds.has(link.from) && graphIds.has(link.to))
      .map((link) => link.to),
  );
  const roots = graphThoughts.filter((thought) => !childIds.has(thought.id));
  if (roots.length) return roots;
  const selected = state.selectedId ? getThought(state.selectedId) : null;
  return selected && graphIds.has(selected.id) ? [selected] : graphThoughts.slice(0, 1);
}

function createOutlineContext() {
  return {
    placedIds: new Set<string>(),
    placedUnder: new Map<string, string>(),
  };
}

function buildOutlineNode(thought: Thought, ancestors: Set<string>, context, parent: Thought | null) {
  const placedUnder = context.placedUnder.get(thought.id) || "";
  if (context.placedIds.has(thought.id)) {
    return {
      thought,
      children: [],
      reference: true,
      referenceText: placedUnder ? `shown under ${placedUnder}` : "shown above",
    };
  }

  const nextAncestors = new Set(ancestors);
  const repeated = nextAncestors.has(thought.id);
  if (repeated) {
    return {
      thought,
      children: [],
      reference: true,
      referenceText: "cycle reference",
    };
  }

  context.placedIds.add(thought.id);
  context.placedUnder.set(thought.id, parent?.title || "Map roots");
  nextAncestors.add(thought.id);
  return {
    thought,
    reference: false,
    referenceText: "",
    children: getChildThoughts(thought.id)
      .slice()
      .sort(compareThoughtsByTitle)
      .map((child) => buildOutlineNode(child, nextAncestors, context, thought)),
  };
}

function createOutlineSection(title: string, nodes) {
  if (!nodes.length) return null;
  const section = document.createElement("section");
  section.className = "outline-section";
  const heading = document.createElement("div");
  heading.className = "outline-section-heading";
  heading.append(spanText(title), spanText(String(nodes.length)));
  const list = document.createElement("div");
  list.className = "outline-list";
  nodes.forEach((node) => list.append(createOutlineNodeElement(node, 0)));
  section.append(heading, list);
  return section;
}

function createOutlineThoughtSection(title: string, thoughts: Thought[]) {
  if (!thoughts.length) return null;
  const section = document.createElement("section");
  section.className = "outline-section";
  const heading = document.createElement("div");
  heading.className = "outline-section-heading";
  heading.append(spanText(title), spanText(String(thoughts.length)));
  const list = document.createElement("div");
  list.className = "outline-list";
  thoughts.forEach((thought) => {
    list.append(createOutlineThoughtRow(thought, 0));
  });
  section.append(heading, list);
  return section;
}

function createOutlineNodeElement(node, depth: number) {
  const item = document.createElement("div");
  item.className = "outline-node";
  item.append(createOutlineThoughtRow(node.thought, depth, node));
  if (node.children.length) {
    const children = document.createElement("div");
    children.className = "outline-children";
    node.children.forEach((child) => children.append(createOutlineNodeElement(child, depth + 1)));
    item.append(children);
  }
  return item;
}

function createOutlineThoughtRow(thought: Thought, depth: number, node = null) {
  const reference = Boolean(node?.reference);
  const row = document.createElement("button");
  row.className = `outline-row${thought.id === state.selectedId ? " active" : ""}${reference ? " reference" : ""}`;
  row.type = "button";
  row.style.setProperty("--outline-indent", `${10 + depth * 24}px`);
  row.addEventListener("click", () => selectThought(thought.id));

  const dot = document.createElement("span");
  dot.className = "thought-dot";
  dot.style.background = getKindDisplayColor(thought.kind);

  const copy = document.createElement("span");
  copy.className = "outline-row-copy";
  const title = document.createElement("span");
  title.className = "outline-row-title";
  title.textContent = thought.title;
  const meta = document.createElement("span");
  meta.className = "outline-row-meta";
  meta.textContent = getOutlineMeta(thought, node?.referenceText || "");
  copy.append(title, meta);

  const count = document.createElement("span");
  count.className = "outline-row-count";
  const childCount = getChildThoughts(thought.id).length;
  count.textContent = !reference && childCount ? String(childCount) : "";
  count.setAttribute("aria-hidden", "true");

  row.append(dot, copy, count);
  return row;
}

function getOutlineMeta(thought: Thought, referenceText = "") {
  const parts = [getKindName(thought.kind)];
  if (thought.tags[0]) parts.push(`#${thought.tags[0]}`);
  const relatedCount = getRelatedThoughts(thought.id).length;
  if (relatedCount) parts.push(`${relatedCount} beside`);
  if (isInboxThought(thought.id)) parts.push("inbox");
  if (referenceText) parts.push(referenceText);
  return parts.join(" · ");
}

function outlineEmptyState(message: string) {
  const empty = document.createElement("div");
  empty.className = "outline-empty";
  empty.textContent = message;
  return empty;
}

function renderWalk() {
  if (stageView !== "walk") return;
  const path = getWalkPath();
  const selected = state.selectedId ? getThought(state.selectedId) : null;
  const active = selected && path.some((thought) => thought.id === selected.id)
    ? selected
    : path[0] || null;
  if (active && active.id !== state.selectedId) {
    state.selectedId = active.id;
    renderThoughtList();
    renderDetails();
    persistState();
  }
  const activeIndex = active ? path.findIndex((thought) => thought.id === active.id) : -1;
  els.walkTitle.textContent = active?.title || "No thoughts yet";
  els.walkProgress.textContent = active ? `${activeIndex + 1} of ${path.length}` : "0 of 0";
  els.walkMeta.textContent = active
    ? [getKindName(active.kind), active.tags.map((tag) => `#${tag}`).join(" "), getConnections(active.id).length ? `${getConnections(active.id).length} connected` : ""]
      .filter(Boolean)
      .join(" · ")
    : "";
  els.walkNote.innerHTML = active?.note?.trim()
    ? renderMarkdown(active.note, getThoughtByTitle)
    : '<p class="note-empty">No note yet.</p>';
  els.walkContext.replaceChildren(...(active ? createWalkContextButtons(active) : []));
  els.walkPrevButton.disabled = activeIndex <= 0;
  els.walkNextButton.disabled = activeIndex < 0 || activeIndex >= path.length - 1;
  els.walkMapButton.disabled = !active;
}

function getWalkPath(): Thought[] {
  const graphThoughts = getGraphThoughts();
  if (!graphThoughts.length) return getInboxThoughts().slice().sort(compareThoughtsByTitle);
  const orderedGraphThoughts = graphThoughts.slice().sort(compareThoughtsByTitle);
  const start = walkStartId ? getThought(walkStartId) : null;
  const path: Thought[] = [];
  const visited = new Set<string>();
  const walk = (thought: Thought) => {
    if (!thought || visited.has(thought.id)) return;
    visited.add(thought.id);
    path.push(thought);
    getChildThoughts(thought.id)
      .slice()
      .sort(compareThoughtsByTitle)
      .forEach(walk);
  };
  if (start && !isInboxThought(start.id)) walk(start);
  getWalkRoots(orderedGraphThoughts).forEach(walk);
  orderedGraphThoughts.forEach(walk);
  return path;
}

function getWalkRoots(graphThoughts: Thought[]): Thought[] {
  const graphIds = new Set(graphThoughts.map((thought) => thought.id));
  const childIds = new Set(
    state.links
      .filter((link) => link.type !== "related" && graphIds.has(link.from) && graphIds.has(link.to))
      .map((link) => link.to),
  );
  const roots = graphThoughts.filter((thought) => !childIds.has(thought.id));
  return roots.length ? roots : graphThoughts.slice(0, 1);
}

function createWalkContextButtons(active: Thought): HTMLElement[] {
  const groups = [
    ["Above", getParentThoughts(active.id)],
    ["Below", getChildThoughts(active.id)],
    ["Beside", getRelatedThoughts(active.id)],
  ] as [string, Thought[]][];
  return groups.flatMap(([label, thoughts]) => thoughts.slice().sort(compareThoughtsByTitle).map((thought) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "walk-context-item";
    button.addEventListener("click", () => {
      selectThought(thought.id, { center: false });
      renderWalk();
    });
    const dot = document.createElement("span");
    dot.className = "thought-dot";
    dot.style.background = getKindDisplayColor(thought.kind);
    const title = document.createElement("span");
    title.textContent = thought.title;
    const badge = document.createElement("span");
    badge.className = "relation-badge";
    badge.textContent = label;
    button.append(dot, title, badge);
    return button;
  }));
}

function previousWalkThought() {
  moveWalkThought(-1);
}

function nextWalkThought() {
  moveWalkThought(1);
}

function moveWalkThought(direction: number) {
  const path = getWalkPath();
  if (!path.length) return;
  const index = Math.max(0, path.findIndex((thought) => thought.id === state.selectedId));
  const next = path[clamp(index + direction, 0, path.length - 1)];
  if (!next) return;
  selectThought(next.id, { center: false });
  renderWalk();
}

function showWalkThoughtOnMap() {
  if (!state.selectedId) return;
  setStageView("map");
  centerSelected();
}

function togglePresentationMode() {
  if (presentationMode) {
    exitPresentationMode();
  } else {
    enterPresentationMode();
  }
}

function enterPresentationMode() {
  if (presentationMode) return;
  presentationSnapshot = {
    stageView,
    walkStartId,
    sidebarHidden,
    detailsHidden,
    mobileLibraryOpen,
    mobileDetailsOpen,
    mobileCaptureOpen,
  };
  presentationMode = true;
  sidebarHidden = true;
  detailsHidden = true;
  mobileLibraryOpen = false;
  mobileDetailsOpen = false;
  mobileCaptureOpen = false;
  closeCommandPalette();
  closeSnapshotPanel();
  closeNoteWorkspace();
  closeContextMenu();
  closeSettings();
  closeMoreMenu();
  closeInboxReview();
  closeMobilePanels();
  closeMobileCapture();
  walkStartId = getPreferredWalkStartId();
  setStageView("walk");
  renderPanelState();
  renderWalk();
  requestAnimationFrame(() => {
    measureGraph();
    renderGraph();
  });
  document.documentElement.requestFullscreen?.().catch(() => undefined);
}

function exitPresentationMode(options: { exitFullscreen?: boolean } = {}) {
  if (!presentationMode) return;
  const snapshot = presentationSnapshot;
  presentationMode = false;
  presentationSnapshot = null;
  if (snapshot) {
    walkStartId = snapshot.walkStartId;
    sidebarHidden = snapshot.sidebarHidden;
    detailsHidden = snapshot.detailsHidden;
    mobileLibraryOpen = snapshot.mobileLibraryOpen;
    mobileDetailsOpen = snapshot.mobileDetailsOpen;
    mobileCaptureOpen = snapshot.mobileCaptureOpen;
    setStageView(snapshot.stageView);
  }
  renderPanelState();
  refreshGraphAfterPanelChange();
  if (options.exitFullscreen !== false && document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => undefined);
  }
}

function handlePresentationKeyDown(event: KeyboardEvent): boolean {
  if (isTextEditing(event.target)) return false;
  if (event.key === "Escape") {
    event.preventDefault();
    exitPresentationMode();
    return true;
  }
  if (["ArrowRight", "PageDown", " "].includes(event.key)) {
    event.preventDefault();
    movePresentationThought(1);
    return true;
  }
  if (["ArrowLeft", "PageUp"].includes(event.key)) {
    event.preventDefault();
    movePresentationThought(-1);
    return true;
  }
  if (event.key.toLowerCase() === "m") {
    event.preventDefault();
    togglePresentationMapView();
    return true;
  }
  return false;
}

function movePresentationThought(direction: number) {
  if (stageView !== "walk") setStageView("walk");
  moveWalkThought(direction);
}

function togglePresentationMapView() {
  if (stageView === "walk") {
    showWalkThoughtOnMap();
    return;
  }
  setStageView("walk");
  renderWalk();
}

function spanText(text: string) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

function compareThoughtsByTitle(a: Thought, b: Thought) {
  return a.title.localeCompare(b.title);
}

function renderLinkChoices(selected: Thought) {
  const candidates = state.thoughts.filter((thought) => thought.id !== selected.id).sort((a, b) => a.title.localeCompare(b.title));
  const linkTargetValue = els.linkTargetInput.value;
  const placeTargetId = els.placeTargetInput.value;
  els.linkTargetOptions.replaceChildren(
    ...candidates.map((thought) => {
      const option = document.createElement("option");
      option.value = thought.title;
      option.label = getKindName(thought.kind);
      option.dataset.id = thought.id;
      return option;
    }),
  );
  if (linkTargetValue && !resolveLinkTarget(linkTargetValue, candidates)) els.linkTargetInput.value = "";
  els.placeTargetInput.replaceChildren(
    ...candidates.map((thought) => {
      const option = document.createElement("option");
      option.value = thought.id;
      option.textContent = thought.title;
      return option;
    }),
  );
  if (candidates.some((thought) => thought.id === placeTargetId)) els.placeTargetInput.value = placeTargetId;
  const isInbox = isInboxThought(selected.id);
  els.inboxPlacementPanel.hidden = !isInbox || !candidates.length;
  els.linkForm.hidden = isInbox && candidates.length > 0;
  els.linkTargetInput.disabled = !candidates.length;
  els.linkRelationInput.disabled = !candidates.length;
  els.linkSubmitButton.disabled = !candidates.length;
  els.connectedThoughtSubmitButton.disabled = !selected;
  els.placeTargetInput.disabled = !candidates.length;
  els.placeRelationInput.disabled = !candidates.length;
  els.placeThoughtButton.disabled = !candidates.length;
  renderRelationshipPreviews();
}

function setDetailsTab(tab: DetailsTabId) {
  els.sections.open = false;
  if (tab !== activeDetailsTab && activeDetailsTab === "notes") editor.remember();
  if (tab !== "notes") els.detailsPanel.parentElement.scrollTop = 0;
  activeDetailsTab = tab;
  const selected = getSelectedThought();
  if (selected && (tab === "links" || tab === "details")) renderLinkChoices(selected);
  renderDetailsTabs();
  if (tab === "notes") editor.restore();
}

function renderDetailsTabs() {
  const tabs: { id: DetailsTabId; button: HTMLButtonElement; panel: HTMLElement }[] = [
    { id: "details", button: els.detailsTabDetails, panel: els.detailsTabPanelDetails },
    { id: "notes", button: els.detailsTabNotes, panel: els.detailsTabPanelNotes },
    { id: "links", button: els.detailsTabLinks, panel: els.detailsTabPanelLinks },
    { id: "sources", button: els.detailsTabSources, panel: els.detailsTabPanelSources },
  ];
  tabs.forEach(({ id, button, panel }) => {
    const active = id === activeDetailsTab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    if (active) els.sectionLabel.textContent = button.textContent;
    button.tabIndex = 0;
    panel.hidden = !active;
  });
}

let lastNoteEdit = 0;

function updateSelectedNote(value: string) {
  const selected = getSelectedThought();
  if (!selected || selected.note === value) return;
  // CodeMirror owns typing history. Group bursts for the map-wide undo stack.
  const now = Date.now();
  if (now - lastNoteEdit > 800) pushHistory();
  lastNoteEdit = now;
  selected.note = value;
  touchThought(selected);
  if (els.searchInput.value) renderThoughtList();
  renderMentionPanels(selected);
  persistState();
}

function touchThought(thought: Thought) {
  thought.updatedAt = new Date().toISOString();
}

function openNoteWorkspace() {
  const selected = getSelectedThought();
  if (!selected) {
    setStatus("Select a thought first");
    return;
  }
  noteWorkspaceOpen = true;
  closeContextMenu();
  closeMoreMenu();
  closeMobileCapture();
  renderNoteWorkspace();
  requestAnimationFrame(editor.focus);
}

function closeNoteWorkspace() {
  if (!noteWorkspaceOpen) return;
  noteWorkspaceOpen = false;
  renderNoteWorkspace();
  if (stageView === "map" && (isMobileLayout() ? !mobileDetailsOpen : detailsHidden)) focusCanvas();
  else if (activeDetailsTab === "notes" && !presentationMode) editor.focus();
  else els.openNoteWorkspaceButton.focus({ preventScroll: true });
}

function renderNoteWorkspace() {
  const selected = getSelectedThought();
  const open = noteWorkspaceOpen && Boolean(selected);
  if (noteWorkspaceOpen && !selected) noteWorkspaceOpen = false;
  if (open) els.noteWorkspace.hidden = false;
  els.appShell.inert = open;
  document.body.classList.toggle("note-workspace-open", open);
  editor.move(open ? els.noteWorkspaceInput : els.noteSlot);
  renderBrowseBar();
  if (!open) els.noteWorkspace.hidden = true;
  if (open && els.noteWorkspaceTitle.value !== selected.title) els.noteWorkspaceTitle.value = selected.title;
}

function renderKindInspector(selected) {
  const options = state.kinds.map((kind) => optionElement(kind.id, kind.name));
  const divider = optionElement("", "──────────");
  divider.disabled = true;
  els.kindInput.replaceChildren(...options, divider, optionElement(NEW_KIND_VALUE, "+ New type"));
  els.kindInput.value = selected.kind;
  const isDefault = state.defaultKindId === selected.kind;
  els.kindDefaultButton.classList.toggle("active", isDefault);
  els.kindDefaultButton.disabled = isDefault;
  els.kindDefaultButton.textContent = isDefault ? "Default" : "Set default";
}

function renderKindSettings() {
  els.newKindColorInput.value = getNextKindColor();
  els.kindList.replaceChildren(
    ...state.kinds.map((kind, index) => {
      const row = document.createElement("div");
      row.className = "kind-row";

      const defaultInput = document.createElement("input");
      defaultInput.type = "radio";
      defaultInput.name = "defaultKind";
      defaultInput.checked = kind.id === state.defaultKindId;
      defaultInput.title = `Use ${kind.name} by default`;
      defaultInput.setAttribute("aria-label", `Use ${kind.name} by default`);
      defaultInput.addEventListener("change", () => setDefaultKind(kind.id));

      const colorInput = document.createElement("input");
      colorInput.type = "color";
      colorInput.value = kind.color;
      colorInput.title = `${kind.name} colour`;
      colorInput.setAttribute("aria-label", `${kind.name} colour`);
      colorInput.addEventListener("change", () => updateKindColor(kind.id, colorInput.value));

      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.maxLength = 32;
      nameInput.value = kind.name;
      nameInput.setAttribute("aria-label", "Type name");
      nameInput.addEventListener("change", () => renameKind(kind.id, nameInput.value));

      const upButton = document.createElement("button");
      upButton.type = "button";
      upButton.textContent = "Up";
      upButton.title = `Move ${kind.name} up`;
      upButton.disabled = index === 0;
      upButton.addEventListener("click", () => moveKind(kind.id, -1));

      const downButton = document.createElement("button");
      downButton.type = "button";
      downButton.textContent = "Down";
      downButton.title = `Move ${kind.name} down`;
      downButton.disabled = index === state.kinds.length - 1;
      downButton.addEventListener("click", () => moveKind(kind.id, 1));

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "kind-delete-button";
      deleteButton.textContent = "Delete";
      deleteButton.title = `Delete ${kind.name}`;
      deleteButton.disabled = state.kinds.length <= 1;
      deleteButton.addEventListener("click", () => deleteKind(kind.id));

      row.append(defaultInput, colorInput, nameInput, upButton, downButton, deleteButton);
      return row;
    }),
  );
}

function compactMap() {
  return graphRect.width < 600;
}

function renderViewport() {
  const { x, y, scale } = state.view;
  els.viewport.setAttribute("transform", "translate(" + (graphRect.width / 2 + x) + " " + (graphRect.height / 2 + y) + ") scale(" + scale + ")");
  const zoomPercent = Math.round(state.view.scale * 100);
  if (els.zoomFactor.value === zoomPercent + "%") return;
  const zoomLabel = `Zoom ${zoomPercent}%`;
  els.zoomFactor.value = `${zoomPercent}%`;
  els.zoomFactor.setAttribute("aria-label", zoomLabel);
  els.zoomFactor.title = zoomLabel;
}

let renderedPositions: PositionMap | null = null;

function renderGraph(highlightsOnly = false) {
  const depth = els.depthToggle;
  depth.querySelector("span").textContent = directView() ? "Follow" : "Depth";
  depth.hidden = !isCalmMode() || !getGraphFocusId();
  const connected = connectedView();
  for (const button of depth.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.depth === String(mapDepth(state.settings))));
  }
  els.connectMenu.disabled = !state.selectedId;
  els.focusBranch.disabled = !getGraphFocusId();
  els.followSelection.textContent = directView() ? "Stop following links" : "Follow direct links";
  els.followSelection.hidden = !isCalmMode();
  els.arrangeButton.hidden = directView();
  renderViewport();
  const branch = renderGraphView({
    highlightsOnly: highlightsOnly && connected && !!focusPositions && renderedPositions === focusPositions,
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
    getCalmDepthStyles: displayedDepthStyles,
    getPreviewFamilyIds,
    getGraphRenderThoughts,
    getGraphRenderNodeBox,
    getLinkDirectionText,
    getKindName,
    getKindColor: getKindDisplayColor,
    isCalmMode,
    isMobileLayout: compactMap,
    isInboxThought,
    svg,
  });
  if (pinnedThoughtId && stageView === "map" && !presentationMode) {
    els.graph.style.setProperty("--trace-width", state.settings.lineThickness + 1 + "px");
    const ids = new Set(investigationRoute?.ids);
    const links = new Set(investigationRoute?.links.map(link => link.id));
    for (const node of els.nodesLayer.querySelectorAll<SVGGElement>(".node")) {
      node.toggleAttribute("data-pinned", node.dataset.id === pinnedThoughtId);
      node.toggleAttribute("data-traced", ids.has(node.dataset.id));
    }
    for (const edge of els.linksLayer.querySelectorAll<SVGGElement>(".link-group")) {
      edge.toggleAttribute("data-traced", links.has(edge.dataset.linkId));
    }
  }
  renderedPositions = focusPositions;
  const selected = getSelectedThought();
  let status = selected ? selected.title + " · " + getKindName(selected.kind) : "No thought selected";
  if (branch) {
    status += branch.open ? ". Branch expanded" : ". Branch collapsed";
    if (!branch.open && branch.count) status += ", " + branch.count + " hidden";
  }
  if (els.mapStatus.textContent !== status) els.mapStatus.textContent = status;
}

function getNodeBox(id) {
  return calculateNodeBox({
    id,
    selectedId: connectedView() ? null : state.selectedId,
    thought: getThought(id),
    isConnected: connectedView() || Boolean(state.selectedId && getConnectedThoughts(state.selectedId).some((thought) => thought.id === id)),
    depthEffects: isCalmMode(),
    mobile: compactMap(),
    isInboxThought,
    getKindName,
  });
}

function getGraphRenderNodeBox(id) {
  return graphEffects.dimThoughts.get(id)?.box || getNodeBox(id);
}

function directView() {
  return isCalmMode() && state.settings.directOnly && !!getGraphFocusId();
}

// Reserve space for collapsed cards as well, so revealing a branch never
// rearranges its neighbors or places a newly created thought over a hidden one.
function layoutCards() {
  const id = getGraphFocusId();
  const group = connectedView() && id ? explorationFor(id).distance : null;
  return getGraphThoughts().filter(t => !group || group.has(t.id) || t.standalone && !getConnections(t.id).length);
}

function saveLayout(positions: PositionMap) {
  const cards = layoutCards();
  for (const card of cards) {
    const pos = positions.get(card.id);
    if (pos) card.mapPosition = { x: pos.x, y: pos.y };
  }
  return cards;
}

function cardBounds(t: Thought) {
  const { width, height } = getNodeBox(t.id);
  const { x, y } = t.mapPosition || t;
  return { x, y, width, height };
}

function placeLinkedCard(anchor: Thought, target: Thought, relation: LinkRelation, cards: Thought[], drop?: Point | null) {
  target.mapPosition = placeCard(cardBounds(anchor), getNodeBox(target.id), cards.map(cardBounds), relation, drop);
}

function joinLayout(anchor: Thought, target: Thought, relation: LinkRelation, cards: Thought[]) {
  if (isInboxThought(anchor.id) && !isInboxThought(target.id)) {
    const reverse = relation === "related" ? relation : relation === "parent-of" ? "child-of" : "parent-of";
    placeLinkedCard(target, anchor, reverse, cards);
  } else if (!cards.includes(target)) {
    // Two independently arranged groups may use the same coordinates.
    // Move the incoming group together so its internal distances survive.
    const group = connectionDistances(target.id, state.links);
    const pinned = state.thoughts.filter(t => group.has(t.id) && t.mapPosition);
    if (!pinned.length || isInboxThought(target.id)) {
      placeLinkedCard(anchor, target, relation, cards);
      return;
    }
    const bounds = pinned.map(cardBounds);
    const left = Math.min(...bounds.map(b => b.x - b.width / 2));
    const right = Math.max(...bounds.map(b => b.x + b.width / 2));
    const top = Math.min(...bounds.map(b => b.y - b.height / 2));
    const bottom = Math.max(...bounds.map(b => b.y + b.height / 2));
    const center = placeCard(cardBounds(anchor), { width: right - left, height: bottom - top }, cards.map(cardBounds), relation);
    for (const thought of pinned) {
      thought.mapPosition = {
        x: thought.mapPosition.x + center.x - (left + right) / 2,
        y: thought.mapPosition.y + center.y - (top + bottom) / 2,
      };
    }
  }
}

function addThought(title: string, anchorId = state.selectedId, relation: LinkRelation = "parent-of", options: AddThoughtOptions = {}) {
  pushHistory();
  const selected = getThought(anchorId);
  const positions = (selected || options.standalone) && !directView() ? getVisualPositions() : null;
  const cards = positions ? saveLayout(positions) : [];
  const connectedCount = selected ? getConnectedThoughts(selected.id).length : 0;
  const angle = selected ? connectedCount * 0.72 - 0.4 : 0;
  const inboxIndex = getInboxThoughts().length;
  const defaultX = selected ? selected.x + Math.cos(angle) * 150 : (inboxIndex % 4) * 170 - 255;
  const defaultY = selected ? selected.y + (relation === "child-of" ? -220 : 220) : Math.floor(inboxIndex / 4) * 120 + 260;
  const thought: Thought = {
    id: makeId("t"),
    title,
    kind: getDefaultKindId(),
    note: "",
    tags: [],
    attachments: [],
    updatedAt: new Date().toISOString(),
    x: options.position?.x ?? defaultX,
    y: options.position?.y ?? defaultY,
  };

  thought.note = String(options.note || "").trim();
  if (options.standalone) {
    thought.standalone = true;
    thought.mapPosition = { x: thought.x, y: thought.y };
    if (positions) focusPositions = new Map(positions).set(thought.id, thought.mapPosition);
  }
  if (selected && connectedView()) exposeChildren(selected.id);
  state.thoughts.push(thought);
  if (selected) {
    if (relation === "related") {
      state.links.push({ id: makeId("l"), from: selected.id, to: thought.id, type: "related" });
    } else {
      const from = relation === "child-of" ? thought.id : selected.id;
      const to = relation === "child-of" ? selected.id : thought.id;
      state.links.push({ id: makeId("l"), from, to, type: "parent" });
    }
    if (positions) {
      selected.mapPosition ??= positions.get(selected.id) || { x: selected.x, y: selected.y };
      placeLinkedCard(selected, thought, relation, cards, options.position);
      focusPositions = new Map(positions).set(thought.id, thought.mapPosition);
    }
  }
  if (options.select === false) {
    renderThoughtList();
    renderDetails();
    renderOutline();
    renderGraph();
    persistState();
    return thought;
  }

  selectThought(thought.id, { center: options.center, browse: options.browse });
  return thought;
}

function showConnections() {
  closeMoreMenu();
  const anchor = getSelectedThought();
  if (!anchor) return;
  const project = appData.activeProjectId;
  openConnections(els, anchor, state.links,
    query => findNotes(appData, state, query, "all", recent, "", false, "current"),
    (ids, relation) => {
      if (project !== appData.activeProjectId || getSelectedThought() !== anchor) return;
      const additions = planConnections(state, anchor.id, ids, relation);
      if (!additions.length) return;
      const before = getVisualPositions();
      pushHistory();
      if (!directView()) {
        saveLayout(before);
        if (connectedView()) exposeChildren(anchor.id);
      }
      for (const { target, link } of additions) {
        // Each placement needs to see the preceding cards and their new links.
        if (!directView()) joinLayout(anchor, target, relation, layoutCards());
        state.links.push(link);
      }
      renderThoughtList();
      renderDetails();
      renderOutline();
      renderWalk();
      const positions = computeFocusPositions();
      runGraphTransition({
        fromPositions: before, toPositions: positions,
        toView: directView() ? getFocusView(anchor.id, positions) : state.view,
        appearingLinkIds: additions.map(item => item.link.id),
      });
      persistState();
      if (noteWorkspaceOpen) editor.focus();
      else if (stageView === "map" && !mobileDetailsOpen) focusCanvas();
    });
}

function addLink(activeId: string | null, targetId: string | null, relation: LinkRelation = "parent-of") {
  const anchor = getThought(activeId);
  const target = getThought(targetId);
  if (!anchor || !target || activeId === targetId) return;
  const isRelated = relation === "related";
  const from = isRelated || relation !== "child-of" ? activeId : targetId;
  const to = isRelated || relation !== "child-of" ? targetId : activeId;
  const fromPositions = getVisualPositions();
  const existing = state.links.find((link) => {
    if (isRelated) return link.type === "related" && ((link.from === from && link.to === to) || (link.from === to && link.to === from));
    return link.type !== "related" && link.from === from && link.to === to;
  });
  const reverse = isRelated ? null : state.links.find((link) => link.type !== "related" && link.from === to && link.to === from);
  if (existing) return;
  pushHistory();
  if (!directView()) {
    joinLayout(anchor, target, relation, saveLayout(fromPositions));
    if (connectedView()) exposeChildren(anchor.id);
  }
  let changedLink;
  if (reverse) {
    reverse.from = from;
    reverse.to = to;
    reverse.type = isRelated ? "related" : "parent";
    changedLink = reverse;
  } else {
    changedLink = { id: makeId("l"), from, to, type: isRelated ? "related" : "parent" };
    state.links.push(changedLink);
  }
  renderThoughtList();
  renderDetails();
  renderOutline();
  const toPositions = computeFocusPositions(state.selectedId);
  runGraphTransition({
    fromPositions,
    toPositions,
    toView: getFocusView(state.selectedId, toPositions),
    appearingLinkIds: [changedLink.id],
    save: true,
  });
}

function removeConnection(linkId) {
  const link = state.links.find((item) => item.id === linkId);
  if (!link) return;
  const fromPositions = getVisualPositions();
  const leavingLink = clone(link);
  const disconnectedId = link.from === state.selectedId ? link.to : link.from;
  pushHistory();
  if (!directView()) saveLayout(fromPositions);
  state.links = state.links.filter((item) => item.id !== linkId);
  if (selectedLinkId === linkId) selectedLinkId = null;
  if (contextLinkId === linkId) contextLinkId = null;
  renderThoughtList();
  renderDetails();
  renderOutline();
  const toPositions = computeFocusPositions(state.selectedId);
  const dimThoughtIds = [disconnectedId];
  if (state.selectedId && isInboxThought(state.selectedId)) dimThoughtIds.push(state.selectedId);
  runGraphTransition({
    fromPositions,
    toPositions,
    toView: getFocusView(state.selectedId, toPositions),
    leavingLinks: [leavingLink],
    dimThoughtIds,
    save: true,
  });
}

function getDeleteFocusTargetId(deletedId) {
  const parent = getParentThoughts(deletedId)[0];
  if (parent) return parent.id;
  const connected = getConnections(deletedId).find((connection) => connection.thought.id !== deletedId);
  if (connected) return connected.thought.id;
  return state.thoughts.find((thought) => thought.id !== deletedId)?.id || null;
}

function deleteSelectedThought() {
  const selected = getSelectedThought();
  if (!selected) return;
  const approved = window.confirm(`Delete "${selected.title}"?`);
  if (!approved) return;
  const fromPositions = getVisualPositions();
  checkpoint();
  const deletedThought = clone(selected);
  const deletedPosition = fromPositions.get(selected.id) || selected;
  const deletedBox = getNodeBox(selected.id);
  const leavingLinks = state.links.filter((link) => link.from === selected.id || link.to === selected.id);
  const nextSelectedId = getDeleteFocusTargetId(selected.id);
  rememberView();
  pushHistory();
  if (!directView()) saveLayout(fromPositions);
  state.thoughts = state.thoughts.filter((thought) => thought.id !== selected.id);
  state.links = state.links.filter((link) => link.from !== selected.id && link.to !== selected.id);
  state.selectedId = nextSelectedId;
  selectedLinkId = null;
  contextLinkId = null;
  hoverThoughtId = null;
  renderThoughtList();
  renderDetails();
  renderKindSettings();
  renderInboxReview();
  const toPositions = computeFocusPositions(state.selectedId);
  runGraphTransition({
    fromPositions,
    toPositions,
    toView: getFocusView(state.selectedId, toPositions),
    leavingLinks,
    dimThoughts: [{ thought: deletedThought, position: deletedPosition, box: deletedBox, mode: "deleting" }],
    save: true,
  });
}

function selectThought(id: string | null, options: SelectThoughtOptions = {}) {
  lastNoteEdit = 0;
  rememberView();
  const wasTransitioning = pendingGraphTransition !== null;
  clearPendingGraphTransition();
  selectedLinkId = null;
  if (id !== state.selectedId) {
    if (activeDetailsTab !== "notes") els.detailsPanel.parentElement.scrollTop = 0;
    els.sections.open = false;
  }
  if (id && isInboxThought(id)) {
    stopFocusAnimation();
    focusPositions = null;
    state.selectedId = id;
    activeDetailsTab = "details";
    if (!options.browse) openMobileDetails();
    renderThoughtList();
    renderDetails();
    renderStageView();
    renderOutline();
    renderNoteWorkspace();
    renderGraph();
    persistState();
    return;
  }

  const fromPositions = getVisualPositions();
  const previousId = getGraphFocusId();
  const previousFamily = getCalmDepthStyles(previousId);
  if (connectedView() && id && !navigating) {
    if (!previousFamily.has(id)) {
      state.settings.exploration = emptyExploration(id);
    } else if (!state.settings.exploration && previousId) {
      state.settings.exploration = emptyExploration(layoutAnchor || previousId);
    }
  }
  state.selectedId = id;
  if (!options.browse) openMobileDetails();
  if (options.center !== false) {
    const sameMap = ((connectedView() && previousFamily.has(id)) || !isCalmMode()) && focusPositions?.has(id);
    const toPositions = sameMap && !focusAnimation && !wasTransitioning ? focusPositions : computeFocusPositions(id);
    const toView = sameMap
      ? revealSelection(state.view, toPositions.get(id), id)
      : getFocusView(id, toPositions);
    const reuse = sameMap && toPositions === renderedPositions && !wasTransitioning;
    if (reuse) updateLibrarySelection();
    else renderThoughtList();
    renderDetails();
    renderStageView();
    renderOutline();
    renderNoteWorkspace();
    if (!directView() || navigating) {
      stopFocusAnimation();
      focusPositions = toPositions;
      if (toView && !navigating) state.view = toView;
      if (!navigating) {
        renderGraph(reuse);
        persistState();
      }
      return;
    }
    const startPositions = new Map(fromPositions);
    if (toView && previousFamily.size) {
      // Newly visible cards start near their final screen positions.
      for (const [key] of getCalmDepthStyles(id)) {
        if (previousFamily.has(key)) continue;
        const target = toPositions.get(key);
        if (!target) continue;
        startPositions.set(key, {
          x: (target.x * toView.scale + toView.x - state.view.x) / state.view.scale,
          y: (target.y * toView.scale + toView.y - state.view.y) / state.view.scale,
        });
      }
    }
    animateFocus({
      fromPositions: startPositions,
      toPositions,
      toView,
      save: true,
    });
  } else {
    focusPositions = computeFocusPositions(id);
    stopFocusAnimation();
    render();
    persistState();
  }
}

function centerSelected(options: CenterOptions = {}) {
  const toPositions = computeFocusPositions(state.selectedId);
  const target = toPositions.get(state.selectedId);
  const toView = connectedView() && target
    ? { x: -target.x * state.view.scale, y: -target.y * state.view.scale, scale: state.view.scale }
    : getFocusView(state.selectedId, toPositions);
  if (!toView) return;
  animateCamera({
    fromPositions: getVisualPositions(),
    toPositions,
    toView,
    save: options.save !== false,
  });
}

function getCenteredView(id) {
  const selected = getThought(id);
  if (!selected) return null;
  return {
    x: -selected.x * state.view.scale,
    y: -selected.y * state.view.scale,
    scale: state.view.scale,
  };
}

function getFocusView(id, positions = computeFocusPositions(id)) {
  const selected = getThought(id);
  if (!selected) return null;
  const focusIds = getFocusFamilyIds(id);
  if (connectedView()) return getFitView(positions);
  const paddingX = compactMap() ? 14 : 42;
  const paddingY = 105;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  focusIds.forEach((thoughtId) => {
    const thought = getThought(thoughtId);
    const position = positions.get(thoughtId) || thought;
    if (!thought || !position) return;
    const box = getNodeBox(thoughtId);
    minX = Math.min(minX, position.x - box.width / 2);
    maxX = Math.max(maxX, position.x + box.width / 2);
    minY = Math.min(minY, position.y - box.height / 2);
    maxY = Math.max(maxY, position.y + box.height / 2);
  });

  if (!Number.isFinite(minX)) return getCenteredView(id);

  minX -= paddingX;
  maxX += paddingX;
  minY -= paddingY;
  maxY += paddingY;
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);
  const fit = Math.min(graphRect.width / width, graphRect.height / height);
  // Avoid magnifying the map when moving from a busy note to a quieter one.
  const scale = clamp(Math.min(fit, Math.max(state.view.scale, 1)), 0.4, 1.18);
  return {
    scale,
    x: -((minX + maxX) / 2) * scale,
    y: -((minY + maxY) / 2) * scale,
  };
}

function runGraphTransition({
  fromPositions,
  toPositions,
  toView,
  appearingLinkIds = [],
  leavingLinks = [],
  dimThoughtIds = [],
  dimThoughts = [],
  delay = LINK_DRAW_DURATION,
  save = true,
}: GraphTransitionOptions) {
  clearPendingGraphTransition();
  stopFocusAnimation();
  if (!directView()) {
    focusPositions = toPositions;
    const id = getGraphFocusId();
    if (id && toPositions.has(id)) state.view = revealSelection(state.view, toPositions.get(id), id);
    renderGraph();
    if (save) persistState();
    return;
  }
  graphEffects.appearingLinkIds = new Set(appearingLinkIds);
  graphEffects.leavingLinks = leavingLinks.map((link) => ({
    id: makeId("fx"),
    link: clone(link),
  }));
  graphEffects.dimThoughts = new Map();
  dimThoughts.forEach((effect) => {
    if (!effect?.thought?.id) return;
    const position = effect.position || fromPositions.get(effect.thought.id) || effect.thought;
    graphEffects.dimThoughts.set(effect.thought.id, {
      thought: clone(effect.thought),
      position: { x: position.x, y: position.y },
      box: effect.box ? { ...effect.box } : null,
      mode: effect.mode || "dim",
    });
  });
  dimThoughtIds.forEach((id) => {
    const thought = getThought(id);
    if (!thought) return;
    const position = fromPositions.get(id) || thought;
    graphEffects.dimThoughts.set(id, {
      thought: clone(thought),
      position: { x: position.x, y: position.y },
      box: null,
      mode: "dim",
    });
  });
  focusPositions = fromPositions;
  renderGraph();
  pendingGraphTransition = window.setTimeout(() => {
    pendingGraphTransition = null;
    clearGraphEffects();
    animateFocus({
      fromPositions,
      toPositions,
      toView: toView || state.view,
      save,
    });
  }, delay);
}

function clearPendingGraphTransition() {
  if (pendingGraphTransition) {
    window.clearTimeout(pendingGraphTransition);
    pendingGraphTransition = null;
  }
  clearGraphEffects();
}

function clearGraphEffects() {
  graphEffects.appearingLinkIds.clear();
  graphEffects.leavingLinks = [];
  graphEffects.dimThoughts.clear();
}

function animateFocus({
  fromPositions,
  toPositions,
  toView,
  save = true,
}: {
  fromPositions: PositionMap;
  toPositions: PositionMap;
  toView: ViewState;
  save?: boolean;
}) {
  animateCamera({ fromPositions, toPositions, toView, save });
}

function animateCamera({
  fromPositions = getVisualPositions(),
  toPositions = getVisualPositions(),
  toView,
  save = true,
}: {
  fromPositions?: PositionMap;
  toPositions?: PositionMap;
  toView: ViewState;
  save?: boolean;
}) {
  clearPendingGraphTransition();
  stopFocusAnimation();
  if (!toView) return;
  const cameraOnly = !directView();
  if (cameraOnly) {
    focusPositions = toPositions;
    renderGraph();
  }
  const fromView = { ...state.view };
  const start = performance.now();
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 235;

  focusAnimation = requestAnimationFrame(function tick(now) {
    const progress = clamp((now - start) / duration, 0, 1);
    const eased = easeOutCubic(progress);
    const positionProgress = cameraPositionProgress(fromView.scale, toView.scale, eased);
    if (!cameraOnly) focusPositions = interpolatePositions(state.thoughts, fromPositions, toPositions, positionProgress);
    state.view = {
      x: interpolate(fromView.x, toView.x, eased),
      y: interpolate(fromView.y, toView.y, eased),
      scale: interpolate(fromView.scale, toView.scale, eased),
    };
    if (cameraOnly) renderViewport();
    else renderGraph();

    if (progress < 1) {
      focusAnimation = requestAnimationFrame(tick);
    } else {
      focusAnimation = null;
      focusPositions = toPositions;
      state.view = toView;
      if (cameraOnly) renderViewport();
      else renderGraph();
      if (save) persistState();
    }
  });
}

function stopFocusAnimation() {
  if (focusAnimation) {
    cancelAnimationFrame(focusAnimation);
    focusAnimation = null;
  }
}

function computeFocusPositions(selectedId = state.selectedId) {
  if (connectedView() && selectedId && !isInboxThought(selectedId)) {
    if (!layoutAnchor || !connectionDistances(selectedId, state.links).has(layoutAnchor)) {
      const root = state.settings.exploration?.layoutRoot || state.settings.exploration?.root;
      layoutAnchor = root && connectionDistances(selectedId, state.links).has(root) ? root : selectedId;
    }
    selectedId = layoutAnchor;
  }
  const positions = new Map(state.thoughts.map((thought) => [thought.id, { x: thought.x, y: thought.y }]));
  const selected = getThought(selectedId);
  if (!selected) return positions;

  const visible = directView() ? [] : layoutCards();
  const saved = visible.filter(t => t.mapPosition);
  if (saved.length && saved.length === visible.length) {
    for (const t of saved) positions.set(t.id, t.mapPosition);
    return positions;
  }
  const parents = getParentThoughts(selectedId);
  const children = getChildThoughts(selectedId);
  const related = getRelatedThoughts(selectedId);
  const directIds = new Set([selectedId, ...parents.map((thought) => thought.id), ...children.map((thought) => thought.id), ...related.map((thought) => thought.id)]);
  const selectedBox = getNodeBox(selected.id);
  const left = related.filter((_, i) => i % 2 === 0);
  const right = related.filter((_, i) => i % 2 === 1);
  const columnLength = Math.max(left.length, right.length);
  const verticalGap = Math.max(compactMap() ? 156 : 186, columnLength * 52 + 58);
  const sideGap = compactMap() ? 38 : 78;
  const rowGap = compactMap() ? 24 : 34;
  if (!saved.length && connectedView() && !isInboxThought(selected.id) && !parents.length && !related.length) {
    const tree = treePositions(selected, state.links, id => getNodeBox(id).width, rowGap, verticalGap);
    if (tree) {
      for (const [id, point] of tree) positions.set(id, point);
      return positions;
    }
  }
  positions.set(selected.id, { x: selected.x, y: selected.y });

  arrangeHorizontalThoughtRow(positions, parents, selected.x, selected.y - verticalGap, getNodeBox, { gap: rowGap });
  arrangeVerticalThoughtColumn(positions, left, selected.x - selectedBox.width / 2 - sideGap, selected.y, getNodeBox, {
    gap: rowGap,
    side: "left",
  });
  arrangeVerticalThoughtColumn(positions, right, selected.x + selectedBox.width / 2 + sideGap, selected.y, getNodeBox, {
    gap: rowGap,
    side: "right",
  });
  arrangeHorizontalThoughtRow(positions, children, selected.x, selected.y + verticalGap, getNodeBox, { gap: rowGap });

  if (isCalmMode() && state.settings.directOnly && !isInboxThought(selected.id)) return positions;

  // Place each branch relative to its own anchor before resolving collisions.
  const arranged = new Set(directIds);
  arrangeDepthContext(positions, selected.id, arranged, {
    verticalGap,
    sideGap,
    rowGap,
    selectedX: selected.x,
  });
  for (const t of saved) positions.set(t.id, t.mapPosition);
  const showAll = !isCalmMode() || isInboxThought(selected.id);
  resolveThoughtOverlaps(positions, getGraphThoughts().filter(t => showAll || arranged.has(t.id)), getNodeBox, {
    gap: compactMap() ? 24 : 30,
    lockedIds: saved.length ? saved.map(t => t.id) : directIds,
  });
  return positions;
}

function arrangeDepthContext(
  positions: PositionMap,
  selectedId: string,
  arrangedIds: Set<string>,
  options: DepthLayoutOptions,
): void {
  const graphIds = new Set(getGraphThoughts().map((thought) => thought.id));
  if (!graphIds.has(selectedId)) return;

  const queue = [selectedId, ...[...arrangedIds].filter((id) => id !== selectedId)];
  const queuedIds = new Set(queue);

  const takeUnarranged = (thoughts: Thought[]): Thought[] =>
    uniqueThoughts(thoughts).filter((thought) => graphIds.has(thought.id) && !arrangedIds.has(thought.id));
  const enqueue = (thoughts: Thought[]): void => {
    thoughts.forEach((thought) => {
      arrangedIds.add(thought.id);
      if (queuedIds.has(thought.id)) return;
      queue.push(thought.id);
      queuedIds.add(thought.id);
    });
  };

  for (let index = 0; index < queue.length; index += 1) {
    const anchorId = queue[index];
    const anchor = getThought(anchorId);
    const anchorPosition = positions.get(anchorId) || anchor;
    if (!anchor || !anchorPosition) continue;

    const verticalGap = options.verticalGap;
    const sideGap = options.sideGap;
    const anchorBox = getNodeBox(anchorId);

    const parents = takeUnarranged(getParentThoughts(anchorId));
    arrangeHorizontalThoughtRow(positions, parents, anchorPosition.x, anchorPosition.y - verticalGap, getNodeBox, { gap: options.rowGap });
    enqueue(parents);

    const children = takeUnarranged(getChildThoughts(anchorId));
    arrangeHorizontalThoughtRow(positions, children, anchorPosition.x, anchorPosition.y + verticalGap, getNodeBox, { gap: options.rowGap });
    enqueue(children);

    const related = takeUnarranged(getRelatedThoughts(anchorId));
    // Balance lateral branches at the central axis, then grow outwards.
    if (anchorPosition.x === options.selectedX && related.length > 1) {
      for (const side of ["left", "right"] as const) {
        const column = related.filter((_, i) => i % 2 === (side === "left" ? 0 : 1));
        const offset = (anchorBox.width / 2 + sideGap) * (side === "left" ? -1 : 1);
        arrangeVerticalThoughtColumn(positions, column, anchorPosition.x + offset, anchorPosition.y, getNodeBox, {
          gap: options.rowGap,
          side,
        });
      }
      enqueue(related);
      continue;
    }
    const side = anchorPosition.x < options.selectedX ? "left" : "right";
    const edgeX = side === "left"
      ? anchorPosition.x - anchorBox.width / 2 - sideGap
      : anchorPosition.x + anchorBox.width / 2 + sideGap;
    arrangeVerticalThoughtColumn(positions, related, edgeX, anchorPosition.y, getNodeBox, {
      gap: options.rowGap,
      side,
    });
    enqueue(related);
  }
}

function getVisualPositions() {
  return focusPositions || computeFocusPositions(state.selectedId);
}

function getLinkDirectionText(link) {
  return link.type === "related" ? "connects with" : "sits above";
}

function getConnectionRoleLabel(role) {
  if (role === "related") return "Beside";
  return role === "parent" ? "Above" : "Below";
}

function getParentRelatedContextEntries(id, directIds = new Set(getDirectFocusFamilyIds(id))) {
  const entries = [];
  const seen = new Set();
  getParentThoughts(id).forEach((parent) => {
    getRelatedThoughts(parent.id).forEach((thought) => {
      if (!thought || directIds.has(thought.id) || seen.has(thought.id)) return;
      seen.add(thought.id);
      entries.push({ parentId: parent.id, thought });
    });
  });
  return entries;
}

function getFocusFamilyIds(id) {
  if (!id) return [];
  return uniqueThoughts([
    ...getDirectFocusThoughts(id),
    ...(isCalmMode() ? [] : getSecondaryFocusThoughts(id)),
  ])
    .filter(Boolean)
    .map((thought) => thought.id);
}

function emptyExploration(root: string): Exploration {
  return {
    root, expanded: [], collapsed: [],
    ...(layoutAnchor && root !== layoutAnchor && connectionDistances(root, state.links).has(layoutAnchor)
      ? { layoutRoot: layoutAnchor } : {}),
  };
}

function explorationFor(id: string) {
  const saved = state.settings.exploration;
  const root = saved?.root || layoutAnchor || id;
  const depth = mapDepth(state.settings);
  const result = exploreMap(root, state.links, depth, saved);
  if (!result.distance.has(id) && !(getThought(id)?.standalone && !getConnections(id).length)) {
    return exploreMap(id, state.links, depth, saved);
  }
  return result;
}

// Temporary path visibility is shared by rendering and Fit, separate from saved branch decisions.
function displayedDepthStyles(id: string | null) {
  const styles = getCalmDepthStyles(id);
  if (connectedView() && investigationRoute && stageView === "map" && !presentationMode && styles.size) {
    for (const step of investigationRoute.ids) {
      if (!styles.has(step)) styles.set(step, { level: 1, scale: 1, opacity: 1 });
    }
  }
  return styles;
}

function getCalmDepthStyles(id: string | null): Map<string, GraphDepthStyle> {
  const styles = new Map<string, GraphDepthStyle>();
  if (!isCalmMode() || !id || isInboxThought(id)) return styles;
  const distances = connectionDistances(id, state.links, state.settings.directOnly);
  const scope = directView() ? null : explorationFor(id);
  const visible = scope?.visible || new Set(distances.keys());
  if (scope) {
    // Explicitly placed, unlinked cards stay available for drag-to-connect.
    for (const t of state.thoughts) {
      if (t.standalone && !getConnections(t.id).length) visible.add(t.id);
    }
    visible.add(id);
  }
  for (const key of visible) {
    const distance = distances.get(key) ?? 2;
    styles.set(key, {
      level: Math.max(1, distance), scale: 1, opacity: distance <= 1 ? 1 : 0.92,
      branch: scope?.branches.get(key),
    });
  }
  return styles;
}

function exposeChildren(id: string) {
  const focus = getGraphFocusId();
  if (!focus) return;
  const view = state.settings.exploration || emptyExploration(layoutAnchor || focus);
  const level = explorationFor(focus).distance.get(id);
  const depth = mapDepth(state.settings);
  if (level === undefined) return;
  if (view.collapsed.includes(id) || (depth !== "all" && level >= depth)) {
    state.settings.exploration = setBranch(view, id, true);
  }
}

function toggleBranch(id: string) {
  const focus = getGraphFocusId();
  if (!focus) return;
  const scope = explorationFor(focus);
  const branch = scope.branches.get(id);
  if (!branch) return;
  const view = state.settings.exploration || emptyExploration(layoutAnchor || focus);
  stopFocusAnimation();
  state.settings.exploration = setBranch(view, id, !branch.open);
  const next = explorationFor(focus);
  if (!next.visible.has(focus)) {
    renderedPositions = null;
    selectThought(id, { browse: true });
  }
  else {
    if (!branch.open) {
      // Bring the nearest newly revealed card into reach without fitting the map.
      const added = [...next.visible].find(key => !scope.visible.has(key));
      if (added && focusPositions?.has(added)) state.view = revealSelection(state.view, focusPositions.get(added), added);
    }
    renderGraph();
    persistState();
  }
}

function focusBranch(id: string, depth: MapDepth = mapDepth(state.settings)) {
  if (!id || isInboxThought(id)) return;
  closeMoreMenu();
  clearPendingGraphTransition();
  stopFocusAnimation();
  state.settings.calmMode = true;
  delete state.settings.directOnly;
  state.settings.depth = depth;
  state.settings.exploration = emptyExploration(id);
  if (id !== state.selectedId) selectThought(id, {browse:true});
  applySettings();
  fitToGraph();
  persistState();
  focusCanvas();
}

function getDirectFocusFamilyIds(id) {
  if (!id) return [];
  return getDirectFocusThoughts(id).map((thought) => thought.id);
}

function getSecondaryFocusFamilyIds(id) {
  if (!id) return [];
  return getSecondaryFocusThoughts(id).map((thought) => thought.id);
}

function getDirectFocusThoughts(id) {
  return uniqueThoughts([
    getThought(id),
    ...getParentThoughts(id),
    ...getChildThoughts(id),
    ...getRelatedThoughts(id),
    ...(isCalmMode() ? [] : getSiblingThoughts(id)),
  ])
    .filter(Boolean);
}

function getSecondaryFocusThoughts(id) {
  const directIds = new Set(getDirectFocusFamilyIds(id));
  return uniqueThoughts([
    ...getAncestorEntries(id, 2)
      .filter((entry) => entry.depth > 1)
      .map((entry) => entry.thought),
    ...getDescendantEntries(id, 2)
      .filter((entry) => entry.depth > 1)
      .map((entry) => entry.thought),
    ...getParentRelatedContextEntries(id, directIds).map((entry) => entry.thought),
  ]).filter((thought) => thought && !directIds.has(thought.id));
}

function getPreviewFamilyIds(id) {
  if (!id) return [];
  return uniqueThoughts([getThought(id), ...getParentThoughts(id), ...getChildThoughts(id), ...getRelatedThoughts(id)])
    .filter(Boolean)
    .map((thought) => thought.id);
}

function connectedView() {
  return isCalmMode() && !state.settings.directOnly;
}

function isCalmMode() {
  return state.settings.calmMode;
}

function getGraphRenderThought(id) {
  return getThought(id) || graphEffects.dimThoughts.get(id)?.thought || null;
}

function getGraphRenderThoughts() {
  const byId = new Map(getGraphThoughts().map((thought) => [thought.id, thought]));
  graphEffects.dimThoughts.forEach((effect, id) => {
    if (!byId.has(id)) byId.set(id, effect.thought);
  });
  return [...byId.values()];
}

function getGraphFocusId() {
  return state.selectedId && !isInboxThought(state.selectedId) ? state.selectedId : null;
}

function getKindDefinition(id) {
  return state.kinds.find((kind) => kind.id === id) || state.kinds[0] || defaultKindDefinitions[0];
}

function getKindName(id) {
  return getKindDefinition(id).name;
}

function getKindColor(id) {
  return getKindDefinition(id).color;
}

function getKindDisplayColor(id) {
  const color = getKindColor(id);
  return isEinkTheme() ? getEinkKindColor(color, state.settings.theme) : color;
}

function isEinkTheme() {
  return state.settings.background === "eink";
}

function getDefaultKindId() {
  return state.kinds.some((kind) => kind.id === state.defaultKindId) ? state.defaultKindId : state.kinds[0]?.id || DEFAULT_KIND_ID;
}

function createKindFromPrompt(options: CreateKindOptions = {}) {
  const name = window.prompt("New type name", "Thought");
  if (!name) {
    const selected = getSelectedThought();
    if (selected) renderKindInspector(selected);
    return null;
  }
  const kindCount = state.kinds.length;
  const kind = addKind(name, getNextKindColor(), { select: false });
  if (!kind) return null;
  if (options.assignToThoughtId) {
    const thought = getThought(options.assignToThoughtId);
    if (thought && thought.kind !== kind.id) {
      if (state.kinds.length === kindCount) pushHistory();
      thought.kind = kind.id;
      touchThought(thought);
    }
  }
  render();
  persistState();
  return kind;
}

function addKindFromSettings() {
  const kind = addKind(els.newKindNameInput.value, els.newKindColorInput.value);
  if (!kind) return;
  els.newKindNameInput.value = "";
  render();
  persistState();
}

function addKind(name: string, color: string, options: AddKindOptions = {}) {
  const normalizedName = normalizeKindName(name);
  if (!normalizedName) return null;
  const existing = state.kinds.find((kind) => kind.name.toLowerCase() === normalizedName.toLowerCase());
  if (existing) return existing;
  pushHistory();
  const kind = {
    id: getUniqueKindId(normalizedName),
    name: normalizedName,
    color: sanitizeKindColor(color, getNextKindColor()),
  };
  state.kinds.push(kind);
  if (options.makeDefault) state.defaultKindId = kind.id;
  return kind;
}

function renameKind(id, name) {
  const kind = getKindDefinition(id);
  const normalizedName = normalizeKindName(name);
  if (!kind || !normalizedName || kind.name === normalizedName) {
    renderKindSettings();
    return;
  }
  if (state.kinds.some((item) => item.id !== id && item.name.toLowerCase() === normalizedName.toLowerCase())) {
    window.alert("That kind already exists.");
    renderKindSettings();
    return;
  }
  pushHistory();
  kind.name = normalizedName;
  state.thoughts.filter((thought) => thought.kind === id).forEach(touchThought);
  render();
  persistState();
}

function updateKindColor(id, color) {
  const kind = getKindDefinition(id);
  const nextColor = sanitizeKindColor(color, kind?.color);
  if (!kind || kind.color === nextColor) return;
  pushHistory();
  kind.color = nextColor;
  state.thoughts.filter((thought) => thought.kind === id).forEach(touchThought);
  render();
  persistState();
}

function setDefaultKind(id) {
  if (!state.kinds.some((kind) => kind.id === id) || state.defaultKindId === id) return;
  pushHistory();
  state.defaultKindId = id;
  render();
  persistState();
}

function moveKind(id, direction) {
  const index = state.kinds.findIndex((kind) => kind.id === id);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= state.kinds.length) return;
  pushHistory();
  const [kind] = state.kinds.splice(index, 1);
  state.kinds.splice(nextIndex, 0, kind);
  render();
  persistState();
}

function deleteKind(id) {
  if (state.kinds.length <= 1) return;
  const kind = getKindDefinition(id);
  if (!kind) return;
  const affectedCount = state.thoughts.filter((thought) => thought.kind === id).length;
  if (affectedCount) {
    const approved = window.confirm(`Delete "${kind.name}" and move ${affectedCount} thought${affectedCount === 1 ? "" : "s"} to another kind?`);
    if (!approved) return;
  }
  pushHistory();
  const fallback = state.kinds.find((item) => item.id !== id && item.id === state.defaultKindId)
    || state.kinds.find((item) => item.id !== id)
    || defaultKindDefinitions[0];
  state.kinds = state.kinds.filter((item) => item.id !== id);
  state.defaultKindId = state.defaultKindId === id ? fallback.id : state.defaultKindId;
  state.thoughts.forEach((thought) => {
    if (thought.kind === id) {
      thought.kind = fallback.id;
      touchThought(thought);
    }
  });
  render();
  persistState();
}

function getAllTags() {
  return [...new Set(state.thoughts.flatMap((thought) => thought.tags || []))].sort((a, b) => a.localeCompare(b));
}

function getUniqueKindId(name) {
  const base = sanitizeKindId(name) || `kind-${state.kinds.length + 1}`;
  let id = base;
  let suffix = 2;
  while (state.kinds.some((kind) => kind.id === id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  return id;
}

function getNextKindColor() {
  return kindColourPalette[state.kinds.length % kindColourPalette.length];
}

function colorWithAlpha(color, alpha) {
  const safe = sanitizeKindColor(color);
  const value = Number.parseInt(safe.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getEinkKindColor(color, theme) {
  const { h, s, l } = hexToHsl(sanitizeKindColor(color));
  const dark = theme === "dark";
  const saturation = clamp(s * (dark ? 0.22 : 0.28) + (dark ? 3 : 4), 0, dark ? 16 : 20);
  const lightness = dark
    ? clamp(l * 0.35 + 49, 62, 76)
    : clamp(l * 0.32 + 28, 41, 55);
  return hslToHex(h, saturation, lightness);
}

function hexToHsl(color) {
  const value = Number.parseInt(color.slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  if (max === g) h = (b - r) / d + 2;
  if (max === b) h = (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  const normalizedS = s / 100;
  const normalizedL = l / 100;
  const c = (1 - Math.abs(2 * normalizedL - 1)) * normalizedS;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = normalizedL - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return `#${toHexPair((r + m) * 255)}${toHexPair((g + m) * 255)}${toHexPair((b + m) * 255)}`;
}

function toHexPair(value) {
  return Math.round(clamp(value, 0, 255)).toString(16).padStart(2, "0");
}

function optionElement(value, text) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = text;
  return option;
}

function resolveLinkTarget(value: string, candidates = state.thoughts.filter((thought) => thought.id !== state.selectedId)): Thought | null {
  const query = value.trim().toLowerCase();
  if (!query) return null;
  return candidates.find((thought) => thought.id === value || thought.title.toLowerCase() === query) || null;
}

function renderRelationshipPreviews() {
  renderLinkPreview();
  renderPlacePreview();
  renderInboxReviewPreview();
}

function renderLinkPreview() {
  const selected = getSelectedThought();
  const target = resolveLinkTarget(els.linkTargetInput.value);
  const selectedName = selected ? trimLabel(selected.title, 28) : "selected thought";
  setRelationOptionText(els.linkRelationInput, {
    "parent-of": "Add below",
    "child-of": "Place above",
    related: "Connect beside",
  });
  els.linkSubmitButton.disabled = !selected || !target;
  els.linkPreviewText.textContent = selected && target
    ? describeTargetRelation(selected, target, els.linkRelationInput.value as LinkRelation)
    : selected
      ? `Search for a thought to connect with ${selectedName}.`
      : "Search for a thought to connect.";
}

function renderPlacePreview() {
  const selected = getSelectedThought();
  const target = getThought(els.placeTargetInput.value);
  const targetName = target ? trimLabel(target.title, 28) : "selected thought";
  setRelationOptionText(els.placeRelationInput, {
    "child-of": `Place below ${targetName}`,
    "parent-of": `Place above ${targetName}`,
    related: `Connect beside ${targetName}`,
  });
  els.placePreviewText.textContent = selected && target
    ? describeActiveRelation(selected, target, els.placeRelationInput.value as LinkRelation)
    : "Choose where this thought belongs.";
}

function renderInboxReviewPreview() {
  const item = getCurrentReviewItem();
  const current = item?.thought || null;
  const target = getThought(els.inboxReviewTargetInput.value);
  const targetName = target ? trimLabel(target.title, 22) : "selected thought";
  els.inboxReviewChildButton.textContent = `Place below ${targetName}`;
  els.inboxReviewParentButton.textContent = `Place above ${targetName}`;
  els.inboxReviewRelatedButton.textContent = `Connect beside ${targetName}`;
  els.inboxReviewChildButton.title = current && target ? describeActiveRelation(current, target, "child-of") : "";
  els.inboxReviewParentButton.title = current && target ? describeActiveRelation(current, target, "parent-of") : "";
  els.inboxReviewRelatedButton.title = current && target ? describeActiveRelation(current, target, "related") : "";
  els.inboxReviewPreview.textContent = current && target
    ? `${current.title} will be placed with ${target.title}.`
    : item?.note || "Choose a thought to connect.";
}

function setRelationOptionText(select: HTMLSelectElement, labels: Partial<Record<LinkRelation, string>>) {
  Array.from(select.options).forEach((option) => {
    const label = labels[option.value as LinkRelation];
    if (label) option.textContent = label;
  });
}

function describeTargetRelation(active: Thought, target: Thought, relation: LinkRelation) {
  if (relation === "child-of") return `${target.title} will sit above ${active.title}.`;
  if (relation === "related") return `${target.title} will connect beside ${active.title}.`;
  return `${target.title} will sit below ${active.title}.`;
}

function describeActiveRelation(active: Thought, target: Thought, relation: LinkRelation) {
  if (relation === "child-of") return `${active.title} will sit below ${target.title}.`;
  if (relation === "related") return `${active.title} will connect beside ${target.title}.`;
  return `${active.title} will sit above ${target.title}.`;
}

function openInboxReview(mode: ReviewModeId = reviewMode) {
  inboxReviewOpen = true;
  reviewMode = mode;
  inboxReviewIndex = clamp(inboxReviewIndex, 0, Math.max(getReviewItems().length - 1, 0));
  renderInboxReview();
  renderThoughtList();
}

function closeInboxReview() {
  if (!inboxReviewOpen) return;
  inboxReviewOpen = false;
  renderInboxReview();
  renderThoughtList();
}

function getCurrentReviewItem(): ReviewItem | null {
  const items = getReviewItems();
  if (!items.length) return null;
  inboxReviewIndex = clamp(inboxReviewIndex, 0, items.length - 1);
  return items[inboxReviewIndex];
}

function getCurrentInboxReviewThought() {
  return getCurrentReviewItem()?.thought || null;
}

function renderInboxReview() {
  els.inboxReviewPanel.hidden = !inboxReviewOpen;
  if (!inboxReviewOpen) return;

  els.reviewModeInput.value = reviewMode;
  const items = getReviewItems();
  const item = getCurrentReviewItem();
  const current = item?.thought || null;
  const candidates = state.thoughts.filter((thought) => thought.id !== current?.id);
  const targetId = els.inboxReviewTargetInput.value;
  els.inboxReviewProgress.textContent = items.length
    ? `${inboxReviewIndex + 1} of ${items.length} ${getReviewModeLabel(reviewMode).toLowerCase()}`
    : `No ${getReviewModeLabel(reviewMode).toLowerCase()}.`;
  els.inboxReviewTitle.textContent = item?.title || "Review clear";
  els.inboxReviewNote.textContent = item?.note || "Nothing needs attention in this queue.";
  els.inboxReviewTargetInput.replaceChildren(
    ...candidates.map((thought) => optionElement(thought.id, thought.title)),
  );
  if (candidates.some((thought) => thought.id === targetId)) els.inboxReviewTargetInput.value = targetId;
  const placementMode = reviewMode === "unplaced" || reviewMode === "orphaned";
  const disabled = !current || !candidates.length || !placementMode;
  const targetLabel = els.inboxReviewTargetInput.closest("label") as HTMLElement | null;
  if (targetLabel) targetLabel.hidden = !placementMode;
  [els.inboxReviewTargetInput, els.inboxReviewChildButton, els.inboxReviewParentButton, els.inboxReviewRelatedButton].forEach((element) => {
    element.disabled = disabled;
    element.hidden = !placementMode;
  });
  els.reviewOpenNoteButton.hidden = placementMode;
  els.reviewOpenNoteButton.disabled = !current;
  els.reviewFixButton.hidden = reviewMode !== "missing-mentions";
  els.reviewFixButton.disabled = !item?.missingTitle;
  els.inboxReviewPrevButton.disabled = items.length < 2;
  els.inboxReviewNextButton.disabled = items.length < 2;
  els.inboxReviewKeepButton.disabled = !current;
  renderInboxReviewPreview();
}

function onReviewModeChange() {
  reviewMode = els.reviewModeInput.value as ReviewModeId;
  inboxReviewIndex = 0;
  renderInboxReview();
}

function getFirstPopulatedReviewMode(): ReviewModeId {
  const modes: ReviewModeId[] = ["unplaced", "orphaned", "missing-mentions", "open-questions", "stale-notes", "unchecked-tasks"];
  return modes.find((mode) => getReviewItems(mode).length) || "unplaced";
}

function getReviewModeLabel(mode: ReviewModeId): string {
  const labels: Record<ReviewModeId, string> = {
    unplaced: "Unplaced thoughts",
    orphaned: "Orphaned thoughts",
    "missing-mentions": "Missing mentions",
    "open-questions": "Open questions",
    "stale-notes": "Stale notes",
    "unchecked-tasks": "Unchecked tasks",
  };
  return labels[mode];
}

function getReviewItems(mode: ReviewModeId = reviewMode): ReviewItem[] {
  if (mode === "unplaced") {
    return getInboxThoughts().slice().sort(compareThoughtsByTitle).map((thought) => ({
      id: thought.id,
      thought,
      title: thought.title,
      note: thought.note.trim() || "Captured thoughts stay here until they are connected.",
      mode,
    }));
  }

  if (mode === "orphaned") {
    const graphThoughts = getGraphThoughts();
    const rootId = getOutlineRoots(graphThoughts)[0]?.id || "";
    return graphThoughts
      .filter((thought) => thought.id !== rootId && !getParentThoughts(thought.id).length)
      .sort(compareThoughtsByTitle)
      .map((thought) => ({
        id: thought.id,
        thought,
        title: thought.title,
        note: "This thought has no parent. Place it under another thought or connect it beside a peer.",
        mode,
      }));
  }

  if (mode === "missing-mentions") {
    return state.thoughts.flatMap((thought) => {
      const missing = getMentionTitles(thought.note).filter((title) => !getThoughtByTitle(title));
      return [...new Set(missing)].map((missingTitle) => ({
        id: `${thought.id}:${missingTitle}`,
        thought,
        title: `${thought.title} mentions [[${missingTitle}]]`,
        note: `Missing thought: ${missingTitle}`,
        mode,
        missingTitle,
      }));
    }).sort((a, b) => a.title.localeCompare(b.title));
  }

  if (mode === "open-questions") {
    return state.thoughts
      .filter((thought) => thought.kind === "question" || thought.tags.includes("question") || thought.tags.includes("open-question") || /\?/.test(`${thought.title} ${thought.note}`))
      .sort(compareThoughtsByTitle)
      .map((thought) => ({
        id: thought.id,
        thought,
        title: thought.title,
        note: thought.note.trim() || "Question thought without supporting notes yet.",
        mode,
      }));
  }

  if (mode === "stale-notes") {
    const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 30;
    return state.thoughts
      .filter((thought) => thought.note.trim() && Date.parse(thought.updatedAt || "") < cutoff)
      .sort((a, b) => Date.parse(a.updatedAt || "") - Date.parse(b.updatedAt || ""))
      .map((thought) => ({
        id: thought.id,
        thought,
        title: thought.title,
        note: `Last edited ${formatDate(thought.updatedAt)}.`,
        mode,
      }));
  }

  return state.thoughts
    .filter((thought) => /(^|\n)\s*[-*+]\s+\[\s\]\s+/.test(thought.note))
    .sort(compareThoughtsByTitle)
    .map((thought) => ({
      id: thought.id,
      thought,
      title: thought.title,
      note: "This note has unchecked tasks.",
      mode,
    }));
}

function openReviewNote() {
  const item = getCurrentReviewItem();
  if (!item) return;
  selectThought(item.thought.id, { center: false });
  setDetailsTab("notes");
  openNoteWorkspace();
}

function fixCurrentReviewItem() {
  const item = getCurrentReviewItem();
  if (!item?.missingTitle) {
    openReviewNote();
    return;
  }
  selectThought(item.thought.id, { center: false });
  addThought(item.missingTitle, item.thought.id, "related", { note: `Created from [[${item.missingTitle}]] mention in ${item.thought.title}.` });
  inboxReviewIndex = Math.min(inboxReviewIndex, Math.max(getReviewItems().length - 1, 0));
  renderInboxReview();
  setStatus("Mention thought created");
}

function formatDate(value: string | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "an unknown date";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function previousInboxReviewThought() {
  moveInboxReviewThought(-1);
}

function nextInboxReviewThought() {
  moveInboxReviewThought(1);
}

function moveInboxReviewThought(direction: number) {
  const items = getReviewItems();
  if (items.length < 2) return;
  inboxReviewIndex = (inboxReviewIndex + direction + items.length) % items.length;
  renderInboxReview();
}

function placeInboxReviewThought(relation) {
  const current = getCurrentReviewItem()?.thought || null;
  const targetId = els.inboxReviewTargetInput.value;
  if (!current || !targetId) return;
  selectThought(current.id, { center: false });
  addLink(current.id, targetId, relation);
  inboxReviewIndex = Math.min(inboxReviewIndex, Math.max(getReviewItems().length - 1, 0));
  renderInboxReview();
  setStatus("Thought placed");
}

function keepInboxReviewThought() {
  const items = getReviewItems();
  if (!items.length) return;
  inboxReviewIndex = (inboxReviewIndex + 1) % items.length;
  renderInboxReview();
}

function showCaptureForm(open: boolean) {
  els.quickCaptureForm.hidden = !open;
  els.captureToggle.setAttribute("aria-expanded", String(open));
}

function renameSelected(value: string) {
  const selected = getSelectedThought();
  const title = value.replace(/[\r\n]+/g, " ");
  if (!selected || selected.title === title) return;
  pushHistory();
  selected.title = title;
  touchThought(selected);
  render();
  persistState();
}

function resizeTitle() {
  const title = els.titleInput;
  if (!title.clientWidth) return;
  title.style.height = "auto";
  title.style.height = title.scrollHeight + "px";
}

function bindWorkspaceTools() {
  new ResizeObserver(resizeTitle).observe(els.detailsPanel.parentElement);
  els.formatNote.onclick = () => editor.focus();
  els.newNote.onclick = () => startNote(els.newNote);
  els.newLinked.onclick = () => startNote(els.newLinked);
  els.noteTags.onclick = () => {
    setDetailsTab("details");
    els.tagInput.focus();
  };
  els.nodeCreateInput.oninput = refreshExistingMatch;
  els.nodeCreateNoteInput.oninput = refreshExistingMatch;
  els.nodeCreateRelationInput.onchange = refreshExistingMatch;
  els.createSeparate.onclick = () => {
    if (els.nodeCreateForm.reportValidity()) createFromMenu(true);
  };
  els.openSelection.onclick = () => getSelectedThought()?.note ? showSelectedNote() : writeSelected();
  els.arrangeButton.onclick = () => {
    closeMoreMenu();
    pushHistory();
    for (const t of layoutCards()) delete t.mapPosition;
    if (state.settings.exploration) {
      state.settings.exploration = {...state.settings.exploration, layoutRoot: undefined};
    }
    layoutAnchor = null;
    fitToGraph();
    persistState();
  };
  els.titleInput.onkeydown = event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    writeSelected();
  };
  els.searchInput.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (els.searchInput.value) {
      els.searchInput.value = "";
      renderThoughtList();
    } else els.searchInput.blur();
  });
  for (const side of ["left", "right"] as const) {
    const handle = side === "left" ? els.leftResizeHandle : els.rightResizeHandle;
    handle.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const delta = event.key === "ArrowLeft" ? -16 : 16;
      setPanelWidth(side, panelWidths[side] + (side === "left" ? delta : -delta));
      persistPanelWidths();
    });
  }
  const manage = els.manageProject;
  document.addEventListener("click", event => {
    if (!manage.contains(event.target as Node)) manage.open = false;
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      manage.open = false;
      showCaptureForm(false);
    }
  });
  els.captureToggle.onclick = () => {
    if (els.quickCaptureForm.hidden) focusQuickCapture();
    else showCaptureForm(false);
  };
  for (const button of [els.connectMap, els.connectMenu, els.connectNote, els.connectWriting]) {
    button.onclick = showConnections;
  }
  els.addConnection.onclick = () => {
    setDetailsTab("links");
    els.linkTargetInput.focus();
  };
  els.depthToggle.onclick = event => {
    const value = (event.target as Element).closest("button")?.dataset.depth;
    if (value) focusBranch(getGraphFocusId(), value === "all" ? value : Number(value) as MapDepth);
  };
  els.focusBranch.onclick = () => focusBranch(getGraphFocusId(), mapDepth(state.settings) === "all" ? 2 : mapDepth(state.settings));
  els.followSelection.onclick = () => {
    closeMoreMenu();
    state.settings.directOnly = !state.settings.directOnly;
    state.settings.exploration = undefined;
    layoutAnchor = null;
    persistState();
    fitToGraph();
  };
  els.zoomIn.onclick = () => zoomMap(1.1, 0, 0);
  els.zoomOut.onclick = () => zoomMap(1 / 1.1, 0, 0);
}

function focusQuickCapture() {
  closeNoteWorkspace();
  if (isMobileLayout()) {
    openMobileCapture();
    return;
  }
  if (sidebarHidden) {
    sidebarHidden = false;
    renderPanelState();
    measureGraph();
    renderGraph();
  }
  showCaptureForm(true);
  els.quickCaptureInput.focus();
  els.quickCaptureInput.select();
}

function showFinder() {
  closeMoreMenu();
  closeContextMenu();
  closeCommandPalette();
  closeMobilePanels();
  closeLibraryDrawer();
  openFinder();
}

function focusSearch() {
  if (isMobileLayout()) {
    openMobileLibrary({ focusSearch: true });
    return;
  }
  if (sidebarHidden) {
    sidebarHidden = false;
    renderPanelState();
    measureGraph();
    renderGraph();
  }
  els.searchInput.focus();
  els.searchInput.select();
}

function openCommandPalette(mode: CommandPaletteMode = "root") {
  commandPaletteOpen = true;
  commandPaletteMode = mode;
  commandPaletteActiveIndex = 0;
  els.commandPaletteInput.value = "";
  closeContextMenu();
  closeMoreMenu();
  closeMobileCapture();
  renderCommandPalette();
  requestAnimationFrame(() => els.commandPaletteInput.focus());
}

function closeCommandPalette() {
  if (!commandPaletteOpen) return;
  commandPaletteOpen = false;
  commandPaletteMode = "root";
  renderCommandPalette();
}

function renderCommandPalette() {
  els.commandPalette.hidden = !commandPaletteOpen;
  if (!commandPaletteOpen) return;
  const items = getCommandPaletteItems();
  commandPaletteActiveIndex = clamp(commandPaletteActiveIndex, 0, Math.max(items.length - 1, 0));
  els.commandPaletteInput.placeholder = getCommandPalettePlaceholder();
  els.commandPaletteHint.textContent = getCommandPaletteHint();
  els.commandPaletteList.replaceChildren(
    ...(items.length ? items.map((item, index) => createCommandPaletteRow(item, index)) : [emptyListMessage("No matches")]),
  );
}

function createCommandPaletteRow(item: CommandPaletteItem, index: number): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `command-palette-row${index === commandPaletteActiveIndex ? " active" : ""}`;
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", String(index === commandPaletteActiveIndex));
  button.addEventListener("mouseenter", () => {
    commandPaletteActiveIndex = index;
    renderCommandPalette();
  });
  button.addEventListener("click", item.action);
  const title = document.createElement("span");
  title.textContent = item.title;
  const meta = document.createElement("small");
  meta.textContent = item.meta;
  button.append(title, meta);
  return button;
}

function onCommandPaletteKeydown(event: KeyboardEvent) {
  const items = getCommandPaletteItems();
  if (event.key === "Escape") {
    event.preventDefault();
    closeCommandPalette();
    return;
  }
  if (event.key === "Backspace" && commandPaletteMode !== "root" && !els.commandPaletteInput.value) {
    event.preventDefault();
    commandPaletteMode = "root";
    commandPaletteActiveIndex = 0;
    renderCommandPalette();
    return;
  }
  if (event.key === "ArrowDown") {
    event.preventDefault();
    commandPaletteActiveIndex = items.length ? (commandPaletteActiveIndex + 1) % items.length : 0;
    renderCommandPalette();
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    commandPaletteActiveIndex = items.length ? (commandPaletteActiveIndex - 1 + items.length) % items.length : 0;
    renderCommandPalette();
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    items[commandPaletteActiveIndex]?.action();
  }
}

function getCommandPaletteItems(): CommandPaletteItem[] {
  const query = els.commandPaletteInput.value.trim();
  if (commandPaletteMode === "create") {
    return query
      ? [{ id: "create", title: `Create "${query}"`, meta: state.selectedId ? "Connected below selected thought" : "Captured to inbox", action: () => runPaletteAction(() => { addThought(query); }) }]
      : [];
  }
  if (commandPaletteMode === "connect") {
    const selected = getSelectedThought();
    return selected
      ? filterPaletteItems(state.thoughts
        .filter((thought) => thought.id !== selected.id)
        .sort(compareThoughtsByTitle)
        .map((thought) => ({
          id: thought.id,
          title: thought.title,
          meta: "Connect beside selected thought",
          action: () => runPaletteAction(() => addLink(selected.id, thought.id, "related")),
        })), query)
      : [{ id: "no-selection", title: "Select a thought first", meta: "Connect needs an active thought", action: () => undefined }];
  }
  if (commandPaletteMode === "jump") {
    return getJumpCommandItems(query);
  }
  if (commandPaletteMode === "tag") {
    const selected = getSelectedThought();
    const tags = query ? normalizeTags(query) : [];
    const existingTags = getAllTags().map((tag) => ({
      id: tag,
      title: `#${tag}`,
      meta: selected?.tags.includes(tag) ? "Already on selected thought" : "Add tag",
      action: () => runPaletteAction(() => addTagToSelected(tag)),
    }));
    const createTag = tags[0] && !getAllTags().includes(tags[0])
      ? [{ id: `new-${tags[0]}`, title: `Add #${tags[0]}`, meta: "New tag", action: () => runPaletteAction(() => addTagToSelected(tags[0])) }]
      : [];
    return selected ? [...createTag, ...filterPaletteItems(existingTags, query)] : [{ id: "no-selection", title: "Select a thought first", meta: "Tags apply to the active thought", action: () => undefined }];
  }
  if (commandPaletteMode === "export") {
    return [
      { id: "backup", title: "Backup JSON", meta: "All projects and snapshots", action: () => runPaletteAction(exportMap) },
      { id: "markdown", title: "Export notes", meta: "Single Markdown document", action: () => runPaletteAction(exportMarkdown) },
      { id: "markdown-folder", title: "Markdown folder", meta: "One file per thought", action: () => runPaletteAction(exportMarkdownFolder) },
      { id: "opml", title: "Export OPML", meta: "Outline hierarchy", action: () => runPaletteAction(exportOpml) },
      { id: "canvas", title: "JSON Canvas", meta: "Obsidian-compatible canvas", action: () => runPaletteAction(exportJsonCanvas) },
      { id: "svg", title: "Export SVG", meta: "Visible map", action: () => runPaletteAction(exportSvg) },
      { id: "png", title: "Export PNG", meta: "Visible map", action: () => runPaletteAction(exportPng) },
    ];
  }

  const commands: CommandPaletteItem[] = [
    { id: "create", title: "Create thought", meta: "Enter a title", action: () => switchCommandPaletteMode("create") },
    { id: "connect", title: "Connect thought", meta: "Relate selected thought to another", action: () => switchCommandPaletteMode("connect") },
    { id: "jump", title: "Jump to thought", meta: "Search by title, note, or tag", action: () => switchCommandPaletteMode("jump") },
    { id: "tag", title: "Add tag", meta: "Apply to selected thought", action: () => switchCommandPaletteMode("tag") },
    { id: "note", title: "Open note", meta: "Focused writing surface", action: () => runPaletteAction(openNoteWorkspace) },
    { id: "export", title: "Export", meta: "JSON, Markdown, OPML, Canvas, SVG, PNG", action: () => switchCommandPaletteMode("export") },
    { id: "review", title: "Review thinking queues", meta: "Unplaced, mentions, questions, tasks", action: () => runPaletteAction(() => openInboxReview(getFirstPopulatedReviewMode())) },
    { id: "snapshots", title: "Snapshots", meta: "Create or restore named versions", action: () => runPaletteAction(openSnapshotPanel) },
  ];
  if (!noteWorkspaceOpen && !presentationMode && !mobileDetailsOpen && !mobileLibraryOpen) {
    commands.push({ id: "views", title: "Saved views", meta: "Save or revisit a map or investigation", action: () => runPaletteAction(showSavedViews) });
    for (const view of state.savedViews || []) {
      if (query && getThought(view.selectedId) && !isInboxThought(view.selectedId)) commands.push({
        id: "view-" + commands.length, title: view.name, meta: "Open saved view",
        action: () => runPaletteAction(() => restoreView(view)),
      });
    }
  }
  return [
    ...filterPaletteItems(commands, query),
    ...getJumpCommandItems(query).slice(0, query ? 8 : 4),
  ];
}

function getJumpCommandItems(query: string): CommandPaletteItem[] {
  return findNotes(appData, state, query, "all", recent, "", false, "all").map(match => ({
    id: JSON.stringify([match.projectId, match.thought.id]),
    title: match.thought.title,
    meta: [match.project, match.kind, ...match.thought.tags.map(t => "#" + t), match.inbox ? "Inbox" : ""]
      .filter(Boolean).join(" · "),
    action: () => runPaletteAction(() => {
      openVisit({ projectId: match.projectId, id: match.thought.id });
      if (match.inbox && !noteWorkspaceOpen) showSelectedNote();
    }),
  }));
}

function filterPaletteItems(items: CommandPaletteItem[], query: string): CommandPaletteItem[] {
  const normalized = query.toLowerCase();
  if (!normalized) return items;
  return items.filter((item) => `${item.title} ${item.meta}`.toLowerCase().includes(normalized));
}

function switchCommandPaletteMode(mode: CommandPaletteMode) {
  commandPaletteMode = mode;
  commandPaletteActiveIndex = 0;
  els.commandPaletteInput.value = "";
  renderCommandPalette();
  requestAnimationFrame(() => els.commandPaletteInput.focus());
}

function runPaletteAction(action: () => void | Promise<void>) {
  closeCommandPalette();
  void action();
}

function addTagToSelected(tag: string) {
  const selected = getSelectedThought();
  const normalized = normalizeTags(tag)[0];
  if (!selected || !normalized || selected.tags.includes(normalized)) return;
  pushHistory();
  selected.tags = normalizeTags([...selected.tags, normalized]);
  touchThought(selected);
  render();
  persistState();
  setStatus("Tag added");
}

function getCommandPalettePlaceholder(): string {
  const placeholders: Record<CommandPaletteMode, string> = {
    root: "Create, connect, jump, tag, note, export...",
    create: "Thought title",
    connect: "Thought to connect",
    jump: "Thought to jump to",
    tag: "Tag to add",
    export: "Export format",
  };
  return placeholders[commandPaletteMode];
}

function getCommandPaletteHint(): string {
  if (commandPaletteMode === "root") return "Ctrl+P or Ctrl+/";
  return "Enter to run · Backspace to go back · Esc to close";
}

function onMobileCaptureSubmit(event) {
  event.preventDefault();
  const title = els.mobileCaptureInput.value.trim();
  if (!title) return;
  addThought(title, null, "parent-of", { select: false });
  els.mobileCaptureInput.value = "";
  closeMobileCapture();
  render();
  setStatus("Captured to inbox");
}

function onQuickCaptureSubmit(event) {
  event.preventDefault();
  const title = els.quickCaptureInput.value.trim();
  if (!title) return;
  addThought(title, null, "parent-of", { select: false });
  els.quickCaptureInput.value = "";
  showCaptureForm(false);
  render();
  setStatus("Captured to inbox");
}

function placeInboxThought() {
  const selected = getSelectedThought();
  if (!selected || !isInboxThought(selected.id)) return;
  const targetId = els.placeTargetInput.value;
  if (!targetId) return;
  addLink(selected.id, targetId, els.placeRelationInput.value as LinkRelation);
  showInboxOnly = false;
  renderThoughtList();
  renderDetails();
  setStatus("Thought placed");
}

function renderMentionPanels(selected) {
  if (!selected) return;
  const backlinks = getBacklinks(selected);
  const mentions = getMentionSuggestions(selected);
  els.referencesList.replaceChildren();
  function referenceGroup(label: string, items: {title: string; action: () => void}[]) {
    if (!items.length) return;
    const heading = document.createElement("div");
    heading.className = "connections-heading";
    heading.textContent = label + " · " + items.length;
    els.referencesList.append(heading);
    for (const item of items) {
      const button = document.createElement("button");
      button.textContent = item.title;
      button.onclick = item.action;
      els.referencesList.append(button);
    }
  }
  referenceGroup("Create linked notes",indexed(selected).mentions.filter(title => !getThoughtByTitle(title))
    .map(title => ({title:"+ " + title, action:() => connectTitle(title)})));
  referenceGroup("Backlinks",backlinks.map(t => ({title:"↖ " + t.title, action:() => openVisit({projectId:appData.activeProjectId,id:t.id})})));
  els.backlinkCount.textContent = String(backlinks.length);
  els.mentionCount.textContent = String(mentions.length);
  els.backlinkList.replaceChildren(
    ...backlinks.map((thought) => createThoughtActionItem(thought, "Backlink", () => selectThought(thought.id))),
  );
  els.mentionList.replaceChildren(
    ...mentions.map((thought) => createThoughtActionItem(thought, "Link", () => addLink(selected.id, thought.id, "related"), true)),
  );
}

function renderAttachmentPanel(selected: Thought) {
  const attachments = selected.attachments || [];
  els.attachmentList.replaceChildren(
    ...(attachments.length
      ? attachments.map((attachment) => createAttachmentRow(selected, attachment))
      : [emptyListMessage("No sources yet")]),
  );
}

function createAttachmentRow(selected: Thought, attachment: ThoughtAttachment): HTMLElement {
  const item = document.createElement("div");
  item.className = "source-row";

  const copy = document.createElement("div");
  copy.className = "source-copy";
  const title = document.createElement(isSafeExternalRef(attachment.ref) ? "a" : "span");
  title.className = "source-title";
  title.textContent = attachment.title || attachment.ref;
  if (title instanceof HTMLAnchorElement) {
    title.href = attachment.ref;
    title.target = "_blank";
    title.rel = "noopener noreferrer";
  }
  const meta = document.createElement("span");
  meta.textContent = `${attachment.kind === "file" ? "File" : "URL"} · ${attachment.ref}`;
  copy.append(title, meta);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = "Remove";
  removeButton.addEventListener("click", () => removeAttachment(selected.id, attachment.id));

  item.append(copy, removeButton);
  return item;
}

function onAttachmentSubmit(event: SubmitEvent) {
  event.preventDefault();
  const selected = getSelectedThought();
  const ref = els.attachmentRefInput.value.trim();
  if (!selected || !ref) return;
  pushHistory();
  const title = els.attachmentTitleInput.value.trim() || inferAttachmentTitle(ref);
  selected.attachments = [...(selected.attachments || []), {
    id: makeId("source"),
    kind: els.attachmentKindInput.value === "file" ? "file" : "url",
    title,
    ref,
    preview: "",
  }];
  touchThought(selected);
  els.attachmentTitleInput.value = "";
  els.attachmentRefInput.value = "";
  renderDetails();
  persistState();
  setStatus("Source added");
}

function removeAttachment(thoughtId: string, attachmentId: string) {
  const thought = getThought(thoughtId);
  if (!thought) return;
  pushHistory();
  thought.attachments = (thought.attachments || []).filter((attachment) => attachment.id !== attachmentId);
  touchThought(thought);
  renderDetails();
  persistState();
}

function inferAttachmentTitle(ref: string): string {
  try {
    const url = new URL(ref);
    return url.hostname.replace(/^www\./, "") || "Source link";
  } catch {
    const name = ref.replace(/\\/g, "/").split("/").filter(Boolean).pop();
    return name || "File reference";
  }
}

function isSafeExternalRef(ref: string): boolean {
  return /^(https?:|mailto:)/i.test(ref);
}

function emptyListMessage(message: string): HTMLElement {
  const empty = document.createElement("p");
  empty.className = "empty-inline";
  empty.textContent = message;
  return empty;
}

function createThoughtActionItem(thought, label, action, suggestion = false) {
  const item = document.createElement("button");
  item.className = `connection-item${suggestion ? " suggestion" : ""}`;
  item.type = "button";
  item.addEventListener("click", action);

  const dot = document.createElement("span");
  dot.className = "thought-dot";
  dot.style.background = getKindDisplayColor(thought.kind);
  const name = document.createElement("span");
  name.className = "thought-name";
  name.textContent = thought.title;
  const badge = document.createElement("span");
  badge.className = "relation-badge";
  badge.textContent = label;
  item.append(dot, name, badge);
  return item;
}

function getBacklinks(selected) {
  const needle = selected.title.toLowerCase();
  return state.thoughts
    .filter((thought) => thought.id !== selected.id)
    .filter((thought) => indexed(thought).mentions.some((title) => title.toLowerCase() === needle))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function getMentionSuggestions(selected) {
  const titles = getMentionTitles(selected.note);
  return uniqueThoughts(
    titles
      .map((title) => getThoughtByTitle(title))
      .filter((thought) => thought && thought.id !== selected.id && !hasLinkBetween(selected.id, thought.id)),
  ).sort((a, b) => a.title.localeCompare(b.title));
}

function getMentionTitles(text: string) { return wikiTitles(text); }
function pushHistory() {
  lastNoteEdit = 0;
  const snapshot = JSON.stringify(state);
  if (undoStack[undoStack.length - 1] === snapshot) return;
  undoStack.push(snapshot);
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  redoStack = [];
  renderHistoryControls();
}

function undo() {
  lastNoteEdit = 0;
  if (!undoStack.length) return;
  clearPendingGraphTransition();
  stopFocusAnimation();
  redoStack.push(JSON.stringify(state));
  state = sanitizeState(JSON.parse(undoStack.pop()));
  focusPositions = computeFocusPositions();
  render();
  persistState();
}

function redo() {
  lastNoteEdit = 0;
  if (!redoStack.length) return;
  clearPendingGraphTransition();
  stopFocusAnimation();
  undoStack.push(JSON.stringify(state));
  state = sanitizeState(JSON.parse(redoStack.pop()));
  focusPositions = computeFocusPositions();
  render();
  persistState();
}

function renderHistoryControls() {
  els.undoButton.disabled = !undoStack.length;
  els.redoButton.disabled = !redoStack.length;
}

function isTextEditing(target) {
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName) || target?.isContentEditable;
}

function fitToGraph(overview = false) {
  const toPositions = computeFocusPositions(state.selectedId);
  const toView = getFitView(toPositions, overview);
  if (!toView) return;
  animateCamera({
    fromPositions: getVisualPositions(),
    toPositions,
    toView,
    save: true,
  });
}

function mapBarInset() {
  if (pinnedThoughtId && !presentationMode && stageView === "map") return graphRect.width <= 500 ? 100 : 56;
  return els.browseBar.hidden || graphRect.width >= 960 ? 0 : 56;
}

function revealSelection(view: ViewState, position: Point, id: string) {
  return revealCard(view, position, getNodeBox(id), graphRect, 78 + mapBarInset());
}

function getFitView(positions = getVisualPositions(), overview = false) {
  const visible = displayedDepthStyles(getGraphFocusId());
  const graphThoughts = getGraphThoughts().filter(t => !visible.size || visible.has(t.id));
  const topInset = mapBarInset();
  const fit = calculateFitView(graphThoughts, positions, getNodeBox, {
    width: graphRect.width,
    height: Math.max(1, graphRect.height - 168 - topInset),
  }, { padding: compactMap() ? 16 : 42, minScale: overview ? 0.01 : 0.35, maxScale: 1.18 });
  const selected = positions.get(state.selectedId);
  if (!overview && connectedView() && visible.size && selected && fit && fit.scale < (compactMap() ? 0.65 : 0.75)) {
    // Keep the branch in view at reading size. Pan only if its selected
    // card would be clipped, instead of centering a leaf over empty space.
    const scale = 0.85;
    const x = fit.x * scale / fit.scale;
    const y = fit.y * scale / fit.scale + topInset / 2;
    return revealSelection({ x, y, scale }, selected, state.selectedId);
  }
  return fit && { ...fit, y: fit.y + topInset / 2 };
}

function resetView() {
  animateCamera({
    fromPositions: getVisualPositions(),
    toPositions: computeFocusPositions(state.selectedId),
    toView: { x: 0, y: 0, scale: 1 },
    save: true,
  });
}

function openSettings() {
  closeMobilePanels();
  closeMobileCapture();
  els.settingsPage.hidden = false;
}

function closeSettings() {
  els.settingsPage.hidden = true;
}

function toggleMoreMenu() {
  moreMenuOpen = !moreMenuOpen;
  renderMoreMenu();
}

function closeMoreMenu() {
  if (!moreMenuOpen) return;
  moreMenuOpen = false;
  renderMoreMenu();
}

function renderMoreMenu() {
  els.moreMenu.hidden = !moreMenuOpen;
  els.moreButton.classList.toggle("active", moreMenuOpen);
}

function openSnapshotPanel() {
  snapshotPanelOpen = true;
  closeMoreMenu();
  closeMobileCapture();
  renderSnapshotPanel();
  requestAnimationFrame(() => els.snapshotNameInput.focus());
}

function closeSnapshotPanel() {
  if (!snapshotPanelOpen) return;
  snapshotPanelOpen = false;
  renderSnapshotPanel();
}

function checkpoint() {
  syncActiveProject();
  recovery.save(appData);
}

function renderRecovery() {
  const root = els.recoveryList;
  const download = document.createElement("button");
  download.textContent = "Download current JSON backup";
  download.onclick = exportMap;
  root.replaceChildren(download);
  if (recovery.warning || !recovery.copies.length) {
    root.append(recovery.warning || "A recovery copy appears after your first edit.");
  }
  for (const {time,data} of recovery.copies) {
    const row = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = new Date(time).toLocaleString() + " · " + data.projects.length + (data.projects.length === 1 ? " project" : " projects");
    const download = document.createElement("button");
    download.textContent = "JSON";
    download.title = "Download this backup";
    download.onclick = () => downloadFile("thoughts-"+time+".json",JSON.stringify(data,null,2),"application/json");
    const restore = document.createElement("button");
    restore.textContent = "Restore";
    restore.onclick = () => {
      if (!window.confirm("Restore all projects from "+new Date(time).toLocaleString()+"? Current projects will move to recovery.")) return;
      checkpoint();
      appData = sanitizeAppData(data);
      state = clone(getActiveProject().state);
      resetProjectSessionState();
      closeSnapshotPanel();
      render();
      requestAnimationFrame(() => fitToGraph());
      persistState();
    };
    row.append(label,download,restore);
    root.append(row);
  }
}

function renderSnapshotPanel() {
  els.snapshotPanel.hidden = !snapshotPanelOpen;
  if (!snapshotPanelOpen) return;
  renderRecovery();
  const snapshots = getSnapshots();
  if (!els.snapshotNameInput.value) {
    els.snapshotNameInput.value = defaultSnapshotName();
  }
  els.snapshotList.replaceChildren(
    ...(snapshots.length
      ? snapshots.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(createSnapshotRow)
      : [emptyListMessage("No snapshots yet")]),
  );
}

function createSnapshot() {
  const project = getActiveProject();
  const name = els.snapshotNameInput.value.trim() || defaultSnapshotName();
  syncActiveProject();
  const snapshot: ProjectSnapshot = {
    id: makeId("snapshot"),
    name: name.slice(0, 80),
    createdAt: new Date().toISOString(),
    state: sanitizeState(state),
  };
  project.snapshots = [snapshot, ...getSnapshots()].slice(0, 30);
  els.snapshotNameInput.value = defaultSnapshotName();
  renderSnapshotPanel();
  persistState();
  setStatus("Snapshot created");
}

function createSnapshotRow(snapshot: ProjectSnapshot): HTMLElement {
  const row = document.createElement("div");
  row.className = "snapshot-row";
  const copy = document.createElement("div");
  copy.className = "snapshot-copy";
  const title = document.createElement("strong");
  title.textContent = snapshot.name;
  const meta = document.createElement("span");
  meta.textContent = `${formatDate(snapshot.createdAt)} · ${snapshot.state.thoughts.length} thoughts`;
  copy.append(title, meta);

  const restoreButton = document.createElement("button");
  restoreButton.type = "button";
  restoreButton.textContent = "Restore";
  restoreButton.addEventListener("click", () => restoreSnapshot(snapshot.id));

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "danger-button";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => deleteSnapshot(snapshot.id));

  row.append(copy, restoreButton, deleteButton);
  return row;
}

function restoreSnapshot(snapshotId: string) {
  const snapshot = getSnapshots().find((item) => item.id === snapshotId);
  if (!snapshot) return;
  const approved = window.confirm(`Restore snapshot "${snapshot.name}"? Your current map will be kept in recovery.`);
  if (!approved) return;
  checkpoint();
  state = sanitizeState(snapshot.state);
  syncActiveProject();
  resetProjectSessionState();
  render();
  requestAnimationFrame(() => fitToGraph());
  persistState();
  setStatus("Snapshot restored");
}

function deleteSnapshot(snapshotId: string) {
  const project = getActiveProject();
  project.snapshots = getSnapshots().filter((snapshot) => snapshot.id !== snapshotId);
  renderSnapshotPanel();
  persistState();
}

function getSnapshots(): ProjectSnapshot[] {
  const project = getActiveProject();
  if (!Array.isArray(project.snapshots)) project.snapshots = [];
  return project.snapshots;
}

function defaultSnapshotName(): string {
  const date = new Date();
  return `Snapshot ${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function toggleSidebar() {
  if (isMobileLayout()) {
    mobileLibraryOpen = !mobileLibraryOpen;
    if (mobileLibraryOpen) {
      mobileDetailsOpen = false;
      closeMobileCapture();
    }
    renderPanelState();
    return;
  }
  sidebarHidden = !sidebarHidden;
  renderPanelState();
  if (libraryPinned) refreshGraphAfterPanelChange();
}

function toggleDetailsPanel() {
  if (isMobileLayout()) {
    mobileDetailsOpen = !mobileDetailsOpen;
    if (mobileDetailsOpen) {
      mobileLibraryOpen = false;
      closeMobileCapture();
    }
    renderPanelState();
    return;
  }
  detailsHidden = !detailsHidden;
  renderPanelState();
  refreshGraphAfterPanelChange();
}

function refreshGraphAfterPanelChange() {
  measureGraph();
  const id = getGraphFocusId();
  if (connectedView() && id) {
    stopFocusAnimation();
    focusPositions = computeFocusPositions();
    state.view = revealSelection(state.view, focusPositions.get(id), id);
    persistState();
  } else fitToGraph();
  renderGraph();
}

function expandSheet(expanded: boolean) {
  els.appShell.classList.toggle("sheet-expanded", expanded);
  els.sheetGrip.setAttribute("aria-expanded", String(expanded));
  els.sheetGrip.setAttribute("aria-label", expanded ? "Shrink note panel" : "Expand note panel");
}

function bindNoteSheet() {
  const grip = els.sheetGrip;
  const expanded = () => els.appShell.classList.contains("sheet-expanded");
  let start: number | null = null;
  let swiped = false;
  grip.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    swiped = false;
    start = event.clientY;
    grip.setPointerCapture(event.pointerId);
  };
  grip.onpointercancel = () => { start = null; };
  grip.onpointerup = event => {
    if (!event.isPrimary || start === null) return;
    const dy = event.clientY - start;
    start = null;
    if (Math.abs(dy) < 30) return;
    swiped = true;
    if (dy > 0 && !expanded()) {
      closeMobilePanels();
      focusCanvas();
    } else expandSheet(dy < 0);
  };
  grip.onclick = event => {
    if (!swiped || event.detail === 0) expandSheet(!expanded());
  };
}

function renderPanelState() {
  const mobile = isMobileLayout();
  els.appShell.classList.toggle("sidebar-hidden", !mobile && (sidebarHidden || !libraryPinned));
  els.appShell.classList.toggle("library-drawer", !mobile && !sidebarHidden && !libraryPinned);
  els.pinLibrary.setAttribute("aria-pressed", String(libraryPinned));
  els.pinLibrary.title = libraryPinned ? "Unpin library" : "Pin library";
  els.pinLibrary.setAttribute("aria-label", els.pinLibrary.title);
  els.pinLibrary.closest("aside").inert = mobile ? !mobileLibraryOpen : sidebarHidden;
  els.detailsPanel.closest("aside").inert = mobile ? !mobileDetailsOpen : detailsHidden;
  els.appShell.classList.toggle("details-hidden", !mobile && detailsHidden);
  els.appShell.classList.toggle("presentation-mode", presentationMode);
  els.appShell.classList.toggle("mobile-library-open", mobile && mobileLibraryOpen);
  els.appShell.classList.toggle("mobile-details-open", mobile && mobileDetailsOpen);
  if (!mobile || !mobileDetailsOpen) expandSheet(false);
  els.mapStage.inert = mobile && (mobileLibraryOpen || mobileDetailsOpen);
  els.mobileScrim.hidden = !(mobile && (mobileLibraryOpen || mobileDetailsOpen));

  setToolbarIcon(els.sidebarToggleButton, "menu", mobile
    ? mobileLibraryOpen ? "Close library" : "Open library"
    : sidebarHidden ? "Show thoughts sidebar" : "Hide thoughts sidebar");
  els.sidebarToggleButton.setAttribute("aria-expanded", String(mobile ? mobileLibraryOpen : !sidebarHidden));
  setToolbarIcon(els.detailsToggleButton, "details", mobile
    ? mobileDetailsOpen ? "Close thought details" : "Open thought details"
    : detailsHidden ? "Show thought details" : "Hide thought details");
  els.detailsToggleButton.setAttribute("aria-expanded", String(mobile ? mobileDetailsOpen : !detailsHidden));
  setToolbarIcon(els.presentationButton, presentationMode ? "exit" : "present", presentationMode ? "Exit presentation mode" : "Start presentation mode");
  els.presentationButton.setAttribute("aria-pressed", String(presentationMode));
  setToolbarIcon(els.fitButton, "fit", els.fitButton.title || "Fit map");
  setToolbarIcon(els.settingsButton, "settings", "Open settings");
  els.settingsButton.querySelector(".toolbar-label").textContent = "Settings";
  setToolbarIcon(els.moreButton, "more", "More map tools");
  renderMobileCapture();
  renderStageView();
}

function openMobileLibrary(options: MobileLibraryOptions = {}) {
  if (!isMobileLayout()) return;
  mobileLibraryOpen = true;
  mobileDetailsOpen = false;
  closeMobileCapture();
  renderPanelState();
  if (options.focusSearch) {
    requestAnimationFrame(() => {
      els.searchInput.focus();
      els.searchInput.select();
    });
  }
}

function openMobileDetails() {
  if (!isMobileLayout()) return;
  mobileDetailsOpen = true;
  mobileLibraryOpen = false;
  closeMobileCapture();
  renderPanelState();
}

function closeMobilePanels() {
  if (!mobileLibraryOpen && !mobileDetailsOpen) return;
  mobileLibraryOpen = false;
  mobileDetailsOpen = false;
  renderPanelState();
}

function toggleMobileCapture() {
  if (!isMobileLayout()) return;
  if (mobileCaptureOpen) closeMobileCapture();
  else if (stageView === "map") startInline(getGraphFocusId());
  else startNote(els.mobileCaptureButton);
}

function openMobileCapture() {
  if (!isMobileLayout()) return;
  mobileCaptureOpen = true;
  closeMobilePanels();
  closeSettings();
  renderMobileCapture();
  requestAnimationFrame(() => els.mobileCaptureInput.focus());
}

function closeMobileCapture() {
  if (!mobileCaptureOpen) return;
  mobileCaptureOpen = false;
  renderMobileCapture();
}

function renderMobileCapture() {
  const showCapture = isMobileLayout() && mobileCaptureOpen;
  els.mobileCaptureForm.hidden = !showCapture;
  els.mobileCaptureButton.classList.toggle("active", showCapture);
  els.mobileCaptureButton.setAttribute("aria-label", showCapture ? "Close quick capture" : "New thought");
}

let dragGhost: SVGGElement | null = null;
let highlightedTarget: SVGGElement | null = null;

function clearCardDrag() {
  dragGhost?.remove();
  dragGhost = null;
  highlightedTarget?.classList.remove("drop-target");
  highlightedTarget = null;
}

function moveCard(id: string, point: Point) {
  const positions = getVisualPositions();
  const card = getThought(id);
  if (!card || !positions.has(id)) return;
  pushHistory();
  saveLayout(positions);
  card.mapPosition = point;
  focusPositions = new Map(positions).set(id, point);
  renderGraph();
  persistState();
}

type InlineDraft = {
  anchor: string | null;
  relation: LinkRelation;
  position: Point;
  rename?: string;
  label: string;
};

let draft: InlineDraft | null = null;
let lastTap: { id: string | null; x: number; y: number; time: number } | null = null;

function focusCanvas() {
  els.graph.focus({preventScroll:true});
}

function endInline() {
  draft = null;
  els.inlineThought.hidden = true;
  focusCanvas();
}

function startInline(anchor: string | null, relation: LinkRelation = "related", point?: Point, rename?: string) {
  if (stageView !== "map") setStageView("map");
  stopFocusAnimation();
  closeMoreMenu();
  closeContextMenu();
  closeMobilePanels();
  closeLibraryDrawer();
  els.notePeek.hidden = true;
  measureGraph();
  const positions = getVisualPositions();
  const bounds = (t: Thought) => {
    const {x, y} = positions.get(t.id) || t;
    const {width, height} = getNodeBox(t.id);
    return {x, y, width, height};
  };
  const selected = getThought(anchor);
  const size = {width: 190, height: 72};
  const center = { x: -state.view.x / state.view.scale, y: -state.view.y / state.view.scale };
  const origin = selected ? bounds(selected) : {...center, ...size};
  const position = rename ? positions.get(rename) : placeCard(origin, size, layoutCards().map(bounds), relation, point || (!anchor ? center : null));
  const title = rename ? getThought(rename)?.title : "";
  els.inlineTitle.value = title || "";
  els.inlineLabel.textContent = rename ? "Rename thought" : !selected ? "New thought" :
    (relation === "child-of" ? "Above " : relation === "parent-of" ? "Below " : "Beside ") + selected.title;
  draft = {anchor, relation, position, rename, label: els.inlineLabel.textContent};
  els.inlineOptions.hidden = !!rename;
  els.inlineOptions.textContent = selected ? "Add text or change connection…" : "Create in Inbox instead…";
  els.inlineThought.hidden = false;
  const {width, height} = els.inlineThought.getBoundingClientRect();
  const left = (graphRect.width - width) / 2 + state.view.x + position.x * state.view.scale;
  const top = (graphRect.height - height) / 2 + state.view.y + position.y * state.view.scale;
  els.inlineThought.style.left = clamp(left, 8, Math.max(8, graphRect.width - width - 8)) + "px";
  els.inlineThought.style.top = clamp(top, 68, Math.max(68, graphRect.height - height - 12)) + "px";
  els.inlineTitle.focus({preventScroll:true});
  els.inlineTitle.select();
}

function commitInline() {
  const title = els.inlineTitle.value.trim();
  if (!draft || !title) return;
  const {anchor, relation, position, rename} = draft;
  endInline();
  if (rename) {
    const thought = getThought(rename);
    if (thought && thought.title !== title) {
      pushHistory();
      thought.title = title;
      touchThought(thought);
      render();
      persistState();
    }
    return;
  }
  activeDetailsTab = "notes";
  const existing = anchor && getThoughtByTitle(title);
  if (existing) {
    if (existing.id !== anchor && !hasLinkBetween(anchor, existing.id)) addLink(anchor, existing.id, relation);
    selectThought(existing.id, {browse:true});
  } else {
    addThought(title, anchor, relation, {position, standalone: !anchor, browse:true});
  }
}

function showPeek() {
  const t = getSelectedThought();
  if (!t) return;
  els.peekTitle.textContent = t.title;
  els.peekBody.innerHTML = t.note ? renderMarkdown(t.note, getThoughtByTitle) : "<p>No notes yet.</p>";
  els.peekBody.scrollTop = 0;
  els.notePeek.hidden = false;
  els.previewClose.focus({preventScroll:true});
}

function closePeek() {
  els.notePeek.hidden = true;
  focusCanvas();
}

function moveSelection(key: string, id: string | null) {
  const positions = getVisualPositions();
  const visible: PositionMap = new Map();
  for (const card of els.nodesLayer.querySelectorAll<SVGGElement>(".node[data-id]")) {
    const cardId = card.dataset.id;
    if (positions.has(cardId) && !graphEffects.dimThoughts.has(cardId)) visible.set(cardId, positions.get(cardId));
  }
  const origin = visible.get(id);
  const next = origin ? nextCard(key, origin, visible) : visible.keys().next().value;
  if (!next) return;
  clearHoverThought();
  selectThought(next, {browse: true});
  focusCanvas();
}

function canvasShortcut(event: KeyboardEvent): boolean {
  if (stageView !== "map" || presentationMode || noteWorkspaceOpen || snapshotPanelOpen || commandPaletteOpen ||
      !els.settingsPage.hidden || inboxReviewOpen || !els.contextMenu.hidden || mobileLibraryOpen || mobileDetailsOpen) return false;
  const key = event.key;
  if (draft) {
    if (key !== "Escape") return false;
    endInline();
    return true;
  }
  if (!els.notePeek.hidden) {
    if (key === "Escape" || key === " ") closePeek();
    else if (key.toLowerCase() === "e") { closePeek(); writeSelected(); }
    else return false;
    return true;
  }
  if (event.altKey || isTextEditing(event.target)) return false;
  if (event.ctrlKey || event.metaKey) {
    if (key.toLowerCase() !== "n") return false;
    startInline(null);
    return true;
  }
  const target = event.target as Element;
  const toggle = target.closest<SVGGElement>(".branch-toggle");
  if (toggle && (key === "Enter" || key === " ")) {
    toggleBranch(toggle.dataset.id);
    focusCanvas();
    return true;
  }
  if (target !== els.graph && target !== document.body) return false;
  const id = getGraphFocusId();
  if (target === els.graph && !pointerMode && !pinch) {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) {
      moveSelection(key, id);
      return true;
    }
    if (state.selectedId && key.toLowerCase() === "l") {
      showConnections();
      return true;
    }
    if (key.toLowerCase() === "v") {
      showSavedViews();
      return true;
    }
    if (id && key.toLowerCase() === "b") {
      if (!event.repeat && connectedView()) toggleBranch(id);
      return true;
    }
    if (key === "+" || key === "=" || key === "-" || key === "0") {
      if (key === "0") els.fitButton.click();
      else zoomMap(key === "-" ? 1 / 1.1 : 1.1, 0, 0);
      return true;
    }
  }
  if (key === "Escape") {
    if (moreMenuOpen || (!sidebarHidden && !libraryPinned)) return false;
    if (!detailsHidden && !isMobileLayout()) toggleDetailsPanel();
    else els.graph.blur();
    return true;
  }
  if (key === "/") {
    showFinder();
  } else if (key === "?") {
    els.shortcutGuide.showModal();
  } else if (key === "Enter") {
    const parent = id && getParentThoughts(id)[0];
    startInline(parent?.id || id, parent ? "parent-of" : "related");
  } else if (key === "Tab" && id && target === els.graph) {
    startInline(id, event.shiftKey ? "child-of" : "parent-of");
  } else if (id && key === "F2") startInline(null, "related", undefined, id);
  else if (key.toLowerCase() === "w") els.writeMode.click();
  else if (key.toLowerCase() === "i") els.investigateMode.click();
  else if (key.toLowerCase() === "e" && state.selectedId) writeSelected();
  else if (key === " " && state.selectedId) showPeek();
  else return false;
  return true;
}

function bindCanvasTools() {
  new ResizeObserver(() => {
    const compact = els.mapStage.clientWidth < 1140;
    if (compact && els.alternateViews.parentElement !== els.moreMenu) els.moreMenu.prepend(els.alternateViews);
    else if (!compact && els.alternateViews.parentElement === els.moreMenu) els.presentationButton.before(els.alternateViews);
  }).observe(els.mapStage);
  els.writeMode.onclick = () => getSelectedThought() ? openNoteWorkspace() : openFinder();
  els.noteWorkspaceTitle.oninput = () => renameSelected(els.noteWorkspaceTitle.value);
  els.noteWorkspaceTitle.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      editor.focus();
    }
  };
  els.investigateMode.onclick = () => {
    if (pinnedThoughtId) setStageView("map");
    else switchMapWorkspace(true);
  };
  els.traceRoute.onclick = event => {
    const id = (event.target as Element).closest("button")?.dataset.id;
    if (id) selectThought(id, {browse: true});
  };
  els.tracePaths.onclick = () => {
    if (!pinnedThoughtId || !state.selectedId) return;
    openPathDialog(els.pathDialog, state, pinnedThoughtId, state.selectedId, skippedLinks, next => {
      skippedLinks = next;
      refreshInvestigation();
      renderGraph();
    }, markdown => downloadFile("investigation.md", markdown, "text/markdown"));
  };
  els.tracePin.onclick = () => switchMapWorkspace(true);
  els.traceCompare.onclick = () => {
    showSelectedNote();
    els.traceReference.open = true;
    requestAnimationFrame(() => { els.detailsPanel.parentElement.scrollTop = 0; });
  };
  els.traceText.onclick = event => {
    const id = (event.target as Element).closest<HTMLElement>("[data-mention-id]")?.dataset.mentionId;
    if (id) selectThought(id);
  };
  els.savedViewsButton.onclick = showSavedViews;
  els.mapHelp.onclick = () => {
    closeMoreMenu();
    els.shortcutGuide.showModal();
  };
  els.mapNew.onclick = () => startInline(null);
  els.mapSearch.onclick = showFinder;
  els.smallSearch.onclick = showFinder;
  els.inlineCancel.onclick = endInline;
  els.inlineThought.onsubmit = event => { event.preventDefault(); commitInline(); };
  els.inlineTitle.oninput = () => {
    if (!draft || draft.rename || !draft.anchor) return;
    const match = getThoughtByTitle(els.inlineTitle.value);
    els.inlineLabel.textContent = match ? (match.id === draft.anchor || hasLinkBetween(match.id, draft.anchor)
      ? "Open existing thought" : "Link existing thought") : draft.label;
  };
  els.inlineOptions.onclick = () => {
    if (!draft) return;
    const {anchor, relation, position} = draft;
    const bounds = els.inlineThought.getBoundingClientRect();
    endInline();
    contextAnchorId = anchor;
    openNodeContextMenu(bounds.left, bounds.top, relation, position);
    els.nodeCreateInput.value = els.inlineTitle.value;
    refreshExistingMatch();
  };
  els.previewClose.onclick = closePeek;
  els.previewWrite.onclick = () => { closePeek(); writeSelected(); };
  els.peekBody.onclick = event => {
    const target = (event.target as Element).closest<HTMLElement>("[data-mention-id]");
    if (target) {
      closePeek();
      selectThought(target.dataset.mentionId, {browse:true});
    }
  };
  els.libraryCloseButton.onclick = closeLibraryDrawer;
  els.pinLibrary.onclick = () => {
    libraryPinned = !libraryPinned;
    try { localStorage.setItem(pinKey, String(libraryPinned)); } catch { /* Session only. */ }
    renderPanelState();
    refreshGraphAfterPanelChange();
  };
}

function closeLibraryDrawer() {
  if (isMobileLayout() || sidebarHidden || libraryPinned) return;
  sidebarHidden = true;
  renderPanelState();
}

function currentPair() {
  const [a, b] = touches.values();
  const pair = touchPair(a, b);
  const rect = els.graph.getBoundingClientRect();
  pair.x -= rect.left + graphRect.width / 2;
  pair.y -= rect.top + graphRect.height / 2;
  return pair;
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === "touch") {
    if (!event.isPrimary && !touches.size) return;
    // A new primary contact starts a fresh sequence even after lost capture.
    if (event.isPrimary) {
      touches.clear();
      pinch = null;
    }
    els.graph.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size > 1) {
      event.preventDefault();
      if (touches.size > 2) return;
      stopZoomAnimation();
      clearCardDrag();
      clearCreateHandlePreview();
      clearHoverThought();
      pointerMode = null;
      pointerStart = null;
      contextAnchorId = null;
      lastTap = null;
      pinch = { start: currentPair(), view: { ...state.view } };
      return;
    }
  }
  if (!event.isPrimary || pinch) return;
  clearCardDrag();
  if (!directView()) stopFocusAnimation();
  closeContextMenu();
  clearCreateHandlePreview();
  if (event.button !== 0) return;
  event.preventDefault();
  focusCanvas();
  if (event.pointerType !== "touch") els.graph.setPointerCapture(event.pointerId);
  const branch = getClosestElement(event.target, ".branch-toggle");
  const link = getClosestElement(event.target, ".link-group");
  // Wait for touch release before activating a control. Another finger may
  // arrive, or the user may be panning from a line on a crowded map.
  if (event.pointerType === "touch" && (branch || link)) {
    startPan(event, () => branch ? toggleBranch(branch.dataset.id) : selectLink(link.dataset.linkId));
    return;
  }
  if (branch?.dataset.id) {
    toggleBranch(branch.dataset.id);
    return;
  }
  const createHandle = getClosestElement(event.target, ".node-create-handle");
  if (createHandle?.dataset.id) {
    const relation = getCreateHandleRelation(createHandle.dataset.relation);
    const direction = getCreateHandleDirection(createHandle.dataset.direction);
    contextAnchorId = createHandle.dataset.id;
    selectedLinkId = null;
    setHoverThought(contextAnchorId);
    pointerMode = {
      type: "create-handle",
      id: contextAnchorId,
      relation,
      direction,
      startX: event.clientX,
      startY: event.clientY,
    };
    pointerStart = null;
    return;
  }

  if (link) {
    selectLink(link.dataset.linkId);
    pointerMode = null;
    pointerStart = null;
    return;
  }

  const node = getClosestElement(event.target, ".node");

  if (node?.dataset.id) {
    pointerMode = { type: "node", id: node.dataset.id, startX:event.clientX, startY:event.clientY };
    pointerStart = null;
    return;
  }

  selectedLinkId = null;
  startPan(event);
}

function startPan(event: PointerEvent, tap?: () => void) {
  pointerMode = { type: "pan", tap };
  pointerStart = {
    clientX: event.clientX,
    clientY: event.clientY,
    viewX: state.view.x,
    viewY: state.view.y,
  };
}

function dropTarget(event: PointerEvent) {
  return document.elementsFromPoint(event.clientX,event.clientY)
    .map(el => el.closest<SVGGElement>(".node")).find(Boolean);
}

function onPointerMove(event: PointerEvent) {
  if (touches.has(event.pointerId)) {
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && touches.size === 2) {
      const pair = currentPair();
      const { start, view } = pinch;
      applyZoom(zoomView(view, pair.distance / start.distance, start, pair));
    }
  }
  if (pinch || !event.isPrimary) return;
  if (pointerMode?.type === "node") {
    const { id, startX, startY } = pointerMode;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!dragGhost) {
      if (Math.hypot(dx, dy) < 8) return;
      const source = els.nodesLayer.querySelector<SVGGElement>('.node[data-id="' + CSS.escape(id) + '"]');
      if (!source) return;
      dragGhost = source.cloneNode(true) as SVGGElement;
      dragGhost.classList.add("drag-ghost");
      dragGhost.removeAttribute("data-id");
      els.nodesLayer.append(dragGhost);
    }
    const origin = getVisualPositions().get(id);
    const x = origin.x + dx / state.view.scale;
    const y = origin.y + dy / state.view.scale;
    dragGhost.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + getNodeBox(id).scale + ")");
    highlightedTarget?.classList.remove("drop-target");
    highlightedTarget = dropTarget(event);
    if (highlightedTarget?.dataset.id !== id) highlightedTarget?.classList.add("drop-target");
    return;
  }
  if (pointerMode?.type === "create-handle") {
    const dragDistance = Math.hypot(event.clientX - pointerMode.startX, event.clientY - pointerMode.startY);
    createHandlePreview = {
      from: getCreateHandleGraphPoint(pointerMode.id, pointerMode.direction),
      to: clientPointToGraph(event.clientX, event.clientY),
      ready: dragDistance >= NODE_CREATE_DRAG_THRESHOLD,
    };
    renderGraph(true);
    return;
  }
  updateHoverThought(event);
  if (pointerMode?.type !== "pan" || !pointerStart) return;
  state.view.x = pointerStart.viewX + (event.clientX - pointerStart.clientX);
  state.view.y = pointerStart.viewY + (event.clientY - pointerStart.clientY);
  renderViewport();
}

// SVG pointer capture retargets native double-clicks to the canvas.
function doubleTap(event: PointerEvent, id: string | null) {
  const {clientX: x, clientY: y, timeStamp: time} = event;
  if (lastTap && lastTap.id === id && time - lastTap.time < 400 && Math.hypot(x - lastTap.x, y - lastTap.y) < 10) {
    lastTap = null;
    return true;
  }
  lastTap = { id, time, x, y };
  return false;
}

function onPointerUp(event: PointerEvent) {
  if (touches.delete(event.pointerId) && pinch) {
    // Ignore the final finger until it lifts. It must not become a tap or drop.
    if (touches.size === 2) pinch = { start: currentPair(), view: { ...state.view } };
    if (!touches.size) {
      pinch = null;
      persistState();
    }
    return;
  }
  if (!event.isPrimary || pinch) return;
  if (event.type === "pointercancel") {
    lastTap = null;
    clearCreateHandlePreview();
  } else if (pointerMode?.type === "node") {
    const { id, startX, startY } = pointerMode;
    const to = dropTarget(event)?.dataset.id;
    if (!dragGhost) {
      activeDetailsTab = "notes";
      if (event.pointerType === "mouse" && doubleTap(event, id)) {
        focusBranch(id, mapDepth(state.settings) === "all" ? 2 : mapDepth(state.settings));
      } else if (id === state.selectedId && event.pointerType !== "mouse") {
        showSelectedNote();
      } else selectThought(id, { browse: true });
    } else if (to && to !== id) {
      if (!hasLinkBetween(id, to)) addLink(id, to, "related");
    } else if (!directView() && els.graph.contains(document.elementFromPoint(event.clientX, event.clientY))) {
      const origin = getVisualPositions().get(id);
      moveCard(id, {
        x: origin.x + (event.clientX - startX) / state.view.scale,
        y: origin.y + (event.clientY - startY) / state.view.scale,
      });
    }
  } else if (pointerMode?.type === "create-handle") {
    contextAnchorId = pointerMode.id;
    const dragDistance = Math.hypot(event.clientX - pointerMode.startX, event.clientY - pointerMode.startY);
    const isClick = dragDistance <= NODE_CREATE_CLICK_THRESHOLD;
    const isReadyDrag = dragDistance >= NODE_CREATE_DRAG_THRESHOLD;
    const createPosition = isReadyDrag ? clientPointToGraph(event.clientX, event.clientY) : null;
    clearCreateHandlePreview();
    const target = dropTarget(event)?.dataset.id;
    if (isReadyDrag && target && target !== pointerMode.id) {
      addLink(pointerMode.id,target,pointerMode.relation);
      contextAnchorId = null;
    } else if (isClick || isReadyDrag) {
      startInline(pointerMode.id, pointerMode.relation, createPosition);
    } else {
      contextAnchorId = null;
    }
  } else if (pointerMode?.type === "pan") {
    if (pointerStart && Math.hypot(event.clientX - pointerStart.clientX, event.clientY - pointerStart.clientY) < 6) {
      if (pointerMode.tap) pointerMode.tap();
      else if (doubleTap(event, null) && !presentationMode) {
        startInline(null, "related", clientPointToGraph(event.clientX, event.clientY));
      }
    }
    persistState();
  }
  clearCardDrag();
  pointerMode = null;
  pointerStart = null;
}

function onGraphContextMenu(event) {
  if (pinch) {
    event.preventDefault();
    return;
  }
  const link = event.target.closest(".link-group");
  if (link) {
    event.preventDefault();
    selectLink(link.dataset.linkId);
    openLinkContextMenu(link.dataset.linkId, event.clientX, event.clientY);
    return;
  }

  const node = event.target.closest(".node");
  if (!node) return;
  event.preventDefault();
  contextAnchorId = node.dataset.id;
  setHoverThought(contextAnchorId);
  openNodeContextMenu(event.clientX, event.clientY);
}

function updateHoverThought(event) {
  if (pointerMode?.type === "pan") {
    clearHoverThought();
    return;
  }
  const createHandle = getClosestElement(event.target, ".node-create-handle");
  if (createHandle?.dataset.id) {
    setHoverThought(createHandle.dataset.id);
    return;
  }
  const node = event.target.closest(".node");
  if (node?.dataset.id) {
    setHoverThought(node.dataset.id);
    return;
  }
  scheduleHoverClear();
}

function setHoverThought(id) {
  const nextId = id || null;
  if (nextId && hoverClearTimer) {
    window.clearTimeout(hoverClearTimer);
    hoverClearTimer = undefined;
  }
  const previousPreviewId = hoverThoughtId && hoverThoughtId !== getGraphFocusId() ? hoverThoughtId : null;
  const nextPreviewId = nextId && nextId !== getGraphFocusId() ? nextId : null;
  hoverThoughtId = nextId;
  if (previousPreviewId === nextPreviewId || dragGhost) return;
  renderGraph(true);
}

function scheduleHoverClear() {
  if (!hoverThoughtId || hoverClearTimer) return;
  hoverClearTimer = window.setTimeout(() => {
    hoverClearTimer = undefined;
    setHoverThought(null);
  }, 180);
}

function clearHoverThought() {
  if (hoverClearTimer) {
    window.clearTimeout(hoverClearTimer);
    hoverClearTimer = undefined;
  }
  setHoverThought(null);
}

function selectLink(linkId) {
  if (!getLink(linkId)) return;
  selectedLinkId = linkId;
  renderGraph(true);
}

function getCreateHandleRelation(value: string | undefined): LinkRelation {
  return value === "child-of" || value === "related" ? value : "parent-of";
}

function getCreateHandleDirection(value: string | undefined): CreateHandleDirection {
  return value === "top" || value === "right" || value === "bottom" || value === "left" ? value : "bottom";
}

function clientPointToGraph(clientX: number, clientY: number): Point {
  const bounds = els.graph.getBoundingClientRect();
  return {
    x: (clientX - bounds.left - graphRect.width / 2 - state.view.x) / state.view.scale,
    y: (clientY - bounds.top - graphRect.height / 2 - state.view.y) / state.view.scale,
  };
}

function getCreateHandleGraphPoint(id: string, direction: CreateHandleDirection): Point {
  const thought = getGraphRenderThought(id) || getThought(id);
  const position = (thought && getVisualPositions().get(id)) || thought || { x: 0, y: 0 };
  const box = getGraphRenderNodeBox(id);
  const handleGap = NODE_CREATE_HANDLE_GAP;
  const offsets = {
    top: { x: 0, y: -box.baseHeight / 2 - handleGap },
    right: { x: box.baseWidth / 2 + handleGap, y: 0 },
    bottom: { x: 0, y: box.baseHeight / 2 + handleGap },
    left: { x: -box.baseWidth / 2 - handleGap, y: 0 },
  };
  const offset = offsets[direction];
  return {
    x: position.x + offset.x * box.scale,
    y: position.y + offset.y * box.scale,
  };
}

function clearCreateHandlePreview() {
  if (!createHandlePreview) return;
  createHandlePreview = null;
  renderGraph(true);
}

function startNote(button: HTMLElement) {
  contextAnchorId = state.selectedId;
  const bounds = button.getBoundingClientRect();
  const x = bounds.width ? bounds.left : (window.innerWidth - 320) / 2;
  const y = bounds.width ? bounds.bottom + 6 : window.innerHeight / 4;
  openNodeContextMenu(x, y, "related");
}

function refreshExistingMatch() {
  const anchor = getThought(contextAnchorId);
  const linked = anchor && els.nodeCreateRelationInput.value !== "inbox";
  els.createLabel.textContent = linked ? "Link or create from “" + anchor.title + "”" : "New inbox note";
  const match = linked && getThoughtByTitle(els.nodeCreateInput.value);
  const hasDraft = !!els.nodeCreateNoteInput.value.trim();
  els.createSeparate.hidden = !match || hasDraft;
  els.connectExisting.textContent = !match ? "Create & write" : hasDraft ? "Create separate" :
    match.id === contextAnchorId || hasLinkBetween(contextAnchorId, match.id) ? "Open existing" : "Link & open";
  if (els.contextMenu.getBoundingClientRect().bottom > window.innerHeight - 12) {
    els.contextMenu.style.top = Math.max(12, window.innerHeight - els.contextMenu.offsetHeight - 12) + "px";
  }
}

function showSelectedNote() {
  if (detailsHidden && !isMobileLayout()) toggleDetailsPanel();
  setDetailsTab("notes");
  openMobileDetails();
}

function writeSelected() {
  showSelectedNote();
  editor.focus();
}

function openNodeContextMenu(clientX, clientY, relation: LinkRelation = "parent-of", createPosition: Point | null = null) {
  contextLinkId = null;
  pendingNodeCreatePosition = createPosition;
  els.nodeCreateForm.hidden = false;
  els.linkEditForm.hidden = true;
  els.contextMenu.hidden = false;
  els.nodeCreateInput.value = "";
  els.nodeCreateNoteInput.value = "";
  els.noteTitles.replaceChildren(...state.thoughts.map(t => optionElement(t.title, getKindName(t.kind))));
  els.nodeCreateRelationInput.value = contextAnchorId ? relation : "inbox";
  els.nodeCreateRelationInput.disabled = !contextAnchorId;
  els.initialNote.open = false;
  els.initialNote.ontoggle = () => {
    if (!els.contextMenu.hidden && !els.nodeCreateForm.hidden) positionContextMenu(clientX, clientY);
  };
  refreshExistingMatch();
  positionContextMenu(clientX, clientY);
  els.nodeCreateInput.focus({preventScroll:true});
}

function openLinkContextMenu(linkId, clientX, clientY) {
  const link = getLink(linkId);
  if (!link) return;
  contextAnchorId = null;
  pendingNodeCreatePosition = null;
  contextLinkId = linkId;
  els.nodeCreateForm.hidden = true;
  els.linkEditForm.hidden = false;
  els.contextMenu.hidden = false;
  renderLinkEditForm(link);
  positionContextMenu(clientX, clientY);
  requestAnimationFrame(() => els.linkNameInput.focus());
}

function openLinkContextMenuFromElement(linkId, element: HTMLElement) {
  const bounds = element.getBoundingClientRect();
  openLinkContextMenu(linkId, bounds.right, bounds.bottom + 6);
}

function positionContextMenu(clientX, clientY) {
  const bounds = els.contextMenu.getBoundingClientRect();
  const width = Math.max(bounds.width, 280);
  const height = Math.max(bounds.height, 178);
  const x = Math.min(clientX, window.innerWidth - width - 12);
  const y = Math.min(clientY, window.innerHeight - height - 12);
  els.contextMenu.style.left = `${Math.max(12, x)}px`;
  els.contextMenu.style.top = `${Math.max(12, y)}px`;
}

function closeContextMenu() {
  els.contextMenu.hidden = true;
  contextAnchorId = null;
  pendingNodeCreatePosition = null;
  contextLinkId = null;
}

function onNodeCreateSubmit(event: SubmitEvent) {
  event.preventDefault();
  createFromMenu(false);
}

function createFromMenu(separate: boolean) {
  const title = els.nodeCreateInput.value.trim();
  if (!title) return;
  const relation = els.nodeCreateRelationInput.value;
  const parent = relation === "inbox" ? null : contextAnchorId;
  const position = pendingNodeCreatePosition;
  closeContextMenu();
  activeDetailsTab = "notes";
  if (parent && !separate && !els.nodeCreateNoteInput.value.trim() &&
      openTitleMatch(parent, title, relation as LinkRelation)) {
    writeSelected();
    return;
  }
  shelf = "all";
  showInboxOnly = false;
  els.searchInput.value = "";
  els.tagFilterInput.value = "";
  addThought(title, parent, parent ? relation as LinkRelation : "related", {
    note: els.nodeCreateNoteInput.value, position,
  });
  writeSelected();
}

function renderLinkEditForm(link = getLink(contextLinkId)) {
  if (!link) return;
  const from = getThought(link.from);
  const to = getThought(link.to);
  if (!from || !to) return;
  els.linkNameInput.value = link.name || "";
  els.linkDirectionInput.options[0].textContent = `${from.title} above ${to.title}`;
  els.linkDirectionInput.options[1].textContent = `${to.title} above ${from.title}`;
  els.linkDirectionInput.value = link.type === "related" ? "related" : "parent-forward";
  els.linkKeepInput.replaceChildren(optionElement(from.id, `Keep ${from.title}`), optionElement(to.id, `Keep ${to.title}`));
  els.linkKeepInput.value = [link.from, link.to].includes(state.selectedId) ? state.selectedId : link.from;
  renderLinkRetargetOptions();
}

function renderLinkRetargetOptions() {
  const keepId = els.linkKeepInput.value;
  const options = state.thoughts
    .filter((thought) => thought.id !== keepId)
    .map((thought) => optionElement(thought.id, thought.title));
  els.linkRetargetInput.replaceChildren(...options);
}

function onLinkEditSubmit(event) {
  event.preventDefault();
  const link = getLink(contextLinkId);
  if (!link) return;
  const direction = els.linkDirectionInput.value;
  const nextLink: Link = {
    ...link,
    name: els.linkNameInput.value.trim(),
    type: direction === "related" ? "related" : "parent",
    from: direction === "parent-reverse" ? link.to : link.from,
    to: direction === "parent-reverse" ? link.from : link.to,
  };
  if (isDuplicateLink(nextLink, link.id)) {
    window.alert("That connection already exists.");
    return;
  }
  pushHistory();
  link.name = nextLink.name;
  link.type = nextLink.type;
  link.from = nextLink.from;
  link.to = nextLink.to;
  selectedLinkId = link.id;
  focusPositions = null;
  render();
  persistState();
  closeContextMenu();
}

function unlinkContextLink() {
  const linkId = contextLinkId;
  if (!linkId) return;
  removeConnection(linkId);
  closeContextMenu();
}

function retargetContextLink() {
  const link = getLink(contextLinkId);
  const keepId = els.linkKeepInput.value;
  const targetId = els.linkRetargetInput.value;
  if (!link || !keepId || !targetId || keepId === targetId) return;
  const fromPositions = getVisualPositions();
  const leavingLink = clone(link);

  const relation = els.linkRetargetRelationInput.value as RetargetRelation;
  let nextFrom = keepId;
  let nextTo = targetId;
  let nextType: LinkType = relation === "related" ? "related" : "parent";
  if (relation === "child-of") {
    nextFrom = targetId;
    nextTo = keepId;
  } else if (relation === "sibling") {
    const parent = getParentThoughts(keepId)[0];
    if (!parent) {
      window.alert("This thought needs a parent before another thought can be placed as its sibling.");
      return;
    }
    nextFrom = parent.id;
    nextTo = targetId;
    nextType = "parent";
  }

  const nextLink: Link = {
    ...link,
    from: nextFrom,
    to: nextTo,
    type: nextType,
    name: els.linkNameInput.value.trim(),
  };
  if (isDuplicateLink(nextLink, link.id)) {
    window.alert("That connection already exists.");
    return;
  }
  pushHistory();
  link.from = nextLink.from;
  link.to = nextLink.to;
  link.type = nextLink.type;
  link.name = nextLink.name;
  selectedLinkId = link.id;
  renderThoughtList();
  renderDetails();
  const toPositions = computeFocusPositions(state.selectedId);
  runGraphTransition({
    fromPositions,
    toPositions,
    toView: getFocusView(state.selectedId, toPositions),
    appearingLinkIds: [link.id],
    leavingLinks: [leavingLink],
    save: true,
  });
  closeContextMenu();
}

function onDocumentPointerDown(event) {
  if (draft && !els.inlineThought.contains(event.target)) endInline();
  if (!els.notePeek.hidden && !els.notePeek.contains(event.target)) closePeek();
  if (!event.target.closest(".left-panel, #sidebarToggleButton, #mapSearch, #contextMenu, .settings-page, .snapshot-panel")) closeLibraryDrawer();
  if (!els.sections.contains(event.target)) els.sections.open = false;
  if (!els.contextMenu.hidden && !els.contextMenu.contains(event.target)) {
    closeContextMenu();
  }
  if (moreMenuOpen && !els.moreMenu.contains(event.target) && !els.moreButton.contains(event.target)) {
    closeMoreMenu();
  }
  if (
    mobileCaptureOpen &&
    isMobileLayout() &&
    !els.mobileCaptureForm.contains(event.target) &&
    event.target !== els.mobileCaptureButton
  ) {
    closeMobileCapture();
  }
}

function onWheel(event) {
  event.preventDefault();

  const rect = els.graph.getBoundingClientRect();
  const sx = event.clientX - rect.left - graphRect.width / 2;
  const sy = event.clientY - rect.top - graphRect.height / 2;
  zoomMap(event.deltaY > 0 ? 0.9 : 1.1, sx, sy);
}

function stopZoomAnimation() {
  const interrupted = focusAnimation && directView();
  stopFocusAnimation();
  if (interrupted) {
    focusPositions = computeFocusPositions();
    renderGraph();
  }
}

function applyZoom(view: ViewState) {
  const previous = state.view.scale;
  state.view = view;
  if (!isCalmMode() && (previous >= 1.2) !== (view.scale >= 1.2)) renderGraph();
  else renderViewport();
}

function zoomMap(factor: number, sx: number, sy: number) {
  stopZoomAnimation();
  applyZoom(zoomView(state.view, factor, { x: sx, y: sy }));
  persistState();
}

function exportMap() {
  syncActiveProject();
  downloadFile("thoughts-mapper-backup.json", JSON.stringify(appData, null, 2), "application/json");
}

function exportMarkdown() {
  const lines = ["# Thoughts Mapper Export", ""];
  state.thoughts
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title))
    .forEach((thought) => {
      const connections = getConnections(thought.id);
      lines.push(`## ${thought.title}`, "");
      lines.push(`- Kind: ${getKindName(thought.kind)}`);
      if (thought.tags.length) lines.push(`- Tags: ${thought.tags.map((tag) => `#${tag}`).join(" ")}`);
      if (connections.length) {
        lines.push("- Links:");
        connections
          .slice()
          .sort((a, b) => a.thought.title.localeCompare(b.thought.title))
          .forEach(({ thought: other, role, linkName }) => {
            const label = role === "related" ? "Related" : role === "parent" ? "Parent" : "Child";
            const name = linkName ? ` (${linkName})` : "";
            lines.push(`  - ${label}${name}: [[${other.title}]]`);
          });
      }
      if (thought.note.trim()) {
        lines.push("", thought.note.trim());
      }
      lines.push("");
    });
  downloadFile("thoughts-map.md", lines.join("\n"), "text/markdown");
}

async function exportMarkdownFolder() {
  const project = getActiveProject();
  const directoryPicker = (window as unknown as { showDirectoryPicker?: (options?: unknown) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
  if (directoryPicker) {
    try {
      const files = projectToMarkdownFiles(project.name, state);
      const directory = await directoryPicker({ mode: "readwrite" });
      for (const file of files) {
        try {
          await directory.getFileHandle(file.name);
          window.alert("This folder already contains " + file.name + ". Choose an empty folder to avoid overwriting notes.");
          return;
        } catch (error) {
          if ((error as DOMException).name !== "NotFoundError") throw error;
        }
      }
      await Promise.all(files.map((file) => writeFileToDirectory(directory, file)));
      setStatus("Markdown folder exported");
      return;
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") {
        setStatus("Export cancelled");
        return;
      }
    }
  }
  exportBundle();
}

function exportBundle() {
  const project = getActiveProject();
  downloadFile(`${slugifyFilename(project.name, "thoughts-map")}-markdown.md`, projectToMarkdownBundle(project.name, state), "text/markdown");
  setStatus("Markdown bundle exported");
}

function exportOpml() {
  const project = getActiveProject();
  downloadFile(`${slugifyFilename(project.name, "thoughts-map")}.opml`, projectToOpml(project.name, state), "text/x-opml");
}

function exportJsonCanvas() {
  const project = getActiveProject();
  downloadFile(`${slugifyFilename(project.name, "thoughts-map")}.canvas`, JSON.stringify(projectToJsonCanvas(state), null, 2), "application/json");
}

function exportSvg() {
  downloadFile("thoughts-map.svg", serializeGraphSvg(), "image/svg+xml");
}

function exportPng() {
  const svgText = serializeGraphSvg();
  const image = new Image();
  const blob = new Blob([svgText], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(graphRect.width));
    canvas.height = Math.max(1, Math.round(graphRect.height));
    const context = canvas.getContext("2d");
    if (!context) {
      URL.revokeObjectURL(url);
      setStatus("PNG export failed");
      return;
    }
    context.drawImage(image, 0, 0);
    canvas.toBlob((pngBlob) => {
      URL.revokeObjectURL(url);
      if (!pngBlob) {
        setStatus("PNG export failed");
        return;
      }
      const pngUrl = URL.createObjectURL(pngBlob);
      const anchor = document.createElement("a");
      anchor.href = pngUrl;
      anchor.download = "thoughts-map.png";
      anchor.click();
      URL.revokeObjectURL(pngUrl);
    }, "image/png");
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus("PNG export failed");
  };
  image.src = url;
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function writeFileToDirectory(directory: FileSystemDirectoryHandle, file: TextFile): Promise<void> {
  const handle = await directory.getFileHandle(file.name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(file.text);
  await writable.close();
}

function serializeGraphSvg(): string {
  renderGraph();
  const clone = els.graph.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(Math.round(graphRect.width)));
  clone.setAttribute("height", String(Math.round(graphRect.height)));
  clone.setAttribute("viewBox", `0 0 ${Math.round(graphRect.width)} ${Math.round(graphRect.height)}`);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = `${collectStylesheetText()}\n${serializeCssVariables()}`;
  clone.prepend(style);
  return new XMLSerializer().serializeToString(clone);
}

function serializeCssVariables(): string {
  const computed = getComputedStyle(document.body);
  const variables = [
    "--stage-bg",
    "--node-fill",
    "--node-stroke",
    "--link",
    "--active-link",
    "--accent",
    "--accent-strong",
    "--ink",
    "--muted",
    "--line",
    "--panel-strong",
    "--preview",
    "--preview-soft",
  ].map((name) => `${name}: ${computed.getPropertyValue(name).trim()};`).join(" ");
  return `:root { ${variables} }`;
}

function collectStylesheetText(): string {
  return Array.from(document.styleSheets).map((sheet) => {
    try {
      return Array.from(sheet.cssRules).map((rule) => rule.cssText).join("\n");
    } catch {
      return "";
    }
  }).join("\n");
}

function importMap(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (parsed && Array.isArray(parsed.projects)) {
        if (!parsed.projects.length || parsed.projects.some(p => !Array.isArray(p?.state?.thoughts))) throw new Error("Invalid projects");
        const approved = window.confirm("Importing this JSON backup will replace all Thoughts Mapper projects on this browser.");
        if (!approved) {
          setStatus("Import cancelled");
          return;
        }
        checkpoint();
        appData = sanitizeAppData(parsed);
        state = clone(getActiveProject().state);
      } else {
        if (!Array.isArray(parsed?.thoughts)) throw new Error("Invalid map");
        const approved = window.confirm("Importing this JSON map will replace the current project, including thoughts, notes, links, tags, positions, and settings.");
        if (!approved) {
          setStatus("Import cancelled");
          return;
        }
        pushHistory();
        checkpoint();
        state = sanitizeState(parsed);
        syncActiveProject();
      }
      resetProjectSessionState();
      render();
      requestAnimationFrame(() => fitToGraph());
      persistState();
      setStatus("JSON imported");
    } catch {
      window.alert("That file could not be imported.");
      setStatus("Import failed");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

async function importMarkdown(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []).filter(f => /\.(md|markdown)$/i.test(f.name));
  if (!files.length) {
    setStatus("No Markdown files found");
    input.value = "";
    return;
  }
  try {
    const textFiles = await readTextFiles(files);
    const imported = markdownFilesToState(textFiles, state);
    if (!imported.thoughts.length) throw new Error("No notes");
    const name = files[0].webkitRelativePath.split("/")[0] || files[0].name.replace(/\.(md|markdown)$/i,"");
    const project = createProject(name, imported);
    syncActiveProject();
    appData.projects.push(project);
    appData.activeProjectId = project.id;
    state = clone(project.state);
    shelf = "all";
    resetProjectSessionState();
    render();
    requestAnimationFrame(() => fitToGraph());
    persistState();
    setStatus("Markdown imported");
  } catch {
    window.alert("Those Markdown files could not be imported.");
    setStatus("Import failed");
  } finally {
    input.value = "";
  }
}

async function importOpml(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const document = new DOMParser().parseFromString(text, "application/xml");
    if (document.querySelector("parsererror")) throw new Error("Invalid OPML");
    const approved = window.confirm("Importing OPML will replace the current project.");
    if (!approved) {
      setStatus("Import cancelled");
      return;
    }
    pushHistory();
    checkpoint();
    state = sanitizeState(opmlDocumentToState(document, state));
    syncActiveProject();
    resetProjectSessionState();
    render();
    requestAnimationFrame(() => fitToGraph());
    persistState();
    setStatus("OPML imported");
  } catch {
    window.alert("That OPML file could not be imported.");
    setStatus("Import failed");
  } finally {
    input.value = "";
  }
}

async function importJsonCanvas(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const approved = window.confirm("Importing JSON Canvas will replace the current project.");
    if (!approved) {
      setStatus("Import cancelled");
      return;
    }
    pushHistory();
    checkpoint();
    state = sanitizeState(jsonCanvasToState(parsed, state));
    syncActiveProject();
    resetProjectSessionState();
    render();
    requestAnimationFrame(() => fitToGraph());
    persistState();
    setStatus("JSON Canvas imported");
  } catch {
    window.alert("That JSON Canvas file could not be imported.");
    setStatus("Import failed");
  } finally {
    input.value = "";
  }
}

async function readTextFiles(files: File[]): Promise<TextFile[]> {
  return Promise.all(files.map(async (file) => ({
    name: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    text: await file.text(),
  })));
}

function getLink(id) {
  return state.links.find((link) => link.id === id);
}

function syncSelectedLink() {
  if (selectedLinkId && !getLink(selectedLinkId)) selectedLinkId = null;
  if (contextLinkId && !getLink(contextLinkId)) contextLinkId = null;
}

function isDuplicateLink(nextLink, ignoreId = null) {
  return state.links.some((link) => {
    if (link.id === ignoreId) return false;
    if (nextLink.type === "related") {
      return link.type === "related" && ((link.from === nextLink.from && link.to === nextLink.to) || (link.from === nextLink.to && link.to === nextLink.from));
    }
    return link.type !== "related" && link.from === nextLink.from && link.to === nextLink.to;
  });
}

function getSelectedThought() {
  return getThought(state.selectedId);
}

function getClosestElement(target: EventTarget | null, selector: string): HTMLElement | null {
  return target instanceof Element ? target.closest(selector) : null;
}

function svg(tag: string, attrs: SvgAttrs = {}, text?: string): SVGElement {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  if (text !== undefined) element.textContent = text;
  return element;
}

function trimLabel(label, length) {
  return label.length > length ? `${label.slice(0, length - 1)}...` : label;
}
