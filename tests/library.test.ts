import { expect, it, vi } from "vitest";
import { sanitizeAppData, createProject } from "../src/app-data";
import { findNotes, wikiTitles, indexed } from "../src/library";
import { Recovery } from "../src/recovery";

it("skips code examples, duplicates and escaped wiki titles", () => {
  expect(wikiTitles("[[ A ]] [[A]] "+'`[[B]]`'+"\n~~~md\n[[Example]]\n~~~\n\\[[C]] [[D]]")).toEqual(["A","D"]);
});

it("searches the live note across projects, ranks titles and updates cached text", () => {
  const data = sanitizeAppData({thoughts:[{title:"A",id:"a",note:"tea [[Travel]]",favorite:true,tags:["food"]}]});
  data.projects.push(createProject("Trips",{thoughts:[{title:"Tea",id:"a",note:"Paris"}]}));
  const live = structuredClone(data.projects[0].state);
  const search = (q:string) => findNotes(data,live,q,"all",[],"",false).map(m => m.thought.title);
  expect(search("tea")).toEqual(["Tea","A"]);
  expect(search("trips paris")).toEqual(["Tea"]);
  expect(search("#food travel")).toEqual(["A"]);
  live.thoughts[0].note = "[[Book]]";
  expect(search("tea")).toEqual(["Tea"]);
  expect(indexed(live.thoughts[0]).mentions).toEqual(["Book"]);
  expect(findNotes(data,live,"","favorites",[],"",false).map(m=>m.thought.title)).toEqual(["A"]);
  expect(findNotes(data,live,"","recent",[{projectId:data.projects[1].id,id:"a"}],"",false)[0].thought.title).toEqual("Tea");
});

it("keeps the pre-edit state, ignores navigation and rotates automatic backups", async () => {
  const store = new Map();
  vi.stubGlobal("localStorage",{setItem:store.set.bind(store), getItem:store.get.bind(store)});
  try {
    const data = sanitizeAppData({thoughts:[{id:"a",title:"Before"}]});
    const recovery = new Recovery();
    await recovery.start(data,null);
    const state = data.projects[0].state;
    state.view.x++;
    recovery.changed(data);
    expect(recovery.copies.length).toBe(0);
    state.thoughts[0].title = "After";
    recovery.changed(data);
    expect(recovery.copies[0].data.projects[0].state.thoughts[0].title).toBe("Before");
    for (let i=0;i<7;i++) {
      state.thoughts[0].title = String(i);
      recovery.save(data);
    }
    const reopened = new Recovery();
    await reopened.start(data,null);
    expect(reopened.copies.map(c=>c.data.projects[0].state.thoughts[0].title)).toEqual(["6","5","4","3","2"]);
  } finally { vi.unstubAllGlobals(); }
});
