// Готовит данные Корана для приложения из открытых пакетов.
// Текст: пакет quran-json (Усмани из «Энциклопедии Корана» quranenc.com, CC BY-SA 4.0).
// Страницы, джузы, хизбы мусхафа Мадина: пакет quran-meta (MIT).
// Результат пишется в public/data и в git не хранится — он собирается заново.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAyahMeta, findAyahIdBySurah, getSurahMeta } from "quran-meta/hafs";
import { surahNamesRu } from "quran-meta/i18n";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "data");
const quranPath = join(dirname(require.resolve("quran-json/package.json")), "dist", "quran.json");

const pkg = JSON.parse(readFileSync(join(dirname(quranPath), "..", "package.json"), "utf8"));
const stamp = join(outDir, ".version");
const version = `quran-json@${pkg.version}`;
if (existsSync(stamp) && readFileSync(stamp, "utf8") === version && !process.argv.includes("--force")) {
  console.log(`data: актуально (${version})`);
  process.exit(0);
}

const COMBINING = /^[ً-ٰٟۖ-ۭ]/;

/** Делит аят на слова. Токен, который начинается с огласовки, — это кусок
 *  предыдущего слова (в исходнике бывает технический пробел внутри слова, напр. 2:72). */
export function splitWords(text) {
  const words = [];
  for (const token of text.trim().split(/\s+/)) {
    if (words.length && COMBINING.test(token)) words[words.length - 1] += " " + token;
    else words.push(token);
  }
  return words;
}

const quran = JSON.parse(readFileSync(quranPath, "utf8"));
if (quran.length !== 114) throw new Error("ожидалось 114 сур");

mkdirSync(join(outDir, "surah"), { recursive: true });
const index = [];
let totalAyahs = 0;

for (const s of quran) {
  const meta = getSurahMeta(s.id);
  if (meta.ayahCount !== s.verses.length) {
    throw new Error(`сура ${s.id}: ${s.verses.length} аятов в тексте, ${meta.ayahCount} в разметке`);
  }
  const ayahs = s.verses.map((v) => {
    const m = getAyahMeta(findAyahIdBySurah(s.id, v.id));
    return { n: v.id, w: splitWords(v.text), p: m.page, j: m.juz, h: m.hizbId };
  });
  totalAyahs += ayahs.length;
  writeFileSync(join(outDir, "surah", `${s.id}.json`), JSON.stringify({ id: s.id, ayahs }));
  const [ru, ruMeaning] = surahNamesRu[s.id] ?? [s.transliteration, ""];
  index.push({
    id: s.id,
    ar: s.name,
    ru,
    meaning: ruMeaning,
    tr: s.transliteration,
    type: s.type === "meccan" ? "meccan" : "medinan",
    ayahs: s.verses.length,
    page: ayahs[0].p,
  });
}

if (totalAyahs !== 6236) throw new Error(`ожидалось 6236 аятов, получено ${totalAyahs}`);
writeFileSync(join(outDir, "surahs.json"), JSON.stringify(index));
writeFileSync(stamp, version);
console.log(`data: 114 сур, ${totalAyahs} аятов → public/data (${version})`);
