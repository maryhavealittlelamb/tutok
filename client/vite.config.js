import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Gives every build its own service worker cache name, so old files are cleaned up after a deploy.
function stampServiceWorker() {
  let outDir;
  return {
    name: "stamp-service-worker",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const file = path.join(outDir, "sw.js");
      if (fs.existsSync(file)) {
        fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("__BUILD__", Date.now().toString(36)));
      }
    },
  };
}

// In development the browser talks to Vite (port 5173) and Vite forwards /api to the Express server,
// so the login cookie works without any CORS setup.
export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
