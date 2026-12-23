import { defineConfig } from "vite";

export default defineConfig({
  server: {
    strictPort: true,
    cors: false,
    headers: { "Content-Security-Policy": "frame-ancestors 'none'" },
    proxy: { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } },
  },
  build: {
    rollupOptions: {
      output: { manualChunks: { charts: ["recharts"] } },
    },
  },
});
