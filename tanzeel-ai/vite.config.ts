/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // Относительные пути: сайт работает из любой папки (GitHub Pages, свой домен, приложение).
  base: "./",
  plugins: [react()],
  test: {
    environment: "node",
  },
});
