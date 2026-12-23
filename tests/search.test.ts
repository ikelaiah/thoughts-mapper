import { describe, expect, it } from "vitest";
import { createProject, sanitizeAppData } from "../src/app-data";
import { findNotes, passageRange, type SearchScope } from "../src/library";
import { excerpt, fold, nearWord, parseQuery } from "../src/search";

function library() {
  const data = sanitizeAppData({
    thoughts: [
      {id: "a", title: "Checkout", note: "Slow query at midnight", tags: ["api"]},
      {id: "b", title: "Slow query", kind: "idea", note: "Use an index", tags: ["database"]},
      {id: "c", title: "Review slow query", note: "New query", favorite: true},
      {id: "d", title: "Slow query log", standalone: true},
      {id: "e", title: "Unsorted", note: "a slow network query"},
    ],
    links: [{id: "ab", from: "a", to: "b", type: "parent"}, {id: "bc", from: "c", to: "b", type: "related"}],
    selectedId: "b",
  });
  const other = createProject("Field notes", {thoughts: [
    {id: "a", title: "Café", note: "🚦 Cafe\u0301 was closed\r\non Friday.", tags: ["food"], favorite: true},
  ]});
  data.projects.push(other);
  const live = structuredClone(data.projects[0].state);
  const recent = [{projectId: data.activeProjectId, id: "b"}, {projectId: other.id, id: "a"}];
  const search = (query: string, scope?: SearchScope) =>
    findNotes(data, live, query, "all", recent, "", false, scope);
  const titles = (query: string, scope?: SearchScope) => search(query, scope).map(m => m.thought.title);
  return { live, search, titles };
}

describe("search and quick navigation", () => {
  it("ranks exact, prefix and contained titles ahead of body hits and respects quoted phrases", () => {
    const {titles} = library();
    expect(titles('"SLOW QUERY"')).toEqual(["Slow query", "Slow query log", "Review slow query", "Checkout"]);
    expect(titles("slow query")).toContain("Unsorted");
    expect(titles("query index")).toEqual(["Slow query"]);
  });

  it("combines fields, respects typed filters and leaves unrecognized tokens searchable", () => {
    const {titles} = library();
    expect(titles('project:"field notes" tag:food is:favorite title:cafe')).toEqual(["Café"]);
    expect(titles("type:idea #database index")).toEqual(["Slow query"]);
    expect(titles("tag:data")).toEqual([]);
    expect(titles("is:empty")).toEqual(["Slow query log"]);
    expect(titles("is:inbox", "current")).toEqual(["Unsorted"]);
    expect(titles("is:linked is:favorite")).toEqual(["Review slow query"]);
    expect(parseQuery('https://test is:other "is:empty"').terms).toEqual(["https://test", "is:other", "is:empty"]);
  });

  it("keeps project identity for recent, favorite, inbox and direct connection filters", () => {
    const {titles, live} = library();
    expect(titles("", "all")[0]).toBe("Café");
    expect(titles("", "recent")).toEqual(["Slow query", "Café"]);
    expect(titles("", "favorites")).toEqual(["Café", "Review slow query"]);
    expect(titles("", "inbox")).toEqual(["Café", "Unsorted"]);
    expect(titles("", "connected")).toEqual(["Review slow query", "Checkout"]);
    expect(titles("cafe", "current")).toEqual([]);
    expect(titles("")).not.toContain("Café");
    live.links.pop();
    expect(titles("", "connected")).toEqual(["Checkout"]);
  });

  it("uses one typo only as a fallback for an unquoted title word", () => {
    const {search, titles, live} = library();
    expect(nearWord("garden", "garde")).toBe(true);
    expect(nearWord("garden", "gardn")).toBe(true);
    expect(nearWord("garden", "gorden")).toBe(true);
    expect(nearWord("garden", "graded")).toBe(false);
    expect(search("chekcout")[0]).toMatchObject({approximate:true, thought:{title:"Checkout"}});
    expect(titles('"chekcout"')).toEqual([]);
    expect(titles("chekcout tag:food")).toEqual([]);
    live.thoughts[1].note = "chekcout";
    expect(titles("chekcout")).toEqual(["Slow query"]);
  });

  it("maps folded text to the original passage and invalidates the cache after an edit", () => {
    const {search, live} = library();
    expect(fold("CAFÉ · Cafe\u0301 · 東京")).toBe("cafe · cafe · 東京");
    const match = search("friday")[0];
    const hit = passageRange(match)!;
    expect(match.thought.note.slice(hit.from, hit.to)).toBe("Friday");
    expect(excerpt(match.thought.note,hit)).toContain("Friday");
    expect(search("midnight")).toHaveLength(1);
    live.thoughts[0].note = "An afternoon";
    expect(search("midnight")).toHaveLength(0);
    expect(passageRange(search("afternoon")[0])).toEqual({from:3,to:12});
  });

  it("finds notes beyond the initial page without mutating a project", () => {
    const {live, titles} = library();
    for (let i = 0; i < 125; i++) live.thoughts.push({...live.thoughts[0], id: String(i), title: "Ticket " + i});
    const before = structuredClone(live);
    expect(titles("ticket")).toHaveLength(125);
    expect(titles("ticket 124")[0]).toBe("Ticket 124");
    expect(live).toEqual(before);
  });
});
