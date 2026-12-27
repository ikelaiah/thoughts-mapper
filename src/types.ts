export type KindDefinition = {
  id: string;
  name: string;
  color: string;
};

export type Thought = {
  id: string;
  title: string;
  kind: string;
  favorite?: boolean;
  mapPosition?: Point;
  standalone?: boolean;
  note: string;
  tags: string[];
  attachments: ThoughtAttachment[];
  updatedAt?: string;
  x: number;
  y: number;
};

export type ThoughtAttachmentKind = "url" | "file";

export type ThoughtAttachment = {
  id: string;
  kind: ThoughtAttachmentKind;
  title: string;
  ref: string;
  preview?: string;
};

export type LinkType = "parent" | "related";

export type Link = {
  id: string;
  from: string;
  to: string;
  type: LinkType;
  name?: string;
};

export type ViewState = {
  x: number;
  y: number;
  scale: number;
};

export type MapSettings = {
  theme: string;
  background: string;
  calmMode: boolean;
  directOnly?: boolean;
  depth?: import("./map-exploration").MapDepth;
  exploration?: import("./map-exploration").Exploration;
  lineThickness: number;
  connectionType: "straight" | "curve";
  lineEndpoint: "floating" | "touching";
};

export type ProjectState = {
  kinds: KindDefinition[];
  defaultKindId: string;
  thoughts: Thought[];
  links: Link[];
  selectedId: string | null;
  view: ViewState;
  settings: MapSettings;
  savedViews?: import("./saved-views").SavedView[];
};

export type Project = {
  id: string;
  name: string;
  state: ProjectState;
  snapshots: ProjectSnapshot[];
  updatedAt?: string;
};

export type ProjectSnapshot = {
  id: string;
  name: string;
  createdAt: string;
  state: ProjectState;
};

export type AppData = {
  version: number;
  activeProjectId: string;
  projects: Project[];
};

export type TemplateDefinition = {
  id: string;
  name: string;
  root: string;
  tags: string[];
  children: [string, string, string][];
};

export type Point = {
  x: number;
  y: number;
};

export type NodeBox = {
  scale: number;
  baseWidth: number;
  baseHeight: number;
  hitBaseWidth: number;
  hitBaseHeight: number;
  width: number;
  height: number;
};

export type GraphDepthStyle = {
  branch?: import("./map-exploration").Branch;
  level: number;
  scale: number;
  opacity: number;
};

export type LinkRelation = "parent-of" | "child-of" | "related";
export type RetargetRelation = LinkRelation | "sibling";
export type DetailsTabId = "details" | "notes" | "links" | "sources";
export type StageViewId = "map" | "outline" | "walk";
export type CreateHandleDirection = "top" | "right" | "bottom" | "left";
export type PositionMap = Map<string, Point>;
export type SvgAttrs = Record<string, string | number | boolean>;
export type AddThoughtOptions = { standalone?: boolean; browse?: boolean; select?: boolean; center?: boolean; note?: string; position?: Point | null };
export type SelectThoughtOptions = { center?: boolean; browse?: boolean };
export type CenterOptions = { save?: boolean };
export type RowOptions = { gap?: number };
export type ColumnOptions = { gap?: number; side?: "left" | "right" };
export type CreateKindOptions = { assignToThoughtId?: string };
export type AddKindOptions = { select?: boolean; makeDefault?: boolean };
export type MobileLibraryOptions = { focusSearch?: boolean };

export type PointerMode =
  | { type: "node"; id: string; startX:number; startY:number }
  | { type: "create-handle"; id: string; relation: LinkRelation; direction: CreateHandleDirection; startX: number; startY: number }
  | { type: "pan"; tap?: () => void };

export type PointerStart = {
  clientX: number;
  clientY: number;
  viewX: number;
  viewY: number;
};

export type LinkRenderEffect = {
  id: string;
  link: Link;
};

export type CreateHandlePreview = {
  from: Point;
  to: Point;
  ready: boolean;
};

export type ThoughtRenderEffect = {
  thought: Thought;
  position: Point;
  box?: NodeBox;
  mode?: "deleting" | "dim";
};

export type GraphEffects = {
  appearingLinkIds: Set<string>;
  leavingLinks: LinkRenderEffect[];
  dimThoughts: Map<string, ThoughtRenderEffect>;
};

export type GraphTransitionOptions = {
  fromPositions: PositionMap;
  toPositions: PositionMap;
  toView: ViewState | null;
  appearingLinkIds?: string[];
  leavingLinks?: Link[];
  dimThoughtIds?: string[];
  dimThoughts?: ThoughtRenderEffect[];
  delay?: number;
  save?: boolean;
};

export type AppElements = {
  appShell: HTMLElement;
  manageProject: HTMLDetailsElement;
  captureToggle: HTMLButtonElement;
  addConnection: HTMLButtonElement;
  zoomIn: HTMLButtonElement;
  zoomOut: HTMLButtonElement;
  depthToggle: HTMLDivElement;
  noteConnections: HTMLElement;
  shortcutCount: HTMLElement;
  leftResizeHandle: HTMLElement;
  rightResizeHandle: HTMLElement;
  saveState: HTMLElement;
  libraryCloseButton: HTMLButtonElement;
  projectControls: HTMLElement;
  projectSelect: HTMLSelectElement;
  projectNameInput: HTMLInputElement;
  newProjectToggleButton: HTMLButtonElement;
  newProjectPanel: HTMLElement;
  templateSelect: HTMLSelectElement;
  newProjectNameInput: HTMLInputElement;
  createTemplateButton: HTMLButtonElement;
  libraryTabs: HTMLElement;
  favoriteButton: HTMLButtonElement;
  arrangeButton: HTMLButtonElement;
  browseBar: HTMLDivElement;
  openSelection: HTMLButtonElement;
  createSeparate: HTMLButtonElement;
  noteTitles: HTMLDataListElement;
  pinLibrary: HTMLButtonElement;
  mapSearch: HTMLButtonElement;
  mapNew: HTMLButtonElement;
  focusBranch: HTMLButtonElement;
  followSelection: HTMLButtonElement;
  inlineCancel: HTMLButtonElement;
  inlineSubmit: HTMLButtonElement;
  inlineOptions: HTMLButtonElement;
  previewWrite: HTMLButtonElement;
  previewClose: HTMLButtonElement;
  mapProject: HTMLSpanElement;
  inlineThought: HTMLFormElement;
  inlineTitle: HTMLInputElement;
  inlineLabel: HTMLSpanElement;
  notePeek: HTMLDivElement;
  peekTitle: HTMLHeadingElement;
  peekBody: HTMLDivElement;
  mapHelp: HTMLButtonElement;
  shortcutGuide: HTMLDialogElement;
  writeMode: HTMLButtonElement;
  investigateMode: HTMLButtonElement;
  pathDialog: HTMLDialogElement;
  tracePaths: HTMLButtonElement;
  tracePin: HTMLButtonElement;
  traceCompare: HTMLButtonElement;
  findWritingNote: HTMLButtonElement;
  createWritingNote: HTMLButtonElement;
  linkWritingNote: HTMLButtonElement;
  traceBar: HTMLDivElement;
  traceRoute: HTMLDivElement;
  traceReference: HTMLDetailsElement;
  traceName: HTMLSpanElement;
  traceText: HTMLDivElement;
  alternateViews: HTMLDivElement;
  writingPicker: HTMLDialogElement;
  writingQuery: HTMLInputElement;
  writingResults: HTMLDivElement;
  searchHelp: HTMLButtonElement;
  smallSearch: HTMLButtonElement;
  searchScopes: HTMLDivElement;
  searchTips: HTMLDivElement;
  searchSummary: HTMLSpanElement;
  searchKeys: HTMLSpanElement;
  mapStatus: HTMLDivElement;
  sheetGrip: HTMLButtonElement;
  savedViewsButton: HTMLButtonElement;
  viewPicker: HTMLDialogElement;
  viewProject: HTMLDivElement;
  viewForm: HTMLFormElement;
  viewName: HTMLInputElement;
  viewSave: HTMLButtonElement;
  viewList: HTMLDivElement;
  viewFeedback: HTMLDivElement;
  viewSummary: HTMLDivElement;
  connectMap: HTMLButtonElement;
  connectMenu: HTMLButtonElement;
  connectNote: HTMLButtonElement;
  connectWriting: HTMLButtonElement;
  connectDialog: HTMLDialogElement;
  connectAnchor: HTMLSpanElement;
  connectQuery: HTMLInputElement;
  connectChoices: HTMLDivElement;
  connectPicked: HTMLDivElement;
  connectStatus: HTMLSpanElement;
  connectApply: HTMLButtonElement;
  connectDirection: HTMLDivElement;
  backButton: HTMLButtonElement;
  forwardButton: HTMLButtonElement;
  referencesList: HTMLElement;
  bundleButton: HTMLButtonElement;
  markdownFilesInput: HTMLInputElement;
  recoveryList: HTMLElement;
  newNote: HTMLButtonElement;
  sections: HTMLDetailsElement;
  sectionLabel: HTMLElement;
  noteTags: HTMLButtonElement;
  createLabel: HTMLElement;
  connectExisting: HTMLButtonElement;
  initialNote: HTMLDetailsElement;
  newLinked: HTMLButtonElement;
  searchInput: HTMLInputElement;
  quickCaptureForm: HTMLFormElement;
  quickCaptureInput: HTMLInputElement;
  tagFilterInput: HTMLSelectElement;
  inboxFilterButton: HTMLButtonElement;
  reviewButton: HTMLButtonElement;
  inboxCount: HTMLElement;
  thoughtCount: HTMLElement;
  thoughtList: HTMLElement;
  sidebarActions: HTMLElement;
  exportButton: HTMLButtonElement;
  markdownExportButton: HTMLButtonElement;
  markdownFolderExportButton: HTMLButtonElement;
  opmlExportButton: HTMLButtonElement;
  jsonCanvasExportButton: HTMLButtonElement;
  svgExportButton: HTMLButtonElement;
  pngExportButton: HTMLButtonElement;
  snapshotButton: HTMLButtonElement;
  importInput: HTMLInputElement;
  markdownImportInput: HTMLInputElement;
  opmlImportInput: HTMLInputElement;
  jsonCanvasImportInput: HTMLInputElement;
  sidebarToggleButton: HTMLButtonElement;
  detailsToggleButton: HTMLButtonElement;
  moreButton: HTMLButtonElement;
  moreMenu: HTMLElement;
  undoButton: HTMLButtonElement;
  redoButton: HTMLButtonElement;
  fitButton: HTMLButtonElement;
  zoomFactor: HTMLOutputElement;
  centerButton: HTMLButtonElement;
  resetButton: HTMLButtonElement;
  settingsButton: HTMLButtonElement;
  settingsMenuButton: HTMLButtonElement;
  mapStage: HTMLElement;
  stagePrompt: HTMLElement;
  mapViewButton: HTMLButtonElement;
  outlineViewButton: HTMLButtonElement;
  walkViewButton: HTMLButtonElement;
  presentationButton: HTMLButtonElement;
  outlineView: HTMLElement;
  outlineTitle: HTMLElement;
  outlineSummary: HTMLElement;
  outlineTree: HTMLElement;
  walkView: HTMLElement;
  walkTitle: HTMLElement;
  walkMeta: HTMLElement;
  walkNote: HTMLElement;
  walkContext: HTMLElement;
  walkProgress: HTMLElement;
  walkPrevButton: HTMLButtonElement;
  walkNextButton: HTMLButtonElement;
  walkMapButton: HTMLButtonElement;
  settingsPage: HTMLElement;
  settingsCloseButton: HTMLButtonElement;
  mobileManagement: HTMLElement;
  colourSchemeInput: HTMLSelectElement;
  calmModeInput: HTMLInputElement;
  lineThicknessInput: HTMLInputElement;
  lineThicknessValue: HTMLOutputElement;
  connectionTypeInput: HTMLSelectElement;
  lineEndpointInput: HTMLSelectElement;
  kindList: HTMLElement;
  newKindNameInput: HTMLInputElement;
  newKindColorInput: HTMLInputElement;
  addKindButton: HTMLButtonElement;
  graph: SVGSVGElement;
  graphBackground: SVGRectElement;
  viewport: SVGGElement;
  linksLayer: SVGGElement;
  nodesLayer: SVGGElement;
  detailsEmpty: HTMLElement;
  detailsCloseButton: HTMLButtonElement;
  detailsPanel: HTMLElement;
  detailsTabDetails: HTMLButtonElement;
  detailsTabNotes: HTMLButtonElement;
  detailsTabLinks: HTMLButtonElement;
  detailsTabSources: HTMLButtonElement;
  detailsTabPanelDetails: HTMLElement;
  detailsTabPanelNotes: HTMLElement;
  detailsTabPanelLinks: HTMLElement;
  detailsTabPanelSources: HTMLElement;
  selectedType: HTMLElement;
  deleteButton: HTMLButtonElement;
  titleInput: HTMLTextAreaElement;
  formatNote: HTMLButtonElement;
  kindInput: HTMLSelectElement;
  kindDefaultButton: HTMLButtonElement;
  tagInput: HTMLInputElement;
  inboxPlacementPanel: HTMLElement;
  placeTargetInput: HTMLSelectElement;
  placeRelationInput: HTMLSelectElement;
  placeThoughtButton: HTMLButtonElement;
  placePreviewText: HTMLElement;
  openNoteWorkspaceButton: HTMLButtonElement;
  noteSlot: HTMLElement;
  noteEditor: HTMLElement;
  noteSaveState: HTMLElement;
  noteWorkspace: HTMLElement;
  noteWorkspaceTitle: HTMLInputElement;
  noteWorkspaceInput: HTMLElement;
  closeNoteWorkspaceButton: HTMLButtonElement;
  linkForm: HTMLFormElement;
  linkTargetInput: HTMLInputElement;
  linkTargetOptions: HTMLDataListElement;
  linkRelationInput: HTMLSelectElement;
  linkSubmitButton: HTMLButtonElement;
  linkPreviewText: HTMLElement;
  connectedThoughtForm: HTMLFormElement;
  connectedThoughtTitleInput: HTMLInputElement;
  connectedThoughtRelationInput: HTMLSelectElement;
  connectedThoughtSubmitButton: HTMLButtonElement;
  connectionCount: HTMLElement;
  connectionList: HTMLElement;
  backlinkCount: HTMLElement;
  backlinkList: HTMLElement;
  mentionCount: HTMLElement;
  mentionList: HTMLElement;
  attachmentForm: HTMLFormElement;
  attachmentKindInput: HTMLSelectElement;
  attachmentTitleInput: HTMLInputElement;
  attachmentRefInput: HTMLInputElement;
  attachmentList: HTMLElement;
  inboxReviewPanel: HTMLElement;
  reviewModeInput: HTMLSelectElement;
  inboxReviewProgress: HTMLElement;
  inboxReviewCloseButton: HTMLButtonElement;
  inboxReviewPrevButton: HTMLButtonElement;
  inboxReviewNextButton: HTMLButtonElement;
  inboxReviewTitle: HTMLElement;
  inboxReviewNote: HTMLElement;
  inboxReviewTargetInput: HTMLSelectElement;
  inboxReviewPreview: HTMLElement;
  inboxReviewChildButton: HTMLButtonElement;
  inboxReviewParentButton: HTMLButtonElement;
  inboxReviewRelatedButton: HTMLButtonElement;
  inboxReviewKeepButton: HTMLButtonElement;
  reviewOpenNoteButton: HTMLButtonElement;
  reviewFixButton: HTMLButtonElement;
  commandPalette: HTMLElement;
  commandPaletteInput: HTMLInputElement;
  commandPaletteList: HTMLElement;
  commandPaletteHint: HTMLElement;
  commandPaletteCloseButton: HTMLButtonElement;
  snapshotPanel: HTMLElement;
  snapshotNameInput: HTMLInputElement;
  createSnapshotButton: HTMLButtonElement;
  snapshotList: HTMLElement;
  snapshotCloseButton: HTMLButtonElement;
  contextMenu: HTMLElement;
  nodeCreateForm: HTMLFormElement;
  nodeCreateInput: HTMLInputElement;
  nodeCreateNoteInput: HTMLTextAreaElement;
  nodeCreateRelationInput: HTMLSelectElement;
  nodeCreateCancelButton: HTMLButtonElement;
  linkEditForm: HTMLFormElement;
  linkNameInput: HTMLInputElement;
  linkDirectionInput: HTMLSelectElement;
  linkUnlinkButton: HTMLButtonElement;
  linkKeepInput: HTMLSelectElement;
  linkRetargetInput: HTMLSelectElement;
  linkRetargetRelationInput: HTMLSelectElement;
  linkRetargetButton: HTMLButtonElement;
  mobileScrim: HTMLButtonElement;
  mobileCaptureButton: HTMLButtonElement;
  mobileCaptureForm: HTMLFormElement;
  mobileCaptureInput: HTMLInputElement;
  mobileCaptureCancelButton: HTMLButtonElement;
};
