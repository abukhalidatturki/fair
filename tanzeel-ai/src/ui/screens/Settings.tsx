import { BrowserSpeechEngine } from "../../engines/browserSpeech";
import type { EngineId } from "../../engines/types";
import { resetProgress, updateSettings, useData } from "../../store/store";

const ENGINES: { id: EngineId; title: string; text: string }[] = [
  {
    id: "model",
    title: "Модель для чтения Корана",
    text: "Открытая модель Tarteel (whisper-base-ar-quran), работает прямо на устройстве. Первый запуск скачивает ~80 МБ.",
  },
  {
    id: "browser",
    title: "Распознавание браузера",
    text: "Работает сразу в Chrome и Safari. Общая модель, не обученная на чтении Корана.",
  },
  {
    id: "typing",
    title: "Ввод текстом",
    text: "Для проверки без микрофона: печатаете прочитанное — приложение сверяет.",
  },
];

export function Settings() {
  const { settings } = useData();
  const supported = new BrowserSpeechEngine().isSupported();

  return (
    <div className="screen">
      <header className="top">
        <h1 className="title">Настройки</h1>
      </header>

      <h2 className="section">Проверка чтения</h2>
      <div className="card list">
        <Toggle
          label="Строгий режим"
          hint="Не идти дальше, пока ошибка не исправлена"
          value={settings.strict}
          onChange={(v) => updateSettings({ strict: v })}
        />
        <Toggle
          label="Заучивание"
          hint="Слова скрыты и открываются по мере чтения"
          value={settings.hideWords}
          onChange={(v) => updateSettings({ hideWords: v })}
        />
        <Toggle label="Звук при ошибке" value={settings.sound} onChange={(v) => updateSettings({ sound: v })} />
        <Toggle
          label="Вибрация при ошибке"
          hint="На Android"
          value={settings.vibrate}
          onChange={(v) => updateSettings({ vibrate: v })}
        />
        <Toggle
          label="Показывать распознанный текст"
          hint="Что услышал распознаватель — полезно при проверке"
          value={settings.showTranscript}
          onChange={(v) => updateSettings({ showTranscript: v })}
        />
      </div>

      <h2 className="section">Распознавание речи</h2>
      <div className="options">
        {ENGINES.map((e) => (
          <label key={e.id} className={`card option ${settings.engine === e.id ? "selected" : ""}`}>
            <input
              type="radio"
              name="engine"
              checked={settings.engine === e.id}
              onChange={() => updateSettings({ engine: e.id })}
            />
            <div>
              <div className="option-title">{e.title}</div>
              <div className="muted small">{e.text}</div>
              {e.id === "browser" && !supported && (
                <div className="bad small">В этом браузере недоступно — откройте в Chrome или Safari.</div>
              )}
            </div>
          </label>
        ))}
      </div>

      <h2 className="section">Текст</h2>
      <div className="card list">
        <div className="row-item">
          <div>
            <div>Размер шрифта</div>
            <div className="ar-sample" style={{ fontSize: settings.fontSize }} lang="ar">
              ٱلۡحَمۡدُ لِلَّهِ
            </div>
          </div>
          <input
            type="range"
            min={20}
            max={48}
            value={settings.fontSize}
            onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
            aria-label="Размер шрифта"
          />
        </div>
      </div>

      <h2 className="section">О приложении</h2>
      <div className="card about small">
        <p>
          <b>Tanzeel AI</b> — версия 0.1 (прототип). Данные хранятся только на этом устройстве.
        </p>
        <p className="muted">
          Текст Корана (письмо Усмани, риваят Хафс от Асыма): «Энциклопедия Корана» quranenc.com через
          пакет quran-json (CC BY-SA 4.0). Текст сверен со второй независимой версией (tanzil.net).
          Страницы, джузы и хизбы мусхафа Мадина: quran-meta (MIT). Шрифт: Amiri Quran (SIL OFL 1.1).
          Модель распознавания: tarteel-ai/whisper-base-ar-quran (Tarteel AI, Apache-2.0), сконвертирована
          в ONNX и сжата; запускается через transformers.js.
        </p>
      </div>

      <button
        className="btn danger"
        onClick={() => {
          if (confirm("Удалить всю статистику и историю занятий?")) resetProgress();
        }}
      >
        Сбросить статистику
      </button>
    </div>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="row-item toggle">
      <div>
        <div>{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
