// Общий интерфейс распознавания речи. Сейчас есть распознавание браузера
// (Web Speech API) и ручной ввод для проверки. Следующий шаг — своя модель
// для чтения Корана (whisper-base-ar-quran), работающая прямо на устройстве.

export type EngineState = "idle" | "listening" | "error";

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

export type EngineId = "browser" | "typing";
