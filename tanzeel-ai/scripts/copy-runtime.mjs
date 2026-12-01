// Копирует движок ONNX Runtime (WebAssembly) из transformers.js в public/ort,
// чтобы модель работала без внешних CDN (и офлайн после первой загрузки).
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Главный файл пакета лежит в dist/ — рядом с файлами движка.
const dist = dirname(require.resolve("@huggingface/transformers"));
const out = join(root, "public", "ort");
mkdirSync(out, { recursive: true });
for (const f of ["ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]) {
  copyFileSync(join(dist, f), join(out, f));
}
const model = join(root, "public", "models", "whisper-base-ar-quran", "onnx");
console.log(
  `ort: скопирован → public/ort; модель: ${existsSync(model) ? "есть" : "нет (python3 tools/export_model.py)"}`,
);
