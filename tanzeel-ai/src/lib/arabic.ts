// Нормализация арабского текста для сверки распознанной речи с текстом мусхафа.
//
// Текст мусхафа написан усманским письмом (расм), а распознаватель речи пишет
// обычной орфографией. Например: ٱلصَّلَوٰةَ ↔ الصلاة, ٱلۡعَٰلَمِينَ ↔ العالمين,
// يَٰٓأَيُّهَا ↔ يا أيها. Поэтому для каждого слова строится несколько вариантов
// написания, а сравнение прощает только «орфографические» отличия (лишний или
// пропущенный алиф). Любая другая разница букв считается ошибкой чтения:
// يعلمون ≠ تعلمون, لكم ≠ لهم, هو ≠ هي.

// Огласовки, знаки остановок, маркеры хизба и прочие знаки, которых нет в обычной орфографии.
// Мелкие буквы ٰ (U+0670), ۥ (U+06E5), ۦ (U+06E6), ۧ (U+06E7) здесь НЕ удаляются:
// из них строятся варианты написания.
const STRIP =
  /[ؐ-ًؚ-ٟـۖ-ۜ۝۞۟-ۤۨ-ۭ࣓-ࣿ]/g;

const LETTER_MAP: Record<string, string> = {
  "ٱ": "ا", // ٱ алиф-васля
  "أ": "ا", // أ
  "إ": "ا", // إ
  "آ": "ا", // آ
  "ٲ": "ا",
  "ٳ": "ا",
  "ى": "ي", // ى
  "ی": "ي", // ی
  "ة": "ه", // ة
  "ؤ": "و", // ؤ
  "ئ": "ي", // ئ
  "ء": "", // ء
  "ک": "ك", // ک
};

function finish(s: string): string {
  let out = "";
  for (const ch of s) {
    const mapped = LETTER_MAP[ch] ?? ch;
    for (const m of mapped) {
      if (m >= "ا" && m <= "ي" && !(m > "غ" && m < "ف")) out += m;
    }
  }
  return out.replace(/ا{2,}/g, "ا");
}

/** Мелкая вав/йа в конце слова — это удлинение (сыла), в обычной орфографии не пишется. */
function mapSmallLetters(s: string): string {
  return s
    .replace(/[ۥۦ]+(?=[^ء-يٱ]*$)/u, "")
    .replace(/ٰ/g, "ا")
    .replace(/ۧ/g, "ي")
    .replace(/ۥ/g, "و")
    .replace(/ۦ/g, "ي");
}

/** Варианты написания слова для сверки (без огласовок, буквы унифицированы). */
export function wordForms(word: string): string[] {
  const base = word.replace(STRIP, "");
  const a = base.replace(/[ٰۥۦۧ]/g, ""); // الرحمن، العلمين
  const b = mapSmallLetters(base); // العالمين، ابراهيم
  const c = mapSmallLetters(base.replace(/[وىي]ٰ/g, "ا")); // الصلاة، التوراة
  const out: string[] = [];
  for (const f of [a, b, c].map(finish)) if (f && !out.includes(f)) out.push(f);
  return out;
}

/** Нормализует распознанный текст и делит его на слова. */
export function recognizedTokens(text: string): string[][] {
  return text
    .split(/[\s،؛؟.,!?;:«»"()\-]+/)
    .map((t) => wordForms(t))
    .filter((forms) => forms.length > 0);
}

export interface Distance {
  /** Отличия букв (ошибка чтения или распознавания). */
  hard: number;
  /** Вставки/удаления алифа (особенности усманского письма). */
  soft: number;
}

const SOFT = 0.01;

/** Расстояние Левенштейна, где вставка/удаление «ا» почти бесплатны. */
export function distance(a: string, b: string): Distance {
  const n = a.length;
  const m = b.length;
  let prev = new Array<number>(m + 1);
  let cur = new Array<number>(m + 1);
  prev[0] = 0;
  for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + (b[j - 1] === "ا" ? SOFT : 1);
  for (let i = 1; i <= n; i++) {
    const ai = a[i - 1];
    const delCost = ai === "ا" ? SOFT : 1;
    cur[0] = prev[0] + delCost;
    for (let j = 1; j <= m; j++) {
      const bj = b[j - 1];
      const sub = prev[j - 1] + (ai === bj ? 0 : 1);
      const del = prev[j] + delCost;
      const ins = cur[j - 1] + (bj === "ا" ? SOFT : 1);
      cur[j] = Math.min(sub, del, ins);
    }
    [prev, cur] = [cur, prev];
  }
  const d = prev[m];
  const hard = Math.floor(d + 1e-6);
  return { hard, soft: Math.round((d - hard) / SOFT) };
}

export interface Comparison extends Distance {
  /** Длина ожидаемого слова (в буквах нормализованной формы). */
  len: number;
  ok: boolean;
  exact: boolean;
}

/** Сравнивает ожидаемое слово (его варианты) с распознанным (его варианты). */
export function compare(expected: string[], heard: string[]): Comparison {
  let best: Comparison | null = null;
  for (const e of expected) {
    for (const h of heard) {
      const d = distance(e, h);
      const len = e.length;
      const softAllowed = len <= 2 ? 0 : len <= 7 ? 1 : 2;
      const hardAllowed = len >= 9 ? 1 : 0;
      const ok = d.hard <= hardAllowed && d.soft <= softAllowed;
      const cand: Comparison = { ...d, len, ok, exact: d.hard === 0 && d.soft === 0 };
      if (
        !best ||
        cand.hard < best.hard ||
        (cand.hard === best.hard && cand.soft < best.soft) ||
        (cand.hard === best.hard && cand.soft === best.soft && cand.ok && !best.ok)
      ) {
        best = cand;
      }
      if (best.exact) return best;
    }
  }
  return best ?? { hard: 99, soft: 0, len: 0, ok: false, exact: false };
}

// Названия букв для «отдельных букв» (الٓمٓ читается «алиф лям мим»).
const LETTER_NAMES: Record<string, string> = {
  ا: "الف",
  ل: "لام",
  م: "ميم",
  ر: "را",
  ص: "صاد",
  ك: "كاف",
  ه: "ها",
  ي: "يا",
  ع: "عين",
  ط: "طا",
  س: "سين",
  ح: "حا",
  ق: "قاف",
  ن: "نون",
};

/** Суры, где первое слово первого аята — отдельные буквы; плюс 42:2 (عٓسٓقٓ). */
const MUQATTAAT_SURAHS = new Set([
  2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44,
  45, 46, 50, 68,
]);

export function isMuqattaat(surah: number, ayah: number, wordIndex: number): boolean {
  if (wordIndex !== 0) return false;
  return (ayah === 1 && MUQATTAAT_SURAHS.has(surah)) || (surah === 42 && ayah === 2);
}

/** «الم» → «الفلامميم»: так распознаватель запишет, если чтец произнёс названия букв. */
export function spelledLetters(form: string): string {
  return finish([...form].map((ch) => LETTER_NAMES[ch] ?? ch).join(""));
}
