import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildWords, RecitationMatcher, Status, summarize, type ExpectedWord } from "./matcher";

// Данные готовит `npm run data` (запускается перед тестами автоматически).
const dataDir = join(__dirname, "..", "..", "public", "data", "surah");
type Ayah = { n: number; w: string[] };
const surah = (n: number): Ayah[] => JSON.parse(readFileSync(join(dataDir, `${n}.json`), "utf8")).ayahs;

/** «Распознанный» текст: первый вариант написания каждого слова (как пишет распознаватель). */
const plain = (words: ExpectedWord[]) => words.map((w) => w.forms[0]);
/** Вариант с алифами (العالمين, الصلاة) — так чаще пишут распознаватели. */
const alefful = (words: ExpectedWord[]) => words.map((w) => w.forms[w.forms.length - 1]);

function read(m: RecitationMatcher, tokens: string[], seg = "s") {
  return m.update(seg, [tokens.join(" ")], true);
}

/** Детерминированный генератор случайных чисел для воспроизводимых тестов. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("сверка: правильное чтение", () => {
  it("аль-Фатиха открывается полностью, без ошибок", () => {
    const words = buildWords(1, surah(1));
    const m = new RecitationMatcher(words);
    read(m, plain(words));
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(0);
  });

  it("весь Коран: ни одной ложной ошибки (обе орфографии, по аяту)", () => {
    let falseMistakes = 0;
    const where: string[] = [];
    for (let s = 1; s <= 114; s++) {
      const ayahs = surah(s);
      for (const variant of [plain, alefful]) {
        const words = buildWords(s, ayahs);
        const m = new RecitationMatcher(words);
        let start = 0;
        ayahs.forEach((a, i) => {
          const part = words.slice(start, start + a.w.length);
          read(m, variant(part), `${s}:${i}`);
          start += a.w.length;
        });
        const r = summarize(words, m.state);
        if (!m.done || r.mistakes) {
          falseMistakes += r.mistakes || 1;
          where.push(`${s} (${variant.name}): курсор ${m.state.cursor}/${words.length}`);
        }
      }
    }
    expect(where).toEqual([]);
    expect(falseMistakes).toBe(0);
  });

  it("басмала и «аузу биллях» перед чтением не считаются ошибкой", () => {
    const words = buildWords(112, surah(112));
    const m = new RecitationMatcher(words);
    read(m, ["أعوذ", "بالله", "من", "الشيطان", "الرجيم", "بسم", "الله", "الرحمن", "الرحيم", ...plain(words)]);
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(0);
  });

  it("повтор предыдущих слов — не ошибка", () => {
    const words = buildWords(1, surah(1));
    const p = plain(words);
    const m = new RecitationMatcher(words);
    read(m, [...p.slice(0, 6), ...p.slice(4, 6), ...p.slice(6)]);
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(0);
  });

  it("отдельные буквы можно читать названиями: «алиф лям мим»", () => {
    const words = buildWords(2, surah(2).slice(0, 2));
    const m = new RecitationMatcher(words);
    read(m, ["ألف", "لام", "ميم", ...plain(words).slice(1)]);
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(0);
  });

  it("промежуточные гипотезы открывают слова сразу, ошибок не создают", () => {
    const words = buildWords(1, surah(1));
    const p = plain(words);
    const m = new RecitationMatcher(words);
    for (let n = 1; n <= 6; n++) m.update("seg", [p.slice(0, n).join(" ")], false);
    expect(m.state.cursor).toBeGreaterThanOrEqual(5);
    expect(summarize(words, m.state).mistakes).toBe(0);
    m.update("seg", [p.join(" ")], true);
    expect(m.done).toBe(true);
  });
});

describe("сверка: ошибки чтения", () => {
  it("пропущенное слово отмечается (мягкий режим — открывается красным)", () => {
    const words = buildWords(1, surah(1));
    const p = plain(words);
    const m = new RecitationMatcher(words);
    const u = read(m, [...p.slice(0, 5), ...p.slice(6)]); // пропущено слово 5
    expect(u.newMistakes).toEqual([5]);
    expect(m.state.status[5]).toBe(Status.Missed);
    expect(m.done).toBe(true);
  });

  it("строгий режим: дальше не идёт, пока не прочитано пропущенное слово", () => {
    const words = buildWords(1, surah(1));
    const p = plain(words);
    const m = new RecitationMatcher(words, { strict: true });
    read(m, [...p.slice(0, 5), p[6], p[7]], "a");
    expect(m.state.cursor).toBe(5);
    expect(m.state.flagged[5]).toBe(1);
    expect(m.state.status[5]).toBe(Status.Hidden);
    read(m, p.slice(5), "b"); // перечитал правильно
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(1);
  });

  it("неверное слово вместо правильного отмечается", () => {
    const words = buildWords(1, surah(1));
    const p = plain(words);
    const m = new RecitationMatcher(words);
    const u = read(m, [...p.slice(0, 3), "الكافرين", ...p.slice(4)]);
    expect(u.newMistakes).toEqual([3]);
    expect(m.done).toBe(true);
  });

  it("пропущен целый аят: аят отмечен, сверка продолжается со следующего", () => {
    const words = buildWords(2, surah(2).slice(1, 4)); // 2:2, 2:3, 2:4
    const p = plain(words);
    const skipped = words.map((w, i) => [w, i] as const).filter(([w]) => w.ayah === 3).map(([, i]) => i);
    const m = new RecitationMatcher(words);
    read(m, p.filter((_, i) => !skipped.includes(i)));
    expect(m.done).toBe(true);
    expect(skipped.every((i) => m.state.status[i] === Status.Missed)).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(skipped.length);
  });

  it("строгий режим: после пропущенного аята ждёт его чтения", () => {
    const words = buildWords(2, surah(2).slice(1, 4));
    const p = plain(words);
    const first3 = words.findIndex((w) => w.ayah === 3);
    const m = new RecitationMatcher(words, { strict: true });
    read(m, p.filter((_, i) => words[i].ayah !== 3), "a");
    expect(m.state.cursor).toBe(first3);
    expect(m.state.flagged[first3]).toBe(1);
  });

  it("повтор рефрена (ар-Рахман) не считается прыжком вперёд", () => {
    const words = buildWords(55, surah(55).slice(12, 16)); // 55:13–16
    const p = plain(words);
    const refrain = words.filter((w) => w.ayah === 13).length;
    const m = new RecitationMatcher(words);
    read(m, [...p.slice(0, refrain), ...p.slice(0, refrain), ...p.slice(refrain)]);
    expect(m.done).toBe(true);
    expect(summarize(words, m.state).mistakes).toBe(0);
  });

  it("подсказка открывает слово и не считается ошибкой", () => {
    const words = buildWords(1, surah(1));
    const m = new RecitationMatcher(words);
    m.hint();
    expect(m.state.status[0]).toBe(Status.Hinted);
    expect(summarize(words, m.state)).toMatchObject({ mistakes: 0, hints: 1 });
  });

  it("искусственные ошибки по всему Корану: пропуски и замены ловятся", () => {
    const rand = rng(42);
    const all = Array.from({ length: 114 }, (_, i) => buildWords(i + 1, surah(i + 1)));
    const pool = all.flat();
    let skips = 0, skipsCaught = 0, subs = 0, subsCaught = 0, falseFlags = 0;
    for (let trial = 0; trial < 600; trial++) {
      const words = all[Math.floor(rand() * 114)];
      if (words.length < 12) continue;
      const start = Math.floor(rand() * (words.length - 10));
      const chunk = words.slice(start, start + 10);
      const at = 2 + Math.floor(rand() * 6);
      const p = plain(chunk);
      const isSkip = trial % 2 === 0;
      let heard: string[];
      if (isSkip) {
        // Пропуск слова. Если соседнее слово такое же (бывает в Коране), пропуск неотличим — не считаем.
        if (p[at] === p[at + 1] || p[at] === p[at - 1]) continue;
        heard = [...p.slice(0, at), ...p.slice(at + 1)];
        skips++;
      } else {
        let other = pool[Math.floor(rand() * pool.length)].forms[0];
        if (chunk.some((w) => w.forms.includes(other))) continue;
        heard = [...p.slice(0, at), other, ...p.slice(at + 1)];
        subs++;
      }
      const m = new RecitationMatcher(chunk);
      read(m, heard);
      const flagged = [...m.state.flagged.keys()].filter((i) => m.state.flagged[i]);
      if (flagged.includes(at)) {
        if (isSkip) skipsCaught++;
        else subsCaught++;
      }
      falseFlags += flagged.filter((i) => i !== at).length;
    }
    const report = { skips, skipsCaught, subs, subsCaught, falseFlags };
    console.log("искусственные ошибки:", report);
    expect(skipsCaught / skips).toBeGreaterThan(0.95);
    expect(subsCaught / subs).toBeGreaterThan(0.95);
    expect(falseFlags / (skips + subs)).toBeLessThan(0.05);
  });
});
