import { useEffect, useMemo, useState } from "react";
import { loadSurahs, type SurahInfo } from "../../lib/data";
import { SearchIcon } from "../components/Icons";
import { plural } from "../format";

export function Surahs({ onOpen }: { onOpen(s: number, a: number): void }) {
  const [surahs, setSurahs] = useState<SurahInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => void loadSurahs().then(setSurahs).catch((e) => setError(e.message)), []);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return surahs;
    // «2:255» или «2 255» — сразу к аяту.
    return surahs.filter(
      (s) =>
        String(s.id) === query.split(/[:\s]/)[0] ||
        s.ru.toLowerCase().includes(query) ||
        s.meaning.toLowerCase().includes(query) ||
        s.tr.toLowerCase().includes(query) ||
        s.ar.includes(query),
    );
  }, [q, surahs]);

  const jump = () => {
    const m = q.trim().match(/^(\d{1,3})[:\s](\d{1,3})$/);
    if (m && surahs[Number(m[1]) - 1]) onOpen(Number(m[1]), Number(m[2]));
    else if (list.length === 1) onOpen(list[0].id, 1);
  };

  return (
    <div className="screen">
      <header className="top">
        <h1 className="title">Коран</h1>
      </header>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault();
          jump();
        }}
      >
        <SearchIcon />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Сура, номер или 2:255"
          inputMode="search"
        />
      </form>
      {error && <div className="muted">{error}</div>}
      <ul className="surah-list">
        {list.map((s) => (
          <li key={s.id}>
            <button onClick={() => onOpen(s.id, Number(q.match(/^\d+[:\s](\d+)$/)?.[1] ?? 1))}>
              <span className="num">{s.id}</span>
              <span className="grow">
                <span className="surah-name">{s.ru}</span>
                <span className="muted small">
                  {s.meaning} · {s.ayahs} {plural(s.ayahs, "аят", "аята", "аятов")} ·{" "}
                  {s.type === "meccan" ? "мекканская" : "мединская"}
                </span>
              </span>
              <span className="ar-name" lang="ar">
                {s.ar}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
