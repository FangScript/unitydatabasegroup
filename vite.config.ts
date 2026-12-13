import { readFile } from "node:fs/promises";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function devUploadedMediaPlugin(): Plugin {
  return {
    name: "unity-dev-uploaded-media",
    configureServer(server) {
      server.middlewares.use("/api/media", async (req, res, next) => {
        if (req.method !== "GET" || !req.url) return next();
        const raw = decodeURIComponent(req.url.split("?")[0] ?? "").replace(/^\/+/, "");
        const safeName = path.basename(raw);
        if (!safeName || safeName !== raw) {
          res.statusCode = 404;
          res.end("Not found");
          return;
        }
        try {
          const data = await readFile(path.resolve(process.cwd(), ".data", "uploads", safeName));
          const ext = path.extname(safeName).toLowerCase();
          res.setHeader("Content-Type", MIME_BY_EXT[ext] ?? "application/octet-stream");
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.end(data);
        } catch {
          res.statusCode = 404;
          res.end("Not found");
        }
      });
    },
  };
}

export default defineConfig({
  server: {
    port: 8080,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    devUploadedMediaPlugin(),
    tanstackStart({
      server: { entry: "server" },
    }),
    nitro(),
    viteReact(),
    tailwindcss(),
  ],
});
