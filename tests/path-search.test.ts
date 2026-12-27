import { expect, it } from "vitest";
import { pathMatches } from "../src/path-search";

it("finds repeated literal phrases without matching overlapping text", () => {
  expect(pathMatches("a.b A.B axb", " a.b ")).toEqual([{ from: 0, to: 3 }, { from: 4, to: 7 }]);
  expect(pathMatches("aaaaa", "aa")).toEqual([{ from: 0, to: 2 }, { from: 2, to: 4 }]);
});

it("keeps UTF-16 offsets for emoji, accented Latin and Japanese", () => {
  const text = "🙂 Café, cafe\u0301 京都";
  const hits = pathMatches(text, "CAFE");
  expect(hits.map(hit => text.slice(hit.from, hit.to))).toEqual(["Café", "cafe\u0301"]);
  expect(pathMatches(text, "京都")[0].from).toBe(text.indexOf("京都"));
});

it("returns no hits for an empty query or absent phrase", () => {
  expect(pathMatches("route", "  ")).toEqual([]);
  expect(pathMatches("route", "root")).toEqual([]);
});
