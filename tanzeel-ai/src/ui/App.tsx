import { useEffect, useState } from "react";
import { Activity } from "./screens/Activity";
import { Home } from "./screens/Home";
import { Reader } from "./screens/Reader";
import { Settings } from "./screens/Settings";
import { Surahs } from "./screens/Surahs";
import { BookIcon, ChartIcon, GearIcon, HomeIcon } from "./components/Icons";

// Простая навигация через адрес (#/read/2/255), чтобы обновление страницы
// и кнопка «назад» в браузере работали как ожидается.
type Route =
  | { name: "home" }
  | { name: "quran" }
  | { name: "activity" }
  | { name: "settings" }
  | { name: "read"; surah: number; ayah: number };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/");
  if (parts[0] === "read") {
    const surah = Number(parts[1]);
    if (surah >= 1 && surah <= 114) return { name: "read", surah, ayah: Number(parts[2]) || 1 };
  }
  if (parts[0] === "quran" || parts[0] === "activity" || parts[0] === "settings") return { name: parts[0] };
  return { name: "home" };
}

const go = (path: string) => {
  location.hash = path;
};

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const open = (s: number, a: number) => go(`/read/${s}/${a}`);

  if (route.name === "read") {
    return (
      <Reader
        surah={route.surah}
        ayah={route.ayah}
        onBack={() => (history.length > 1 ? history.back() : go("/quran"))}
        onOpen={open}
      />
    );
  }

  return (
    <div className="app">
      {route.name === "home" && <Home onOpen={open} onActivity={() => go("/activity")} />}
      {route.name === "quran" && <Surahs onOpen={open} />}
      {route.name === "activity" && <Activity onOpen={open} />}
      {route.name === "settings" && <Settings />}
      <nav className="tabs">
        <Tab active={route.name === "home"} onClick={() => go("/")} icon={<HomeIcon />} label="Главная" />
        <Tab active={route.name === "quran"} onClick={() => go("/quran")} icon={<BookIcon />} label="Коран" />
        <Tab active={route.name === "activity"} onClick={() => go("/activity")} icon={<ChartIcon />} label="Активность" />
        <Tab active={route.name === "settings"} onClick={() => go("/settings")} icon={<GearIcon />} label="Настройки" />
      </nav>
    </div>
  );
}

function Tab({ active, onClick, icon, label }: { active: boolean; onClick(): void; icon: React.ReactNode; label: string }) {
  return (
    <button className={`tab ${active ? "active" : ""}`} onClick={onClick} aria-current={active ? "page" : undefined}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
