// Сигнал об ошибке: короткий тон и вибрация (вибрация не работает на iPhone в браузере).
let ctx: AudioContext | null = null;

/** Вызвать прямо при нажатии кнопки: iPhone (Safari) разрешает звук только в этот момент. */
export function unlockFeedback() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    // Беззвучный короткий буфер окончательно «разблокирует» звук в Safari.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    src.connect(ctx.destination);
    src.start();
  } catch {
    // Звук недоступен — останется подсветка.
  }
}

export function feedback(sound: boolean, vibrate: boolean) {
  if (vibrate) navigator.vibrate?.(120);
  if (!sound) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(260, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Звук недоступен — достаточно подсветки слова.
  }
}
