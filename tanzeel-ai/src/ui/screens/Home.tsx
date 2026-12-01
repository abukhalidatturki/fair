import { useEffect, useState } from "react";
import { loadSurahs, TOTAL_AYAHS, type SurahInfo } from "../../lib/data";
import { totals, useData } from "../../store/store";
import { duration, percent } from "../format";
import { Logo } from "../components/Logo";
import { BookIcon, ClockIcon, EyeOffIcon, ForwardIcon, MicIcon } from "../components/Icons";
import { StreakCard } from "../components/Streak";
import { SessionList } from "./Activity";

export function Home({ onOpen, onActivity }: { onOpen(s: number, a: number): void; onActivity(): void }) {
  const data = useData();
  const [surahs, setSurahs] = useState<SurahInfo[]>([]);
  useEffect(() => void loadSurahs().then(setSurahs).catch(() => {}), []);
  const t = totals(data);
  const last = data.last;
  const lastInfo = last && surahs[last.surah - 1];

  return (
    <div className="screen">
      <header className="top">
        <Logo />
      </header>

      <h1 className="greeting">Ассаляму алейкум!</h1>

      <StreakCard days={data.days} />

      <button className="card continue" onClick={() => onOpen(last?.surah ?? 1, last?.ayah ?? 1)}>
        <div className="continue-icon">
          <MicIcon />
        </div>
        <div className="grow">
          <div className="muted small">{last ? "Продолжить" : "Начать с аль-Фатихи"}</div>
          <div className="continue-title">
            {lastInfo ? `${lastInfo.ru}, аят ${last!.ayah}` : "Аль-Фатиха"}
          </div>
        </div>
        <ForwardIcon className="muted" />
      </button>

      <h2 className="section">Прогресс</h2>
      <div className="grid2">
        <Stat icon={<BookIcon />} label="Прочитано" value={percent(data.read.length, TOTAL_AYAHS)} bar={data.read.length / TOTAL_AYAHS} />
        <Stat icon={<EyeOffIcon />} label="Наизусть" value={percent(data.memorized.length, TOTAL_AYAHS)} bar={data.memorized.length / TOTAL_AYAHS} />
        <Stat icon={<ClockIcon />} label="Время занятий" value={duration(t.sec)} />
        <Stat icon={<MicIcon />} label="Прочитано аятов" value={t.ayahs.toLocaleString("ru-RU")} />
      </div>

      <div className="section-row">
        <h2 className="section">Последние занятия</h2>
        {data.sessions.length > 0 && (
          <button className="link" onClick={onActivity}>
            Смотреть всё
          </button>
        )}
      </div>
      <SessionList sessions={data.sessions.slice(0, 3)} surahs={surahs} onOpen={onOpen} />
    </div>
  );
}

function Stat({ icon, label, value, bar }: { icon: React.ReactNode; label: string; value: string; bar?: number }) {
  return (
    <div className="card stat">
      <div className="stat-icon">{icon}</div>
      <div>
        <div className="muted small">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
      {bar !== undefined && (
        <div className="bar">
          <i style={{ width: `${Math.min(100, bar * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
