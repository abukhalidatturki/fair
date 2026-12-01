// Ручной ввод вместо голоса: для проверки логики без микрофона
// (например, вставить текст аята с намеренной ошибкой).

import type { EngineHandlers, RecognitionEngine } from "./types";

export class TypingEngine implements RecognitionEngine {
  readonly id = "typing" as const;
  readonly label = "Ввод текстом (для проверки)";
  private h: EngineHandlers | null = null;
  private seq = 0;

  isSupported(): boolean {
    return true;
  }

  start(h: EngineHandlers): void {
    this.h = h;
    h.onState("listening");
  }

  stop(): void {
    this.h?.onState("idle");
    this.h = null;
  }

  /** Текст из поля ввода: пока печатают — промежуточный, по Enter — окончательный. */
  push(text: string, isFinal: boolean): void {
    if (!this.h) return;
    this.h.onResult(`t${this.seq}`, [text], isFinal);
    if (isFinal) this.seq++;
  }
}
