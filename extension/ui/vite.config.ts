import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root, base: "./", plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist", emptyOutDir: true,
    rollupOptions: {
      input: { workspace: root + "src/workspace.tsx", panel: root + "src/panel.tsx" },
      output: { entryFileNames: "[name].js", chunkFileNames: "shared-[hash].js", assetFileNames: "[name][extname]" },
    },
  },
});
