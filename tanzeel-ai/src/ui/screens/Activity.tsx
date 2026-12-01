import { useEffect, useState } from "react";
import { loadSurahs, type SurahInfo } from "../../lib/data";
import { heatmap, totals, useData, type SessionRecord } from "../../store/store";
import { duration, plural, when } from "../format";
import { StreakCard } from "../components/Streak";

const MONTHS = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const ROWS = ["пн", "", "ср", "", "пт", "", "вс"];

export function Activity({ onOpen }: { onOpen(s: number, a: number): void }) {
  const data = useData();
  const [surahs, setSurahs] = useState<SurahInfo[]>([]);
  useEffect(() => void loadSurahs().then(setSurahs).catch(() => {}), []);
  const t = totals(data);
  const weeks = heatmap(data.days, 17);
  const level = (sec: number) => (sec <= 0 ? 0 : sec < 300 ? 1 : sec < 900 ? 2 : sec < 1800 ? 3 : 4);

  return (
    <div className="screen">
      <header className="top">
        <h1 className="title">Активность</h1>
      </header>

      <StreakCard days={data.days} />

      <div className="grid3">
        <div className="card mini">
          <b>{t.sessions}</b>
          <span>{plural(t.sessions, "занятие", "занятия", "занятий")}</span>
        </div>
        <div className="card mini">
          <b>{duration(t.sec)}</b>
          <span>всего</span>
        </div>
        <div className="card mini">
          <b>{t.ayahs}</b>
          <span>{plural(t.ayahs, "аят", "аята", "аятов")}</span>
        </div>
      </div>

      <h2 className="section">Трекер активности</h2>
      <div className="card heat">
        <div className="heat-months">
          {weeks.map((w, i) => {
            const first = w[0].date;
            const show = i === 0 || first.getDate() <= 7;
            return <span key={i}>{show ? MONTHS[first.getMonth()] : ""}</span>;
          })}
        </div>
        <div className="heat-body">
          <div className="heat-rows">
            {ROWS.map((r, i) => (
              <span key={i}>{r}</span>
            ))}
          </div>
          <div className="heat-grid">
            {weeks.map((w, i) => (
              <div key={i} className="heat-col">
                {w.map((d) => (
                  <i
                    key={d.key}
                    className={`l${level(d.sec)} ${d.future ? "future" : ""}`}
                    title={`${d.key}: ${duration(d.sec)}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <h2 className="section">История занятий</h2>
      <SessionList sessions={data.sessions.slice(0, 50)} surahs={surahs} onOpen={onOpen} />
    </div>
  );
}

export function SessionList({
  sessions,
  surahs,
  onOpen,
}: {
  sessions: SessionRecord[];
  surahs: SurahInfo[];
  onOpen(s: number, a: number): void;
}) {
  if (!sessions.length) {
    return (
      <div className="card empty muted">
        Здесь появятся ваши занятия. Откройте суру и нажмите на микрофон.
      </div>
    );
  }
  return (
    <ul className="sessions">
      {sessions.map((s) => {
        const info = surahs[s.surah - 1];
        const range = s.ayahs > 1 ? `${s.fromAyah}–${s.toAyah}` : `${s.fromAyah}`;
        return (
          <li key={s.id}>
            <button className="card session" onClick={() => onOpen(s.surah, s.fromAyah)}>
              <div className="grow">
                <div className="session-title">
                  {info?.ru ?? `Сура ${s.surah}`} {range}
                </div>
                <div className="muted small">
                  {when(s.start)} · {duration(Math.round((s.end - s.start) / 1000))} · {s.ayahs}{" "}
                  {plural(s.ayahs, "аят", "аята", "аятов")}
                </div>
              </div>
              <div className="session-side">
                <span className={`tag ${s.memorize ? "memo" : ""}`}>{s.memorize ? "наизусть" : "чтение"}</span>
                <span className={s.mistakes ? "bad small" : "good small"}>
                  {s.mistakes ? `${s.mistakes} ${plural(s.mistakes, "ошибка", "ошибки", "ошибок")}` : "без ошибок"}
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
