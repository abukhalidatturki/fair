/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const ISOLATION = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  // Относительные пути: сайт работает из любой папки (GitHub Pages, свой домен, приложение).
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  // Заголовки изоляции нужны браузеру, чтобы модель считалась в несколько потоков
  // (в 2–3 раза быстрее). Хостинг сайта должен отдавать их так же (см. README).
  server: { headers: ISOLATION },
  preview: { headers: ISOLATION },
  test: {
    environment: "node",
  },
});
