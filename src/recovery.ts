import type {AppData} from "./types";
import {loadIndexedState,persistIndexedState} from "./storage";
import {clone} from "./utils";

type Copy = { time: number; data: AppData };
const key = "thoughts-mapper-recovery";

export class Recovery {
  copies: Copy[] = [];
  warning = "";
  private previous: AppData;
  private last = 0;
  private db: IDBDatabase | null;

  async start(data: AppData, db: IDBDatabase | null) {
    this.db = db;
    this.previous = clone(data);
    try {
      const saved = db ? await loadIndexedState(db,key) : JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) this.copies = saved.filter(c => c?.data?.projects?.length && Number.isFinite(c.time)).slice(0,5);
    } catch {
      this.warning = "Could not read backups. Download a copy now.";
    }
  }

  // Preserve the workspace just before the first edit of each five-minute interval.
  changed(data: AppData) {
    if (Date.now() - this.last < 300000) {
      this.previous = clone(data);
      return;
    }
    const content = (d: AppData) => JSON.stringify(d.projects.map(({name,state,snapshots}) =>
      [name,state.thoughts,state.links,state.kinds,state.settings,state.savedViews,snapshots]));
    if (content(this.previous) === content(data)) return;
    const previous = this.previous;
    this.previous = clone(data);
    this.save(previous);
  }

  save(data: AppData) {
    this.last = Date.now();
    this.copies.unshift({time:this.last,data:clone(data)});
    this.copies.length = Math.min(5,this.copies.length);
    const fail = () => { this.warning = "Backup storage unavailable. Download a copy before closing."; };
    if (this.db) void persistIndexedState(this.db,this.copies,key).catch(fail);
    else {
      try {
        // Leave space for the next primary save with small localStorage quotas.
        const encoded = JSON.stringify(this.copies);
        if (encoded.length > 750000) { fail(); return; }
        localStorage.setItem(key,encoded);
      } catch { fail(); }
    }
  }
}
