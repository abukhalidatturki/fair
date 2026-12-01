// Загрузка данных Корана (готовит scripts/build-data.mjs).

export interface SurahInfo {
  id: number;
  ar: string;
  ru: string;
  meaning: string;
  tr: string;
  type: "meccan" | "medinan";
  ayahs: number;
  page: number;
}

export interface AyahData {
  n: number;
  /** Слова в усманском письме. */
  w: string[];
  /** Страница мусхафа Мадина, джуз, хизб. */
  p: number;
  j: number;
  h: number;
}

export const TOTAL_AYAHS = 6236;

const base = import.meta.env.BASE_URL;
let surahsPromise: Promise<SurahInfo[]> | null = null;
const surahCache = new Map<number, Promise<AyahData[]>>();

export function loadSurahs(): Promise<SurahInfo[]> {
  surahsPromise ??= fetch(`${base}data/surahs.json`).then((r) => {
    if (!r.ok) throw new Error("Не удалось загрузить список сур");
    return r.json();
  });
  return surahsPromise;
}

export function loadSurah(id: number): Promise<AyahData[]> {
  let p = surahCache.get(id);
  if (!p) {
    p = fetch(`${base}data/surah/${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error("Не удалось загрузить суру");
        return r.json();
      })
      .then((d: { ayahs: AyahData[] }) => d.ayahs);
    surahCache.set(id, p);
    p.catch(() => surahCache.delete(id));
  }
  return p;
}

/** Сквозной номер аята (1…6236) — для учёта прочитанного и выученного. */
export function globalAyahId(surahs: SurahInfo[], surah: number, ayah: number): number {
  let id = 0;
  for (let i = 0; i < surah - 1; i++) id += surahs[i].ayahs;
  return id + ayah;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const arabicNumber = (n: number) =>
  String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);
