import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [{
    name: "offline-workspace",
    apply: "build",
    enforce: "post",
    transformIndexHtml() {
      return [{tag:"script", injectTo:"body", children:
        'if ("serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:") navigator.serviceWorker.register("./sw.js").catch(console.warn);'}];
    },
    generateBundle(_,bundle) {
      const files = Object.keys(bundle).filter(file => /\.(html|css|js|woff2?|svg)$/.test(file));
      const worker = readFileSync("offline-worker.js","utf8");
      const hash = createHash("sha256").update(worker);
      for (const name of files) {
        const file = bundle[name];
        hash.update(name).update(file.type === "asset" ? file.source : file.code);
      }
      const version = hash.digest("hex").slice(0,16);
      const source = "const version = " + JSON.stringify(version) + ", files = "+ JSON.stringify(files) + ";\n" + worker;
      this.emitFile({type:"asset",fileName:"sw.js",source});
    },
  }],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          editor: ["@codemirror/state", "@codemirror/view", "@codemirror/autocomplete", "@codemirror/commands"],
          markdown: ["@codemirror/lang-markdown"],
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});
