// Фоновый поток: модель распознавания чтения Корана
// (tarteel-ai/whisper-base-ar-quran, Apache-2.0, сконвертирована в ONNX и сжата).
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

export type WorkerIn =
  | { type: "load"; modelBase: string; model: string; wasmPaths: string }
  | { type: "transcribe"; id: number; final: boolean; audio: Float32Array };

export type WorkerOut =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready"; ms: number }
  | { type: "error"; message: string }
  | { type: "result"; id: number; final: boolean; text: string; ms: number };

let asr: AutomaticSpeechRecognitionPipeline | null = null;
// Упрощённый тип: полный тип pipeline() слишком сложен для TypeScript.
const createPipeline = pipeline as unknown as (
  task: "automatic-speech-recognition",
  model: string,
  options: Record<string, unknown>,
) => Promise<AutomaticSpeechRecognitionPipeline>;
const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  try {
    if (msg.type === "load") {
      if (asr) return post({ type: "ready", ms: 0 });
      const t = performance.now();
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = msg.modelBase;
      env.backends.onnx.wasm!.wasmPaths = msg.wasmPaths;
      // Несколько потоков — только при изоляции страницы (заголовки COOP/COEP).
      if (self.crossOriginIsolated) {
        env.backends.onnx.wasm!.numThreads = Math.min(4, navigator.hardwareConcurrency || 1);
      }
      const files = new Map<string, { loaded: number; total: number }>();
      asr = await createPipeline("automatic-speech-recognition", msg.model, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
          if (p.status !== "progress" || !p.file) return;
          files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) {
            loaded += f.loaded;
            total += f.total;
          }
          post({ type: "progress", loaded, total });
        },
      });
      post({ type: "ready", ms: performance.now() - t });
      return;
    }
    if (msg.type === "transcribe") {
      if (!asr) throw new Error("модель не загружена");
      const t = performance.now();
      const out = await asr(msg.audio, { max_new_tokens: 200 });
      const text = Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text;
      post({ type: "result", id: msg.id, final: msg.final, text: text.trim(), ms: performance.now() - t });
    }
  } catch (err) {
    post({ type: "error", message: (err as Error).message });
  }
};
