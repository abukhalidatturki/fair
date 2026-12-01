// Общий интерфейс распознавания речи: модель для чтения Корана на устройстве,
// распознавание браузера (Web Speech API) и ручной ввод для проверки.

export type EngineState = "idle" | "loading" | "listening" | "error";

export interface EngineHandlers {
  /** Кусок речи: id сегмента, варианты текста (лучший первым), окончательный ли он. */
  onResult(segmentId: string, alternatives: string[], isFinal: boolean): void;
  onState(state: EngineState, message?: string): void;
}

export interface RecognitionEngine {
  readonly id: EngineId;
  readonly label: string;
  isSupported(): boolean;
  start(handlers: EngineHandlers): void;
  stop(): void;
}

export type EngineId = "model" | "browser" | "typing";
