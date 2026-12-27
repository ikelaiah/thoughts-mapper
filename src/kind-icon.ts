const kindPaths = new Map([
    ["project","M3 6h7l2 3h9v11H3zM3 9h9"],
    ["idea","M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4"],
    ["question","M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3v.1"],
    ["resource","M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"],
    ["person","M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20a8 6 0 0 1 16 0"]
  ]);

export function kindPath(kind: string) {
  return kindPaths.get(kind) || "M5 3h10l4 4v14H5zM9 11h6m-6 4h4M14 3v5h5";
}
