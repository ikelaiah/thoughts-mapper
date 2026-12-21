import { describe, expect, it } from "vitest";

import { projectToMarkdownBundle, jsonCanvasToState, markdownFilesToState, projectToJsonCanvas, projectToMarkdownFiles } from "../src/interoperability";
import { sanitizeState } from "../src/app-data";

describe("interoperability", () => {
  it("exports and imports JSON Canvas nodes and edges", () => {
    const state = sanitizeState({
      thoughts: [
        { id: "a", title: "Alpha", note: "Root note", x: 10, y: 20 },
        { id: "b", title: "Beta", note: "Child note", x: 240, y: 180 },
      ],
      links: [{ id: "l1", from: "a", to: "b", type: "parent", name: "next" }],
    });

    const canvas = projectToJsonCanvas(state);
    const restored = sanitizeState(jsonCanvasToState(canvas, state));

    expect(canvas.nodes).toHaveLength(2);
    expect(canvas.edges?.[0]).toMatchObject({ fromNode: "a", toNode: "b" });
    expect(restored.thoughts.map((thought) => thought.title)).toEqual(["Alpha", "Beta"]);
    expect(restored.links[0]).toMatchObject({ from: "a", to: "b", type: "parent" });
  });

  it("builds a Markdown folder export and restores wiki links as related links", () => {
    const state = sanitizeState({
      thoughts: [
        { id: "a", title: "Alpha", note: "See [[Beta]]", tags: ["research"] },
        { id: "b", title: "Beta", note: "Reference note" },
      ],
    });

    const files = projectToMarkdownFiles("Research map", state);
    const restored = sanitizeState(markdownFilesToState(files, state));

    expect(files.map((file) => file.name)).toContain("index.md");
    expect(files.some((file) => file.name === "alpha.md")).toBe(true);
    expect(restored.thoughts.map((thought) => thought.title).sort()).toEqual(["Alpha", "Beta"]);
    expect(restored.links).toHaveLength(1);
    expect(restored.links[0].type).toBe("related");
  });
});

it("round-trips folders and bundles with tags, kinds, sources and named links", () => {
  const state = sanitizeState({
    kinds: [{id:"trip",name:"Holiday",color:"#123456"}],
    thoughts: [
      {id:"a",title:"Index",note:"# Keep this\n\n[[Zebra]]  \n",kind:"trip",tags:["city"],favorite:true,
        attachments:[{id:"site",title:"Site",kind:"url",ref:"https://example.com"}]},
      {id:"b",title:"Zebra",note:"---\r\nA\r\n",kind:"trip"},
    ],
    links:[{id:"x",from:"a",to:"b",type:"parent",name:"links to"}],
  });
  const files = projectToMarkdownFiles("Trip",state);
  expect(files.map(f=>f.name)).toContain("index-2.md");
  for (const inputs of [files,[{name:"bundle.md",text:projectToMarkdownBundle("Trip",state)}]]) {
    const restored = sanitizeState(markdownFilesToState(inputs));
    expect(restored.thoughts).toEqual(state.thoughts);
    expect(restored.links).toEqual(state.links);
    expect(restored.kinds).toContainEqual(state.kinds[0]);
  }
});

it("reads external index files, tags and relative Markdown links", () => {
  const state = markdownFilesToState([
    { name:"folder/index.md",text:"---\ntitle: Atlas\ntags:\n - hiking\n - walks\n---\nRead [here](New%20York.md#map)" },
    { name:"folder/New York.md",text:"# The city\n\nHello" },
  ]);
  expect(state.thoughts.find(t=>t.title==="Atlas").tags).toEqual(["hiking","walks"]);
  expect(state.links).toHaveLength(1);
});
