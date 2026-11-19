import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const portaApi = process.env.PORTA_API ?? "3000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Em desenvolvimento, /api vai para a API NestJS.
    proxy: { "/api": `http://localhost:${portaApi}` },
  },
  build: { outDir: "dist/web" },
});
