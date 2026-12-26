import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // snarkjs was written for Node and expects this name to exist.
  define: { global: "globalThis" },
  build: { target: "es2022" },
});
