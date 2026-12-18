import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// API adresi: VITE_API_URL (varsayılan http://localhost:3000/api/v1). API'nin CORS_ORIGIN'i bu sunucunun adresiyle aynı olmalı.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
