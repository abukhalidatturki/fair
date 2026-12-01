// Прогресс и настройки. Пока хранится в браузере (localStorage);
// на следующем этапе — аккаунт и синхронизация между устройствами.

import { useSyncExternalStore } from "react";
import type { EngineId } from "../engines/types";

export interface Settings {
  engine: EngineId;
  /** Не продвигаться, пока ошибка не исправлена. */
  strict: boolean;
  /** Режим заучивания: слова скрыты, пока их не прочитаешь. */
  hideWords: boolean;
  sound: boolean;
  vibrate: boolean;
  fontSize: number;
  /** Показывать текст, который услышал распознаватель. */
  showTranscript: boolean;
}

export interface SessionRecord {
  id: string;
  start: number;
  end: number;
  surah: number;
  fromAyah: number;
  toAyah: number;
  ayahs: number;
  mistakes: number;
  hints: number;
  accuracy: number;
  memorize: boolean;
}

interface DayStat {
  /** Секунд занятий. */
  sec: number;
  ayahs: number;
}

interface Data {
  v: 1;
  settings: Settings;
  sessions: SessionRecord[];
  days: Record<string, DayStat>;
  /** Сквозные номера прочитанных аятов. */
  read: number[];
  /** Аяты, прочитанные наизусть без ошибок и подсказок. */
  memorized: number[];
  last?: { surah: number; ayah: number };
}

const KEY = "tanzeel.v1";

export const DEFAULT_SETTINGS: Settings = {
  engine: "browser",
  strict: false,
  hideWords: true,
  sound: true,
  vibrate: true,
  fontSize: 30,
  showTranscript: false,
};

function empty(): Data {
  return { v: 1, settings: { ...DEFAULT_SETTINGS }, sessions: [], days: {}, read: [], memorized: [] };
}

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const d = JSON.parse(raw) as Data;
    return { ...empty(), ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } };
  } catch {
    return empty();
  }
}

let data: Data = load();
const listeners = new Set<() => void>();

function commit(next: Data) {
  data = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Хранилище недоступно (приватный режим) — работаем без сохранения.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useData(): Data {
  return useSyncExternalStore(subscribe, () => data);
}

export function getData(): Data {
  return data;
}

export function updateSettings(patch: Partial<Settings>) {
  commit({ ...data, settings: { ...data.settings, ...patch } });
}

export function setLastPosition(surah: number, ayah: number) {
  commit({ ...data, last: { surah, ayah } });
}

export function resetProgress() {
  commit({ ...empty(), settings: data.settings });
}

export function dayKey(t: number | Date = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Сохраняет итог занятия. completed — сквозные номера дочитанных аятов, clean — без ошибок. */
export function recordSession(
  rec: Omit<SessionRecord, "id">,
  completed: { id: number; clean: boolean }[],
) {
  const sec = Math.max(0, Math.round((rec.end - rec.start) / 1000));
  if (sec < 3 && completed.length === 0 && rec.mistakes === 0) return;
  const key = dayKey(rec.start);
  const day = data.days[key] ?? { sec: 0, ayahs: 0 };
  const read = new Set(data.read);
  const memorized = new Set(data.memorized);
  for (const a of completed) {
    read.add(a.id);
    if (rec.memorize && a.clean) memorized.add(a.id);
  }
  commit({
    ...data,
    sessions: [{ ...rec, id: `${rec.start}` }, ...data.sessions].slice(0, 500),
    days: { ...data.days, [key]: { sec: day.sec + sec, ayahs: day.ayahs + rec.ayahs } },
    read: [...read],
    memorized: [...memorized],
  });
}

// ---------- Статистика ----------

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Текущая серия дней подряд (если сегодня ещё не занимались — считаем от вчера). */
export function currentStreak(days: Record<string, DayStat>, now = new Date()): number {
  let d = days[dayKey(now)] ? now : addDays(now, -1);
  let n = 0;
  while (days[dayKey(d)]) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function bestStreak(days: Record<string, DayStat>): number {
  const keys = Object.keys(days).sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const k of keys) {
    const [y, m, dd] = k.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    run = prev && dayKey(addDays(prev, 1)) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Неделя с понедельника: для каждой даты — были ли занятия. */
export function weekDays(days: Record<string, DayStat>, now = new Date()) {
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(monday, i);
    const key = dayKey(d);
    return { key, active: Boolean(days[key]), today: key === dayKey(now), future: d > now };
  });
}

/** Сетка активности: недели (столбцы) × дни (строки, с понедельника). */
export function heatmap(days: Record<string, DayStat>, weeks: number, now = new Date()) {
  const monday = addDays(now, -((now.getDay() + 6) % 7) - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, w * 7 + i);
      const key = dayKey(d);
      return { key, date: d, sec: days[key]?.sec ?? 0, future: d > now };
    }),
  );
}

export function totals(d: Data) {
  const sec = Object.values(d.days).reduce((s, x) => s + x.sec, 0);
  const ayahs = Object.values(d.days).reduce((s, x) => s + x.ayahs, 0);
  return { sec, ayahs, sessions: d.sessions.length };
}
