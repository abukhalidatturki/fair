// Распознавание речи браузера (Web Speech API).
// Работает в Chrome (Android, компьютер) и Safari (iPhone, Mac). Плюс — ничего
// не нужно скачивать. Минус — модель общая, не обучена на чтении Корана, а в
// Chrome звук обрабатывается на серверах Google.

import type { EngineHandlers, RecognitionEngine } from "./types";

type Ctor = new () => SpeechRecognitionLike;

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechResultEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

function getCtor(): Ctor | undefined {
  const w = globalThis as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Нет доступа к микрофону. Разрешите его в настройках браузера.",
  "service-not-allowed": "Распознавание речи запрещено в этом браузере. Попробуйте Chrome или Safari.",
  "audio-capture": "Микрофон не найден.",
  network: "Нет связи с сервисом распознавания. Проверьте интернет.",
  "language-not-supported": "Браузер не поддерживает распознавание арабского языка.",
};

export class BrowserSpeechEngine implements RecognitionEngine {
  readonly id = "browser" as const;
  readonly label = "Распознавание браузера";
  private rec: SpeechRecognitionLike | null = null;
  private active = false;
  private run = 0;
  // В Chrome на Android непрерывный режим дублирует текст — там перезапускаем после каждой фразы.
  private readonly continuous = !/Android/i.test(globalThis.navigator?.userAgent ?? "");

  isSupported(): boolean {
    return Boolean(getCtor());
  }

  start(h: EngineHandlers): void {
    const RecCtor = getCtor();
    if (!RecCtor) {
      h.onState("error", "Этот браузер не умеет распознавать речь. Откройте сайт в Chrome или Safari.");
      return;
    }
    this.active = true;
    const spawn = () => {
      const rec = new RecCtor();
      const run = ++this.run;
      rec.lang = "ar-SA";
      rec.continuous = this.continuous;
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          const alts: string[] = [];
          for (let j = 0; j < r.length; j++) alts.push(r[j].transcript);
          h.onResult(`${run}:${i}`, alts, r.isFinal);
        }
      };
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        const fatal = e.error in ERRORS && e.error !== "network";
        if (fatal) this.active = false;
        h.onState("error", ERRORS[e.error] ?? `Ошибка распознавания: ${e.error}`);
      };
      rec.onend = () => {
        if (this.active && run === this.run) {
          // Браузер сам останавливает распознавание после паузы — продолжаем слушать.
          setTimeout(() => this.active && run === this.run && spawn(), 120);
        } else if (!this.active) {
          h.onState("idle");
        }
      };
      try {
        rec.start();
        this.rec = rec;
        h.onState("listening");
      } catch (err) {
        this.active = false;
        h.onState("error", `Не удалось запустить микрофон: ${(err as Error).message}`);
      }
    };
    spawn();
  }

  stop(): void {
    this.active = false;
    this.run++;
    this.rec?.stop();
    this.rec = null;
  }
}
