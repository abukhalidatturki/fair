import { bestStreak, currentStreak, weekDays } from "../../store/store";
import { plural } from "../format";
import { CheckIcon, FlameIcon } from "./Icons";

const WEEK = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];

export function StreakCard({ days }: { days: Record<string, { sec: number; ayahs: number }> }) {
  const streak = currentStreak(days);
  const best = bestStreak(days);
  const week = weekDays(days);
  return (
    <section className="card streak">
      <div className="streak-main">
        <div className={`flame ${streak ? "on" : ""}`}>
          <FlameIcon width={30} height={30} />
        </div>
        <div>
          <div className="streak-count">
            {streak} {plural(streak, "день", "дня", "дней")}
          </div>
          <div className="muted small">
            {streak ? "подряд" : "начните серию сегодня"}
            {best > 0 && <> · лучшая: {best}</>}
          </div>
        </div>
      </div>
      <div className="week">
        {week.map((d, i) => (
          <div key={d.key} className={`day ${d.today ? "today" : ""}`}>
            <span>{WEEK[i]}</span>
            <i className={d.active ? "done" : d.future ? "future" : ""}>
              {d.active && <CheckIcon width={14} height={14} strokeWidth={3} />}
            </i>
          </div>
        ))}
      </div>
    </section>
  );
}
