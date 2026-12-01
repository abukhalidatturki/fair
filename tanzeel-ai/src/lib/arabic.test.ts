import { describe, expect, it } from "vitest";
import { compare, distance, recognizedTokens, wordForms } from "./arabic";

const ok = (mushaf: string, heard: string) => {
  const t = recognizedTokens(heard);
  const joined = t.length === 1 ? t[0] : [t.map((f) => f[0]).join("")];
  return compare(wordForms(mushaf), joined).ok;
};

describe("wordForms", () => {
  it("убирает огласовки и унифицирует буквы", () => {
    expect(wordForms("ٱلۡحَمۡدُ")).toContain("الحمد");
    expect(wordForms("بِسۡمِ")).toEqual(["بسم"]);
  });

  it("строит варианты для мелкого алифа", () => {
    expect(wordForms("ٱلرَّحۡمَٰنِ")).toContain("الرحمن");
    expect(wordForms("ٱلۡعَٰلَمِينَ")).toContain("العالمين");
  });

  it("заменяет «وٰ» на алиф (салят, закят)", () => {
    expect(wordForms("ٱلصَّلَوٰةَ")).toContain("الصلاه");
    expect(wordForms("ٱلزَّكَوٰةَ")).toContain("الزكاه");
  });

  it("не пишет удлинение (сылу) в конце слова", () => {
    expect(wordForms("لَهُۥ")).toEqual(["له"]);
  });
});

describe("compare: орфография усманского письма прощается", () => {
  it.each([
    ["ٱلۡعَٰلَمِينَ", "العالمين"],
    ["ٱلرَّحۡمَٰنِ", "الرحمن"],
    ["ٱلصَّلَوٰةَ", "الصلاة"],
    ["يَٰٓأَيُّهَا", "يا أيها"],
    ["ءَامَنُواْ", "آمنوا"],
    ["قَالُوٓاْ", "قالوا"],
    ["شَيۡءٖ", "شيء"],
    ["عَلَىٰ", "على"],
    ["هَٰذَا", "هذا"],
    ["إِبۡرَٰهِـۧمَ", "إبراهيم"],
    ["ٱلتَّوۡرَىٰةَ", "التوراة"],
    ["ٱلۡمَلَـٰٓئِكَةِ", "الملائكة"],
  ])("%s ≈ %s", (mushaf, heard) => {
    expect(ok(mushaf, heard)).toBe(true);
  });
});

describe("compare: настоящие ошибки чтения не прощаются", () => {
  it.each([
    ["يَعۡلَمُونَ", "تعلمون"],
    ["لَكُمۡ", "لهم"],
    ["هُوَ", "هي"],
    ["قَالَ", "قيل"],
    ["مِنَ", "ما"],
    ["ٱلۡمُؤۡمِنِينَ", "الكافرين"],
  ])("%s ≠ %s", (mushaf, heard) => {
    expect(ok(mushaf, heard)).toBe(false);
  });
});

describe("distance", () => {
  it("разделяет алиф и прочие буквы", () => {
    expect(distance("العلمين", "العالمين")).toEqual({ hard: 0, soft: 1 });
    expect(distance("يعلمون", "تعلمون")).toEqual({ hard: 1, soft: 0 });
  });
});
