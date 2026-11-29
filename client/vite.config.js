import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The built dashboard lives at /app/ (the public home page is at /).
// While developing (npm run dev on :5173) it stays at the root as before.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === "build" ? "/app/" : "/",
  // /api and /storage go to the local backend, so the dashboard and the API share one
  // site: the login cookie is then kept (calling 127.0.0.1:4000 directly lost it).
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:4000" },
      "/storage": { target: "http://127.0.0.1:4000" }
    }
  }
}));
