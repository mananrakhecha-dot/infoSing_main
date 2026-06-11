import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
      },
      "/socket.io": {
        target: "http://localhost:3000",
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    // Split chunks so the landing page doesn't load all app code
    rollupOptions: {
      output: {
        manualChunks: {
          // React core — tiny, always needed
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          // PDF rendering — only needed on signing/envelope pages
          "pdf-vendor": ["react-pdf", "pdfjs-dist"],
          // Animation — only landing page uses framer-motion heavily
          "animation-vendor": ["framer-motion"],
          // UI utilities
          "ui-vendor": ["lucide-react", "react-hot-toast"],
        },
      },
    },
    // Warn on chunks > 500KB (default is 500)
    chunkSizeWarningLimit: 500,
    // Minify with esbuild (default, fast)
    minify: "esbuild",
    // Enable source maps for debugging (set false in production if not needed)
    sourcemap: false,
  },
  optimizeDeps: {
    include: ["react-pdf"],
  },
});
