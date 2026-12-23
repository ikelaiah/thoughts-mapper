import { describe, expect, it } from "vitest";
import { createProject, sanitizeAppData, sanitizeState } from "../src/app-data";
import { createGraphQueries } from "../src/graph-queries";
import { markdownFilesToState, projectToMarkdownFiles } from "../src/interoperability";
import { findNotes } from "../src/library";
import { exploreMap, mapDepth, setBranch, type Exploration } from "../src/map-exploration";

const state = sanitizeState({
  thoughts: [..."abcdefgz"].map(id => ({id, title: id})),
  links: ["ba", "ac", "bd", "ce", "df", "ef", "fg", "bd", "ed"].map(([from,to], i) => ({
    id: String(i), from, to, type: i % 2 ? "related" : "parent",
  })),
  selectedId: "a",
});
const view: Exploration = { root: "a", expanded: [], collapsed: [] };
const ids = (scope: ReturnType<typeof exploreMap>) => [...scope.visible].sort().join("");

describe("map exploration", () => {
  it("follows both directions, handles cycles and excludes separate groups", () => {
    expect(ids(exploreMap("a", state.links, 1))).toBe("abc");
    expect(ids(exploreMap("a", state.links, 2))).toBe("abcde");
    expect(ids(exploreMap("a", state.links, 3))).toBe("abcdef");
    expect(ids(exploreMap("a", state.links, "all"))).toBe("abcdefg");
    expect(exploreMap("a", state.links, 1).branches.get("b")).toEqual({open:false, count:1});
  });

  it("opens a branch beyond the global depth and preserves nested choices", () => {
    const first = setBranch(view, "b", true);
    const second = setBranch(first, "d", true);
    expect(ids(exploreMap("a", state.links, 1, first))).toBe("abcd");
    expect(ids(exploreMap("a", state.links, 1, second))).toBe("abcdf");
    const closed = setBranch(second, "b", false);
    expect(ids(exploreMap("a", state.links, 1, closed))).toBe("abc");
    expect(ids(exploreMap("a", state.links, 1, setBranch(closed, "b", true)))).toBe("abcdf");
    expect(view.expanded).toEqual([]);
  });

  it("keeps shared descendants until all incoming branches close", () => {
    const one = setBranch(view, "b", false);
    expect(ids(exploreMap("a", state.links, "all", one))).toBe("abcefg");
    const both = setBranch(one, "c", false);
    expect(ids(exploreMap("a", state.links, "all", both))).toBe("abc");
    expect(ids(exploreMap("a", state.links, "all", setBranch(view, "a", false)))).toBe("a");
  });

  it("preserves old settings, defaults new projects to two levels and filters stale IDs", () => {
    expect(mapDepth(state.settings)).toBe("all");
    expect(state.settings).not.toHaveProperty("depth");
    expect(mapDepth(sanitizeState({...state, settings: {directOnly:true}}).settings)).toBe(1);
    expect(mapDepth(createProject("New project").state.settings)).toBe(2);
    const settings = {depth:3, exploration:{root:"a", expanded:["b","b",7], collapsed:["x","e"]}};
    const saved = sanitizeState({...state, settings});
    expect(saved.settings.exploration).toEqual({root:"a", expanded:["b"], collapsed:["e"]});
    expect(sanitizeState(saved).settings.depth).toBe(3);
    expect(sanitizeState({...state,settings:{depth:80,exploration:{root:"missing"}}}).settings).toEqual(state.settings);
  });

  it("keeps independent canvas thoughts distinct from inbox captures through JSON and Markdown", () => {
    const thoughts = [{id:"x", title:"Map", standalone:true, mapPosition:{x:45,y:72}}, {id:"y",title:"Inbox"}];
    const data = sanitizeAppData({thoughts, links:[]});
    const project = data.projects[0].state;
    const queries = createGraphQueries(() => project);
    expect(queries.getGraphThoughts().map(t => t.id)).toEqual(["x"]);
    expect(queries.isInboxThought("x")).toBe(false);
    expect(queries.getInboxThoughts().map(t => t.id)).toEqual(["y"]);
    expect(findNotes(data,project,"","all",[],"",true).map(row => row.thought.id)).toEqual(["y"]);
    const files = projectToMarkdownFiles("Test", project);
    expect(sanitizeState(markdownFilesToState(files)).thoughts.find(t => t.id === "x")).toMatchObject(thoughts[0]);
  });
});
