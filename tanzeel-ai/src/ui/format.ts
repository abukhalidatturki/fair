export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export function duration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function percent(part: number, total: number): string {
  const v = total ? (part / total) * 100 : 0;
  return `${v < 10 && v > 0 ? v.toFixed(2).replace(".", ",") : Math.round(v)}%`;
}

const dateFmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });

export function when(t: number): string {
  const d = new Date(t);
  const today = new Date();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const day =
    d.toDateString() === today.toDateString()
      ? "Сегодня"
      : d.toDateString() === y.toDateString()
        ? "Вчера"
        : dateFmt.format(d);
  return `${day}, ${timeFmt.format(d)}`;
}
