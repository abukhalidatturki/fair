// Сверка чтения с текстом мусхафа в реальном времени.
//
// Распознаватель присылает «сегменты» речи: сначала промежуточные гипотезы
// (меняются по ходу), затем окончательный текст. Для каждого сегмента мы
// запоминаем состояние на его начало и при каждом обновлении заново
// прогоняем весь текст сегмента. Так правки распознавателя не ломают позицию.
//
// Правила:
//  • слово совпало с ожидаемым → открываем его;
//  • совпало с одним из следующих слов → пропуск (ошибка);
//  • совпало с одним из предыдущих слов → человек повторяет, это не ошибка;
//  • «Аузу биллях…», басмала, «Садака Ллаху-ль-азым», «амин» → пропускаем;
//  • слово не совпало ни с чем → ошибка (в строгом режиме сразу, иначе после 2 подряд).
// Ошибки фиксируются только по окончательному тексту, чтобы не было ложных сигналов.

import { compare, isMuqattaat, recognizedTokens, spelledLetters, wordForms } from "./arabic";

export interface ExpectedWord {
  /** Слово как в мусхафе. */
  text: string;
  /** Варианты написания для сверки. */
  forms: string[];
  surah: number;
  ayah: number;
  /** Последнее слово аята. */
  last: boolean;
  /** Отдельные буквы (الٓمٓ) — могут читаться названиями букв. */
  letters?: boolean;
}

export const enum Status {
  Hidden = 0,
  Correct = 1,
  /** Пропущено или прочитано неверно (открыто красным, мягкий режим). */
  Missed = 2,
  /** Открыто подсказкой. */
  Hinted = 3,
}

export interface MatcherState {
  cursor: number;
  status: Uint8Array;
  /** 1 — на этом слове была ошибка. */
  flagged: Uint8Array;
  /** Подряд нераспознанных слов на текущей позиции. */
  unmatched: number;
}

export interface MatcherOptions {
  /** Не продвигаться дальше, пока ошибка не исправлена. */
  strict: boolean;
  /** Сколько слов вперёд искать при пропуске. */
  lookahead: number;
  /** Сколько слов назад считать повтором. */
  lookback: number;
}

export interface Update {
  /** Новые ошибки (индексы слов) — для звукового сигнала. */
  newMistakes: number[];
  /** Курсор изменился. */
  moved: boolean;
}

const DEFAULTS: MatcherOptions = { strict: false, lookahead: 3, lookback: 20 };
/** Насколько далеко (в словах) искать место, куда перескочил чтец. */
const LONG_JUMP = 80;

const FORMULAS: string[][][] = [
  "اعوذ بالله من الشيطان الرجيم",
  "بسم الله الرحمن الرحيم",
  "صدق الله العظيم",
  "امين",
].map((s) => recognizedTokens(s));

interface Candidate {
  /** На сколько слов вперёд от курсора (0 — текущее слово). */
  k: number;
  /** Сколько распознанных слов использовано. */
  used: number;
  /** Сколько ожидаемых слов покрыто. */
  span: number;
  exact: boolean;
  hard: number;
  soft: number;
}

export function buildWords(
  surah: number,
  ayahs: { n: number; w: string[] }[],
): ExpectedWord[] {
  const words: ExpectedWord[] = [];
  for (const a of ayahs) {
    a.w.forEach((text, i) => {
      const forms = wordForms(text);
      const letters = isMuqattaat(surah, a.n, i);
      if (letters) for (const f of [...forms]) forms.push(spelledLetters(f));
      words.push({ text, forms, surah, ayah: a.n, last: i === a.w.length - 1, letters });
    });
  }
  return words;
}

export class RecitationMatcher {
  readonly words: ExpectedWord[];
  readonly options: MatcherOptions;
  state: MatcherState;
  private segments = new Map<string, MatcherState>();

  constructor(words: ExpectedWord[], options: Partial<MatcherOptions> = {}) {
    this.words = words;
    this.options = { ...DEFAULTS, ...options };
    this.state = {
      cursor: 0,
      status: new Uint8Array(words.length),
      flagged: new Uint8Array(words.length),
      unmatched: 0,
    };
  }

  get done(): boolean {
    return this.state.cursor >= this.words.length;
  }

  /** Новый кусок распознанной речи. Альтернативы — варианты распознавателя (лучший первым). */
  update(segmentId: string, alternatives: string[], isFinal: boolean): Update {
    let snapshot = this.segments.get(segmentId);
    if (!snapshot) {
      snapshot = clone(this.state);
      this.segments.set(segmentId, snapshot);
    }
    let best: MatcherState | null = null;
    let bestScore = -Infinity;
    for (const alt of alternatives.slice(0, 3)) {
      const s = clone(snapshot);
      this.run(s, recognizedTokens(alt), isFinal);
      const score = progressScore(s, snapshot);
      if (score > bestScore) {
        best = s;
        bestScore = score;
      }
    }
    if (isFinal) this.segments.delete(segmentId);
    return this.commit(best ?? clone(snapshot));
  }

  /** Подсказка: открыть текущее слово. */
  hint(): Update {
    const s = clone(this.state);
    if (s.cursor < this.words.length) {
      s.status[s.cursor] = Status.Hinted;
      s.cursor++;
      s.unmatched = 0;
    }
    this.rebaseSegments(s);
    return this.commit(s);
  }

  /** Вернуться к слову (например, чтобы перечитать аят). */
  seek(index: number): void {
    const s = clone(this.state);
    const to = Math.max(0, Math.min(index, this.words.length));
    for (let i = to; i < this.words.length; i++) {
      s.status[i] = Status.Hidden;
      s.flagged[i] = 0;
    }
    s.cursor = to;
    s.unmatched = 0;
    this.segments.clear();
    this.state = s;
  }

  private rebaseSegments(s: MatcherState) {
    // Подсказка меняет позицию: незаконченные сегменты продолжаем от новой позиции.
    for (const id of this.segments.keys()) this.segments.set(id, clone(s));
  }

  private commit(next: MatcherState): Update {
    const prev = this.state;
    const newMistakes: number[] = [];
    for (let i = 0; i < next.flagged.length; i++) {
      if (next.flagged[i] && !prev.flagged[i]) newMistakes.push(i);
    }
    this.state = next;
    return { newMistakes, moved: next.cursor !== prev.cursor };
  }

  private run(s: MatcherState, tokens: string[][], isFinal: boolean) {
    const { strict } = this.options;
    let i = 0;
    while (i < tokens.length && s.cursor < this.words.length) {
      const lastPartial = !isFinal && i === tokens.length - 1;

      // Формулы перед/после чтения (если это не сам ожидаемый текст).
      const formula = this.formulaAt(s.cursor, tokens, i);
      if (formula === "partial") {
        if (!isFinal) break;
      } else if (formula > 0) {
        i += formula;
        continue;
      }

      const c = this.candidate(s.cursor, tokens, i);

      if (c && c.k === 0) {
        if (lastPartial && !c.exact) break; // слово ещё может договариваться
        for (let j = 0; j < c.span; j++) s.status[s.cursor + j] = Status.Correct;
        s.cursor += c.span;
        s.unmatched = 0;
        i += c.used;
        continue;
      }

      if (c && c.k > 0) {
        // Пропуск. Для коротких слов нужен второй подтверждающий токен.
        const confirmed = this.confirmSkip(s.cursor, c, tokens, i);
        if (confirmed === "wait") {
          if (!isFinal) break;
        } else if (confirmed) {
          s.flagged[s.cursor] = 1;
          if (strict) {
            // Ждём, пока прочитает пропущенное слово.
            i += c.used;
            s.unmatched = 0;
            continue;
          }
          for (let j = 0; j < c.k; j++) {
            s.status[s.cursor + j] = Status.Missed;
            s.flagged[s.cursor + j] = 1;
          }
          for (let j = 0; j < c.span; j++) s.status[s.cursor + c.k + j] = Status.Correct;
          s.cursor += c.k + c.span;
          s.unmatched = 0;
          i += c.used;
          continue;
        }
      }

      // Пропущен длинный кусок (например, целый аят): дальше по тексту совпадают 3 слова подряд.
      // Если те же слова только что были прочитаны — это повтор, а не прыжок (рефрены).
      const jump = this.longJump(s.cursor, tokens, i);
      if (jump === "wait") {
        if (!isFinal) break;
      } else if (jump > 0 && !this.repeatsBehind(s.cursor, tokens, i)) {
        s.flagged[s.cursor] = 1;
        s.unmatched = 0;
        if (strict) {
          i++;
          continue;
        }
        for (let j = 0; j < jump; j++) {
          s.status[s.cursor + j] = Status.Missed;
          s.flagged[s.cursor + j] = 1;
        }
        s.cursor += jump;
        continue; // этот же токен теперь совпадёт с текущим словом
      }

      if (this.isRepeat(s.cursor, tokens[i])) {
        i++;
        continue;
      }
      if (tokens[i].every((f) => f.length <= 1)) {
        i++; // одиночная буква — шум распознавания
        continue;
      }
      if (!isFinal) break; // пока неясно — ждём окончательный текст

      s.unmatched++;
      i++;
      if (s.unmatched >= (strict ? 1 : 2)) {
        s.flagged[s.cursor] = 1;
        if (!strict) {
          s.status[s.cursor] = Status.Missed;
          s.cursor++;
        }
        s.unmatched = 0;
      }
    }
  }

  /** Лучшее совпадение для токена tokens[i] среди слов cursor..cursor+lookahead. */
  private candidate(cursor: number, tokens: string[][], i: number): Candidate | null {
    const words = this.words;
    const t = tokens[i];
    const t2 = tokens[i + 1];
    for (let k = 0; k <= this.options.lookahead && cursor + k < words.length; k++) {
      const e = words[cursor + k];
      const found: Candidate[] = [];
      const push = (used: number, span: number, r: ReturnType<typeof compare>) => {
        if (r.ok) found.push({ k, used, span, exact: r.exact, hard: r.hard, soft: r.soft });
      };
      push(1, 1, compare(e.forms, t));
      // «يا أيها» → «يَٰٓأَيُّهَا», «و الله» → «وَٱللَّهِ»: два распознанных слова = одно в мусхафе.
      if (t2) push(2, 1, compare(e.forms, joinForms(t, t2)));
      // «بعدما» → «بَعۡدَ مَا»: одно распознанное слово = два в мусхафе.
      const e2 = words[cursor + k + 1];
      if (e2 && e2.ayah === e.ayah) push(1, 2, compare(joinForms(e.forms, e2.forms), t));
      // Отдельные буквы, произнесённые названиями: «الف لام ميم».
      if (e.letters) {
        let joined = t;
        for (let n = 2; n <= 4 && tokens[i + n - 1]; n++) {
          joined = joinForms(joined, tokens[i + n - 1]);
          push(n, 1, compare(e.forms, joined));
        }
      }
      if (found.length) {
        found.sort((a, b) => a.hard - b.hard || a.soft - b.soft || a.used - b.used);
        return found[0];
      }
    }
    return null;
  }

  /** Подтверждение пропуска: следующий токен должен совпасть со следующим словом. */
  private confirmSkip(
    cursor: number,
    c: Candidate,
    tokens: string[][],
    i: number,
  ): boolean | "wait" {
    const target = this.words[cursor + c.k];
    const long = target.forms.some((f) => f.length >= 4);
    if (long) return true;
    const nextIdx = cursor + c.k + c.span;
    if (nextIdx >= this.words.length) return true;
    const next = tokens[i + c.used];
    if (!next) return "wait";
    return compare(this.words[nextIdx].forms, next).ok;
  }

  /** На сколько слов вперёд перескочил чтец (0 — не найдено, "wait" — не хватает слов для проверки). */
  private longJump(cursor: number, tokens: string[][], i: number): number | "wait" {
    const NEED = 3;
    const maxK = Math.min(LONG_JUMP, this.words.length - cursor - 1);
    let wait = false;
    for (let k = this.options.lookahead + 1; k <= maxK; k++) {
      if (!compare(this.words[cursor + k].forms, tokens[i]).ok) continue;
      let n = 1;
      while (
        n < NEED &&
        cursor + k + n < this.words.length &&
        tokens[i + n] &&
        compare(this.words[cursor + k + n].forms, tokens[i + n]).ok
      ) {
        n++;
      }
      if (n >= NEED || (cursor + k + n >= this.words.length && n >= 2)) return k;
      if (!tokens[i + n]) wait = true;
    }
    return wait ? "wait" : 0;
  }

  /** Слова tokens[i..] повторяют только что прочитанный кусок. */
  private repeatsBehind(cursor: number, tokens: string[][], i: number): boolean {
    for (let j = 1; j <= this.options.lookback && cursor - j >= 0; j++) {
      let n = 0;
      while (
        n < 3 &&
        cursor - j + n < cursor &&
        tokens[i + n] &&
        compare(this.words[cursor - j + n].forms, tokens[i + n]).ok
      ) {
        n++;
      }
      if (n >= Math.min(3, j)) return true;
    }
    return false;
  }

  private isRepeat(cursor: number, t: string[]): boolean {
    for (let j = 1; j <= this.options.lookback && cursor - j >= 0; j++) {
      if (compare(this.words[cursor - j].forms, t).ok) return true;
    }
    return false;
  }

  /** Число токенов формулы в позиции i; "partial" — начало формулы в конце гипотезы. */
  private formulaAt(cursor: number, tokens: string[][], i: number): number | "partial" {
    for (const f of FORMULAS) {
      let n = 0;
      while (n < f.length && i + n < tokens.length && compare(f[n], tokens[i + n]).exact) n++;
      if (n === 0) continue;
      // Если ожидаемый текст сам начинается с этой формулы (например, 1:1) — это не формула.
      let expectedToo = true;
      for (let j = 0; j < n; j++) {
        const w = this.words[cursor + j];
        if (!w || !compare(w.forms, tokens[i + j]).ok) {
          expectedToo = false;
          break;
        }
      }
      if (expectedToo) continue;
      if (n === f.length) return n;
      if (i + n === tokens.length) return "partial";
    }
    return 0;
  }
}

function joinForms(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (const x of a) for (const y of b) out.push((x + y).replace(/ا{2,}/g, "ا"));
  return out;
}

function clone(s: MatcherState): MatcherState {
  return {
    cursor: s.cursor,
    status: s.status.slice(),
    flagged: s.flagged.slice(),
    unmatched: s.unmatched,
  };
}

function progressScore(s: MatcherState, from: MatcherState): number {
  let correct = 0;
  let mistakes = 0;
  for (let i = from.cursor; i < s.cursor; i++) if (s.status[i] === Status.Correct) correct++;
  for (let i = 0; i < s.flagged.length; i++) if (s.flagged[i] && !from.flagged[i]) mistakes++;
  return correct * 2 - mistakes * 3;
}

/** Итоги по состоянию: для статистики занятия. */
export function summarize(words: ExpectedWord[], s: MatcherState) {
  let correct = 0;
  let mistakes = 0;
  let hints = 0;
  const completedAyahs: { surah: number; ayah: number; clean: boolean }[] = [];
  let ayahClean = true;
  let ayahOpen = true;
  for (let i = 0; i < words.length; i++) {
    const st = s.status[i];
    if (st === Status.Correct && !s.flagged[i]) correct++;
    if (s.flagged[i]) mistakes++;
    if (st === Status.Hinted) hints++;
    if (st === Status.Hidden) ayahOpen = false;
    if (s.flagged[i] || st !== Status.Correct) ayahClean = false;
    if (words[i].last) {
      if (ayahOpen) completedAyahs.push({ surah: words[i].surah, ayah: words[i].ayah, clean: ayahClean });
      ayahClean = true;
      ayahOpen = true;
    }
  }
  const read = correct + mistakes;
  return {
    correct,
    mistakes,
    hints,
    completedAyahs,
    accuracy: read ? Math.round((correct / read) * 100) : 100,
  };
}
