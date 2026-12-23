import { wikiTitles } from "./library";
import { defaultKindDefinitions, seedState } from "./constants";
import { normalizeTags } from "./normalizers";
import type { Link, ProjectState, Thought, ThoughtAttachment } from "./types";
import { clone, makeId } from "./utils";

export type TextFile = {
  name: string;
  text: string;
};

export type JsonCanvasDocument = {
  nodes?: JsonCanvasNode[];
  edges?: JsonCanvasEdge[];
};

type JsonCanvasNode = {
  id?: string;
  type?: string;
  text?: string;
  file?: string;
  url?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: string;
};

type JsonCanvasEdge = {
  id?: string;
  fromNode?: string;
  toNode?: string;
  label?: string;
};

const MARKDOWN_EXTENSION = /\.(md|markdown)$/i;

export function slugifyFilename(value: unknown, fallback = "thought"): string {
  const slug = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || fallback;
}

export function projectToMarkdownFiles(projectName: string, state: ProjectState): TextFile[] {
  const used = new Set<string>(["index.md"]);
  const files = state.thoughts
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((thought) => {
      const base = slugifyFilename(thought.title, slugifyFilename(thought.id));
      let filename = `${base}.md`;
      let suffix = 2;
      while (used.has(filename)) {
        filename = `${base}-${suffix}.md`;
        suffix += 1;
      }
      used.add(filename);
      return {
        name: filename,
        text: thoughtToMarkdown(thought, state),
      };
    });

  return [
    {
      name: "index.md",
      text: createMarkdownIndex(projectName, state),
    },
    ...files,
  ];
}

export function projectToMarkdownBundle(projectName: string, state: ProjectState): string {
  return "<!-- thoughts-mapper-bundle -->\n"+projectToMarkdownFiles(projectName,state)
    .map(file => "<!-- mapper-file "+file.name+" -->\n"+file.text).join("\n\n");
}

function unpack(file: TextFile): TextFile[] {
  if (!file.text.startsWith("<!-- thoughts-mapper-bundle -->")) return [file];
  const parts = file.text.split(/(?:^|\r?\n\r?\n)<!-- mapper-file ([^\n]+) -->\r?\n/m);
  const result: TextFile[] = [];
  for (let i=1;i<parts.length;i+=2) result.push({name:parts[i], text:parts[i+1]});
  return result;
}

export function markdownFilesToState(files: TextFile[], base: ProjectState = seedState): ProjectState {
  const markdownFiles = files.filter(f => MARKDOWN_EXTENSION.test(f.name)).flatMap(unpack)
    .filter(f => !f.text.startsWith("<!-- thoughts-mapper-index -->"))
    .sort((a,b) => a.name.localeCompare(b.name));
  const records = markdownFiles.map(readMarkdown);
  const thoughts = records.map(r => r.thought);
  const ids = new Set(thoughts.map(t => t.id));
  if (ids.size !== thoughts.length) throw new Error("Duplicate note IDs");
  const kinds = new Map((base.kinds || defaultKindDefinitions).map(k => [k.id,k]));
  const paths = new Map(markdownFiles.map((f,i) => [new URL(f.name,"https://local/").pathname,thoughts[i]]));
  for (const r of records) if (r.definition?.id) kinds.set(r.definition.id,r.definition);
  const byTitle = new Map(thoughts.map((thought) => [thought.title.toLowerCase(), thought]));
  const links: Link[] = [];
  const seenLinks = new Set<string>();
  const addLink = (from: string, to: string, type: "parent" | "related", original?: Link) => {
    const key = type === "related" ? `related:${[from, to].sort().join(":")}` : `parent:${from}:${to}`;
    if (seenLinks.has(key) || from === to) return;
    seenLinks.add(key);
    links.push({ id: original?.id || makeId("l"), from, to, type, name:original?.name });
  };

  for (const {thought,links} of records) {
    for (const link of links) if (ids.has(link?.to)) addLink(thought.id,link.to,link.type,link);
  }
  thoughts.forEach((thought,index) => {
    const related = (target?: Thought) => {
      if (target && !links.some(l => l.type === "parent" && [l.from,l.to].includes(thought.id) && [l.from,l.to].includes(target.id)))
        addLink(thought.id,target.id,"related");
    };
    for (const match of thought.note.matchAll(/\]\(([^)]+?\.md(?:#[^)]*)?)\)/gi)) {
      const file = new URL(markdownFiles[index].name,"https://local/");
      if (/^(?:[a-z]+:|\/\/)/i.test(match[1])) continue;
      const url = new URL(match[1],file);
      if (url.origin === file.origin) related(paths.get(url.pathname));
    }
    getMarkdownConnectionEntries(thought.note).forEach((entry) => {
      const target = byTitle.get(entry.title.toLowerCase());
      if (!target || target.id === thought.id) return;
      if (entry.role === "parent") addLink(target.id, thought.id, "parent");
      else if (entry.role === "child") addLink(thought.id, target.id, "parent");
      else addLink(thought.id, target.id, "related");
    });
    wikiTitles(removeMarkdownConnectionLines(thought.note)).forEach((title) => {
      const target = byTitle.get(title.toLowerCase());
      if (!target || target.id === thought.id) return;
      related(target);
    });
  });

  return {
    kinds: clone([...kinds.values()]),
    defaultKindId: base.defaultKindId || defaultKindDefinitions[0].id,
    thoughts,
    links,
    selectedId: thoughts[0]?.id || null,
    view: { x: 0, y: 0, scale: 1 },
    settings: clone(base.settings || seedState.settings),
  };
}

export function projectToJsonCanvas(state: ProjectState): JsonCanvasDocument {
  return {
    nodes: state.thoughts.map((thought) => ({
      id: thought.id,
      type: "text",
      text: [`# ${thought.title}`, "", thought.note.trim()].filter(Boolean).join("\n"),
      x: Math.round(thought.mapPosition?.x ?? thought.x),
      y: Math.round(thought.mapPosition?.y ?? thought.y),
      width: 260,
      height: Math.max(120, Math.min(360, 120 + thought.note.length / 4)),
    })),
    edges: state.links.map((link) => ({
      id: link.id,
      fromNode: link.from,
      toNode: link.to,
      label: link.type === "related" ? "related" : link.name || "",
    })),
  };
}

export function jsonCanvasToState(canvas: JsonCanvasDocument, base: ProjectState = seedState): ProjectState {
  const nodes = Array.isArray(canvas?.nodes) ? canvas.nodes : [];
  const thoughts: Thought[] = nodes
    .map((node, index) => jsonCanvasNodeToThought(node, index))
    .filter((thought): thought is Thought => Boolean(thought));
  const ids = new Set(thoughts.map((thought) => thought.id));
  const links: Link[] = (Array.isArray(canvas?.edges) ? canvas.edges : [])
    .filter((edge) => edge?.fromNode && edge?.toNode && ids.has(edge.fromNode) && ids.has(edge.toNode) && edge.fromNode !== edge.toNode)
    .map((edge) => ({
      id: edge.id || makeId("l"),
      from: String(edge.fromNode),
      to: String(edge.toNode),
      type: String(edge.label || "").toLowerCase().includes("related") ? "related" : "parent",
      name: String(edge.label || "").toLowerCase().includes("related") ? "" : String(edge.label || "").slice(0, 80),
    }));

  return {
    kinds: clone(base.kinds || defaultKindDefinitions),
    defaultKindId: base.defaultKindId || defaultKindDefinitions[0].id,
    thoughts,
    links,
    selectedId: thoughts[0]?.id || null,
    view: { x: 0, y: 0, scale: 1 },
    settings: clone(base.settings || seedState.settings),
  };
}

export function projectToOpml(projectName: string, state: ProjectState): string {
  const roots = getHierarchyRoots(state);
  const placed = new Set<string>();
  const body = roots.map((thought) => thoughtToOpmlOutline(thought, state, placed, 4)).join("\n");
  const orphaned = state.thoughts
    .filter((thought) => !placed.has(thought.id))
    .map((thought) => thoughtToOpmlOutline(thought, state, placed, 4))
    .join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head>",
    `    <title>${escapeXml(projectName || "Thoughts Mapper")}</title>`,
    "  </head>",
    "  <body>",
    body,
    orphaned,
    "  </body>",
    "</opml>",
    "",
  ].filter((line) => line !== "").join("\n");
}

export function opmlDocumentToState(document: Document, base: ProjectState = seedState): ProjectState {
  const body = document.querySelector("body");
  const roots = body ? Array.from(body.children).filter((element) => element.tagName.toLowerCase() === "outline") : [];
  const thoughts: Thought[] = [];
  const links: Link[] = [];
  const walk = (element: Element, parentId: string | null, depth: number, siblingIndex: number): void => {
    const id = element.getAttribute("_id") || makeId("t");
    const note = element.getAttribute("_note") || element.getAttribute("note") || "";
    const tags = normalizeTags(element.getAttribute("_tags") || "");
    const ref = element.getAttribute("url") || element.getAttribute("xmlUrl") || "";
    const attachments: ThoughtAttachment[] = ref
      ? [{ id: makeId("source"), kind: "url", title: "OPML source", ref, preview: "" }]
      : [];
    thoughts.push({
      id,
      title: (element.getAttribute("text") || element.getAttribute("title") || "Untitled").slice(0, 80),
      kind: element.getAttribute("_kind") || base.defaultKindId || defaultKindDefinitions[0].id,
      note,
      tags,
      attachments,
      updatedAt: new Date().toISOString(),
      x: siblingIndex * 230 - 230,
      y: depth * 180,
    });
    if (parentId) links.push({ id: makeId("l"), from: parentId, to: id, type: "parent" });
    Array.from(element.children)
      .filter((child) => child.tagName.toLowerCase() === "outline")
      .forEach((child, index) => walk(child, id, depth + 1, index));
  };

  roots.forEach((root, index) => walk(root, null, 0, index));
  return {
    kinds: clone(base.kinds || defaultKindDefinitions),
    defaultKindId: base.defaultKindId || defaultKindDefinitions[0].id,
    thoughts,
    links,
    selectedId: thoughts[0]?.id || null,
    view: { x: 0, y: 0, scale: 1 },
    settings: clone(base.settings || seedState.settings),
  };
}

function thoughtToMarkdown(thought: Thought, state: ProjectState): string {
  const {title,note,tags,...fields} = thought;
  const metadata = {
    ...fields,
    definition: state.kinds.find(k => k.id === thought.kind),
    links: state.links.filter(l => l.from === thought.id),
  };
  return ["---", "title: "+JSON.stringify(title), "tags: "+JSON.stringify(tags),
    "thoughts_mapper: "+JSON.stringify(metadata), "---", note].join("\n");
}

function createMarkdownIndex(projectName: string, state: ProjectState): string {
  return ["<!-- thoughts-mapper-index -->", "# "+projectName, "",
    ...state.thoughts.map(t => "- [["+t.title+"]]"), "",
    ...state.links.map(l => {
      const title = (id: string) => state.thoughts.find(t => t.id === id)?.title;
      return "- [["+title(l.from)+"]] "+(l.name || (l.type === "parent" ? "→" : "↔"))+" [["+title(l.to)+"]]";
    })].join("\n");
}

function readMarkdown(file: TextFile, index: number) {
  const header = /^---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(file.text);
  const front = header?.index === 0 ? header[1] : "";
  const text = front ? file.text.slice(header[0].length) : file.text;
  const field = (key:string) => {
    const value = front.match(new RegExp("^"+key+":[ \\t]*(.*)$","m"))?.[1]?.trim();
    if (!value) return undefined;
    try { return JSON.parse(value); } catch { return value.replace(/^['"]|['"]$/g,""); }
  };
  const meta = field("thoughts_mapper");
  const own = typeof meta?.id === "string";
  const heading = text.match(/^#\s+(.+)$/m);
  const title = String(field("title") || heading?.[1] || filenameToTitle(file.name)).trim().slice(0,80);
  const yamlTags = field("tags") ?? front.match(/^tags:[ \t]*\r?\n((?:[ \t]*- .+\r?\n?)+)/m)?.[1].split(/\r?\n/).map(t => t.replace(/^\s*-\s*/,""));
  const tags = normalizeTags(Array.isArray(yamlTags) ? yamlTags : String(yamlTags || "").replace(/[\[\]"']/g,""));
  if (!own) tags.push(...Array.from(text.matchAll(/(^|\s)#([a-z0-9][a-z0-9-]{0,31})/gi),m => m[2]));
  const thought: Thought = {
    id: own ? meta.id : makeId("t"), title,
    kind: own ? meta.kind : field("kind") || text.match(/^kind: ([\w-]+)$/m)?.[1] || defaultKindDefinitions[0].id,
    note: own || field("title") ? text : text.replace(/^# .+(?:\r?\n|$)/,"").trim(),
    tags:normalizeTags(tags), attachments:own ? meta.attachments : [],
    favorite:own && meta.favorite === true, updatedAt:own ? meta.updatedAt : new Date().toISOString(),
    ...(own && meta.standalone === true ? {standalone:true} : {}),
    mapPosition: own ? meta.mapPosition : undefined,
    x:own ? meta.x : (index%4)*250-375, y:own ? meta.y : Math.floor(index/4)*180,
  };
  return { thought, definition:own && meta.definition, links:own && Array.isArray(meta.links) ? meta.links as Link[] : [] };
}

function jsonCanvasNodeToThought(node: JsonCanvasNode, index: number): Thought | null {
  if (!node || (node.type && !["text", "file", "link"].includes(node.type))) return null;
  const text = String(node.text || "");
  const titleMatch = text.match(/^#\s+(.+)$/m);
  const firstLine = text.split(/\r?\n/).find((line) => line.trim());
  const ref = node.url || node.file || "";
  const attachments: ThoughtAttachment[] = ref
    ? [{ id: makeId("source"), kind: node.file ? "file" : "url", title: node.file ? "Canvas file" : "Canvas link", ref, preview: "" }]
    : [];
  return {
    id: node.id || makeId("t"),
    title: (titleMatch?.[1] || firstLine || ref || "Untitled").replace(/^#+\s*/, "").slice(0, 80),
    kind: defaultKindDefinitions[0].id,
    note: titleMatch ? text.replace(titleMatch[0], "").trim() : text.trim(),
    tags: [],
    attachments,
    updatedAt: new Date().toISOString(),
    x: Number.isFinite(node.x) ? Number(node.x) : (index % 4) * 250 - 375,
    y: Number.isFinite(node.y) ? Number(node.y) : Math.floor(index / 4) * 180,
  };
}

function getHierarchyRoots(state: ProjectState): Thought[] {
  const childIds = new Set(state.links.filter((link) => link.type !== "related").map((link) => link.to));
  const roots = state.thoughts.filter((thought) => !childIds.has(thought.id));
  return roots.length ? roots : state.thoughts.slice(0, 1);
}

function thoughtToOpmlOutline(thought: Thought, state: ProjectState, placed: Set<string>, indent: number): string {
  if (placed.has(thought.id)) return "";
  placed.add(thought.id);
  const padding = " ".repeat(indent);
  const attrs = [
    `text="${escapeXml(thought.title)}"`,
    `_id="${escapeXml(thought.id)}"`,
    `_kind="${escapeXml(thought.kind)}"`,
    thought.note ? `_note="${escapeXml(thought.note)}"` : "",
    thought.tags.length ? `_tags="${escapeXml(thought.tags.join(","))}"` : "",
  ].filter(Boolean).join(" ");
  const children = state.links
    .filter((link) => link.type !== "related" && link.from === thought.id)
    .map((link) => state.thoughts.find((item) => item.id === link.to))
    .filter((child): child is Thought => Boolean(child))
    .map((child) => thoughtToOpmlOutline(child, state, placed, indent + 2))
    .filter(Boolean);
  if (!children.length) return `${padding}<outline ${attrs} />`;
  return [`${padding}<outline ${attrs}>`, ...children, `${padding}</outline>`].join("\n");
}

function filenameToTitle(name: string): string {
  return name
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(MARKDOWN_EXTENSION, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase()) || "Untitled";
}

function getMarkdownConnectionEntries(text: string): { role: "parent" | "child" | "related"; title: string }[] {
  return [...String(text || "").matchAll(/^\s*-\s+(parent|child|related):\s+\[\[([^\]]{1,80})\]\]/gim)]
    .map((match) => ({
      role: match[1].toLowerCase() as "parent" | "child" | "related",
      title: match[2].trim(),
    }))
    .filter((entry) => entry.title);
}

function removeMarkdownConnectionLines(text: string): string {
  return String(text || "").replace(/^\s*-\s+(parent|child|related):\s+\[\[[^\]]{1,80}\]\]\s*$/gim, "");
}

function escapeXml(value: unknown): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
