import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Port 3000 matches FRONTEND_ORIGIN in the backend .env (CORS).
export default defineConfig({
  plugins: [react()],
  server: { port: 3000, strictPort: true },
});
