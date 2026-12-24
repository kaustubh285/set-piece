import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative asset paths, so the built game works from any address: a domain root, a sub-folder, or a file server.
export default defineConfig({ base: "./", plugins: [react()] });
