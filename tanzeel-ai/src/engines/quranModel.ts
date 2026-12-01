// Распознавание моделью для чтения Корана прямо на устройстве.
// Модель: tarteel-ai/whisper-base-ar-quran (Tarteel AI, Apache-2.0), ONNX int8, ~79 МБ.
// Звук с микрофона не уходит на сервер.
//
// Как устроено:
//  • микрофон → AudioWorklet → кусочки по 100 мс (16 кГц);
//  • детектор голоса по громкости делит речь на фразы по паузам (0,8 с);
//  • пока фраза звучит, раз в ~1 с модель расшифровывает её целиком (промежуточный текст);
//  • после паузы — окончательная расшифровка фразы.

import type { EngineHandlers, RecognitionEngine } from "./types";
import type { WorkerIn, WorkerOut } from "./quranModel.worker";

const RATE = 16000;
const CHUNK = 1600; // 100 мс
const PAUSE_MS = 800;
const PARTIAL_EVERY_MS = 1000;
const MAX_PHRASE_SEC = 24; // окно модели — 30 с
const PREROLL_CHUNKS = 3;

const base = import.meta.env.BASE_URL;
const debug = (() => {
  try {
    return Boolean(localStorage.getItem("tanzeel.debug"));
  } catch {
    return false;
  }
})();
const MODEL_BASE = new URL(`${base}models/`, location.href).href;
const WASM_PATHS = new URL(`${base}ort/`, location.href).href;

// Модель загружается один раз и остаётся в памяти между занятиями.
let worker: Worker | null = null;
let ready: Promise<void> | null = null;
const listeners = new Set<(m: WorkerOut) => void>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./quranModel.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<WorkerOut>) => listeners.forEach((l) => l(e.data));
  }
  return worker;
}

function loadModel(onProgress: (pct: number) => void): Promise<void> {
  ready ??= new Promise<void>((resolve, reject) => {
    const l = (m: WorkerOut) => {
      if (m.type === "progress" && m.total) onProgress(Math.round((m.loaded / m.total) * 100));
      if (m.type === "ready") {
        listeners.delete(l);
        resolve();
      }
      if (m.type === "error") {
        listeners.delete(l);
        ready = null;
        reject(new Error(m.message));
      }
    };
    listeners.add(l);
    getWorker().postMessage({
      type: "load",
      modelBase: MODEL_BASE,
      model: "whisper-base-ar-quran",
      wasmPaths: WASM_PATHS,
    } satisfies WorkerIn);
  });
  return ready;
}

const WORKLET = `
class TanzeelCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${CHUNK}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("tanzeel-capture", TanzeelCapture);`;

export class QuranModelEngine implements RecognitionEngine {
  readonly id = "model" as const;
  readonly label = "Модель для чтения Корана";

  private h: EngineHandlers | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private active = false;

  // Детектор голоса и текущая фраза.
  private noise = 0.003;
  private calibrated = 0;
  private speaking = false;
  private silenceMs = 0;
  private phrase: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  private sinceTranscribe = 0;
  private seg = 0;

  // Очередь к модели: окончательные расшифровки не теряются, промежуточные — по возможности.
  private busy = false;
  private finals: { id: number; audio: Float32Array }[] = [];
  private finalized = new Set<number>();
  private onWorker = (m: WorkerOut) => this.handleWorker(m);

  isSupported(): boolean {
    return (
      typeof Worker !== "undefined" &&
      typeof WebAssembly !== "undefined" &&
      typeof AudioWorkletNode !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    );
  }

  start(h: EngineHandlers): void {
    this.h = h;
    this.active = true;
    // iPhone (Safari) разрешает звук только прямо в момент нажатия кнопки,
    // поэтому AudioContext создаём сразу, до загрузки модели.
    try {
      this.ctx = new AudioContext({ sampleRate: RATE });
    } catch {
      this.ctx = new AudioContext();
    }
    void this.ctx.resume();
    void this.run();
  }

  private async run() {
    const h = this.h!;
    try {
      h.onState("loading", "Загрузка модели…");
      await loadModel((pct) => this.active && h.onState("loading", `Загрузка модели… ${pct}%`));
      if (!this.active) return;
      listeners.add(this.onWorker);

      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!this.active) return this.release();
      let src: MediaStreamAudioSourceNode;
      try {
        src = this.ctx!.createMediaStreamSource(this.stream);
      } catch {
        // Firefox не соединяет микрофон с AudioContext другой частоты — берём родную и пересчитываем.
        void this.ctx?.close();
        this.ctx = new AudioContext();
        await this.ctx.resume().catch(() => {});
        src = this.ctx.createMediaStreamSource(this.stream);
      }
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await this.ctx!.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      if (!this.ctx) return;
      const node = new AudioWorkletNode(this.ctx, "tanzeel-capture");
      const mute = this.ctx.createGain();
      mute.gain.value = 0;
      src.connect(node).connect(mute).connect(this.ctx.destination);
      const ratio = this.ctx.sampleRate / RATE;
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onChunk(ratio === 1 ? e.data : resample(e.data, ratio));
      h.onState("listening");
    } catch (err) {
      this.active = false;
      this.release();
      const e = err as Error & { name?: string };
      const msg =
        e.name === "NotAllowedError"
          ? "Нет доступа к микрофону. Разрешите его в настройках браузера."
          : /404|not found|Could not locate/i.test(e.message)
            ? "Файлы модели не найдены на сайте. Выберите «Распознавание браузера» в настройках."
            : `Не удалось запустить модель: ${e.message}`;
      h.onState("error", msg);
    }
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    if (this.speaking) this.endPhrase(); // дорасшифровать начатую фразу
    this.release();
    this.h?.onState("idle");
  }

  private release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  private onChunk(chunk: Float32Array) {
    if (!this.active) return;
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
    const rms = Math.sqrt(sum / chunk.length);

    // Первые 0,5 с — оценка фонового шума.
    if (this.calibrated < 5) {
      this.noise = this.calibrated === 0 ? rms : Math.min(this.noise, rms) * 0.5 + this.noise * 0.5;
      this.calibrated++;
    }
    const on = Math.max(this.noise * 3, 0.012);
    const off = Math.max(this.noise * 2, 0.008);

    if (!this.speaking) {
      this.preroll.push(chunk);
      if (this.preroll.length > PREROLL_CHUNKS) this.preroll.shift();
      if (rms > on) {
        this.speaking = true;
        this.seg++;
        this.phrase = [...this.preroll];
        this.preroll = [];
        this.silenceMs = 0;
        this.sinceTranscribe = 0;
      } else {
        this.noise = this.noise * 0.97 + Math.min(rms, this.noise * 2) * 0.03;
      }
      return;
    }

    this.phrase.push(chunk);
    this.sinceTranscribe += 100;
    this.silenceMs = rms < off ? this.silenceMs + 100 : 0;

    const sec = (this.phrase.length * CHUNK) / RATE;
    if (this.silenceMs >= PAUSE_MS || sec >= MAX_PHRASE_SEC) {
      this.endPhrase();
    } else if (this.sinceTranscribe >= PARTIAL_EVERY_MS && !this.busy && this.finals.length === 0 && sec >= 0.8) {
      this.sinceTranscribe = 0;
      this.send({ type: "transcribe", id: this.seg, final: false, audio: concat(this.phrase) });
    }
  }

  private endPhrase() {
    this.speaking = false;
    const audio = concat(this.phrase);
    this.phrase = [];
    // Короткий щелчок или шум — не речь.
    if (audio.length >= RATE * 0.4) this.finals.push({ id: this.seg, audio });
    this.pump();
  }

  private send(m: WorkerIn) {
    this.busy = true;
    getWorker().postMessage(m, m.type === "transcribe" ? [m.audio.buffer] : []);
  }

  private pump() {
    if (this.busy) return;
    const next = this.finals.shift();
    if (next) this.send({ type: "transcribe", id: next.id, final: true, audio: next.audio });
  }

  private handleWorker(m: WorkerOut) {
    if (m.type === "error") {
      this.busy = false;
      this.h?.onState("error", `Ошибка модели: ${m.message}`);
      this.pump();
      return;
    }
    if (m.type !== "result") return;
    this.busy = false;
    if (debug) console.log(`[model] ${m.final ? "final" : "partial"} #${m.id} ${Math.round(m.ms)} ms: ${m.text}`);
    const text = /[؀-ۿ]/.test(m.text) ? m.text : "";
    if (m.final) {
      this.finalized.add(m.id);
      this.h?.onResult(`m${m.id}`, [text], true);
    } else if (!this.finalized.has(m.id) && text) {
      this.h?.onResult(`m${m.id}`, [text], false);
    }
    this.pump();
    if (!this.active && !this.busy && this.finals.length === 0) listeners.delete(this.onWorker);
  }
}

function concat(parts: Float32Array[]): Float32Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Простой пересчёт частоты (если браузер не дал 16 кГц). */
function resample(x: Float32Array, ratio: number): Float32Array {
  const n = Math.floor(x.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio;
    const j = Math.floor(p);
    const f = p - j;
    out[i] = x[j] * (1 - f) + (x[j + 1] ?? x[j]) * f;
  }
  return out;
}
