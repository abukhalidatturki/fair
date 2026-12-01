import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserSpeechEngine } from "../../engines/browserSpeech";
import { QuranModelEngine } from "../../engines/quranModel";
import { TypingEngine } from "../../engines/typing";
import type { EngineState, RecognitionEngine } from "../../engines/types";
import { arabicNumber, globalAyahId, loadSurah, loadSurahs, type AyahData, type SurahInfo } from "../../lib/data";
import { buildWords, RecitationMatcher, Status, summarize, type ExpectedWord } from "../../lib/matcher";
import { recordSession, setLastPosition, updateSettings, useData } from "../../store/store";
import { duration } from "../format";
import { BackIcon, BulbIcon, EyeIcon, EyeOffIcon, MicIcon, RestartIcon, StopIcon } from "../components/Icons";
import { feedback, unlockFeedback } from "../feedback";

interface Props {
  surah: number;
  ayah: number;
  onBack(): void;
  onOpen(surah: number, ayah: number): void;
}

export function Reader({ surah, ayah, onBack, onOpen }: Props) {
  const { settings } = useData();
  const [surahs, setSurahs] = useState<SurahInfo[] | null>(null);
  const [ayahs, setAyahs] = useState<AyahData[] | null>(null);
  const [basmala, setBasmala] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setAyahs(null);
    // Басмала для заголовка суры — первый аят аль-Фатихи из тех же данных.
    Promise.all([loadSurahs(), loadSurah(surah), loadSurah(1)])
      .then(([s, a, f]) => alive && (setSurahs(s), setAyahs(a), setBasmala(f[0].w.join(" "))))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [surah]);

  if (error) return <div className="screen center muted">{error}</div>;
  if (!ayahs || !surahs) return <div className="screen center muted">Загрузка…</div>;
  return (
    <ReaderBody
      key={`${surah}:${ayah}:${settings.strict}`}
      info={surahs[surah - 1]}
      surahs={surahs}
      ayahs={ayahs}
      basmala={basmala}
      startAyah={Math.min(Math.max(1, ayah), ayahs.length)}
      onBack={onBack}
      onOpen={onOpen}
    />
  );
}

function ReaderBody({
  info,
  surahs,
  ayahs,
  basmala,
  startAyah,
  onBack,
  onOpen,
}: {
  info: SurahInfo;
  surahs: SurahInfo[];
  ayahs: AyahData[];
  basmala: string;
  startAyah: number;
  onBack(): void;
  onOpen(surah: number, ayah: number): void;
}) {
  const { settings } = useData();
  const words = useMemo(() => buildWords(info.id, ayahs), [info.id, ayahs]);
  const firstWordOf = useMemo(() => {
    const idx: number[] = [];
    let n = 0;
    for (const a of ayahs) {
      idx[a.n] = n;
      n += a.w.length;
    }
    return idx;
  }, [ayahs]);

  const matcherRef = useRef<RecitationMatcher | null>(null);
  const [startIndex, setStartIndex] = useState(firstWordOf[startAyah]);
  if (!matcherRef.current) {
    const m = new RecitationMatcher(words, { strict: settings.strict });
    m.seek(firstWordOf[startAyah]);
    matcherRef.current = m;
  }
  const matcher = matcherRef.current;

  const [, setVersion] = useState(0);
  const rerender = useCallback(() => setVersion((v) => v + 1), []);
  const [engineState, setEngineState] = useState<EngineState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [flash, setFlash] = useState<Set<number>>(new Set());
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState<ReturnType<typeof summarize> | null>(null);
  const [typed, setTyped] = useState("");
  const [mistakeNote, setMistakeNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const engineRef = useRef<RecognitionEngine | null>(null);
  const sessionStart = useRef<number | null>(null);
  const listening = engineState === "listening";
  const active = listening || engineState === "loading";

  const cursorWord: ExpectedWord | undefined = words[Math.min(matcher.state.cursor, words.length - 1)];
  const currentAyah = ayahs[(cursorWord?.ayah ?? startAyah) - 1];

  // ---------- Занятие ----------

  const saveSession = useCallback(() => {
    const started = sessionStart.current;
    sessionStart.current = null;
    if (started == null) return;
    const r = summarize(words, matcher.state);
    const done = r.completedAyahs.filter((a) => firstWordOf[a.ayah] >= startIndex);
    recordSession(
      {
        start: started,
        end: Date.now(),
        surah: info.id,
        fromAyah: words[startIndex]?.ayah ?? 1,
        toAyah: done.length ? done[done.length - 1].ayah : (words[startIndex]?.ayah ?? 1),
        ayahs: done.length,
        mistakes: r.mistakes,
        hints: r.hints,
        accuracy: r.accuracy,
        memorize: settings.hideWords,
      },
      done.map((a) => ({ id: globalAyahId(surahs, a.surah, a.ayah), clean: a.clean })),
    );
    // Дочитал суру — «Продолжить» ведёт к следующей.
    if (matcher.done && info.id < 114) setLastPosition(info.id + 1, 1);
    else setLastPosition(info.id, words[Math.min(matcher.state.cursor, words.length - 1)]?.ayah ?? 1);
    return r;
  }, [words, matcher, firstWordOf, startIndex, info, surahs, settings.hideWords]);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    engineRef.current = null;
    setEngineState("idle");
    return saveSession();
  }, [saveSession]);

  const onResult = useCallback(
    (segmentId: string, alternatives: string[], isFinal: boolean) => {
      const update = matcher.update(segmentId, alternatives, isFinal);
      setTranscript(alternatives[0] ?? "");
      if (update.newMistakes.length) {
        feedback(settings.sound, settings.vibrate);
        setFlash(new Set(update.newMistakes));
        setTimeout(() => setFlash(new Set()), 900);
        // Заметная плашка внизу: видно, даже если читающий уже ушёл дальше по тексту.
        const w = words[update.newMistakes[0]];
        setMistakeNote(`Ошибка: ${w.text} (аят ${w.ayah})`);
        if (noteTimer.current) clearTimeout(noteTimer.current);
        noteTimer.current = setTimeout(() => setMistakeNote(null), 3500);
      }
      rerender();
      if (matcher.done) {
        const r = stop();
        setFinished(r ?? summarize(words, matcher.state));
      }
    },
    [matcher, rerender, settings.sound, settings.vibrate, stop, words],
  );

  const start = useCallback(() => {
    if (settings.sound) unlockFeedback();
    setMessage(null);
    setFinished(null);
    if (matcher.done) {
      matcher.seek(startIndex);
      rerender();
    }
    const engine =
      settings.engine === "typing"
        ? new TypingEngine()
        : settings.engine === "model"
          ? new QuranModelEngine()
          : new BrowserSpeechEngine();
    if (!engine.isSupported()) {
      setMessage("Этот браузер не умеет распознавать речь. Откройте сайт в Chrome или Safari.");
      return;
    }
    engineRef.current = engine;
    setElapsed(0);
    engine.start({
      onResult,
      onState: (state, msg) => {
        setEngineState(state);
        setMessage(state === "loading" || state === "error" ? (msg ?? null) : null);
        // Время занятия считаем с момента, когда микрофон реально слушает.
        if (state === "listening") sessionStart.current ??= Date.now();
        if (state === "error" && msg && !/связи/.test(msg)) {
          engineRef.current = null;
          saveSession();
        }
      },
    });
  }, [matcher, onResult, rerender, saveSession, settings.engine, settings.sound, startIndex]);

  // Таймер занятия.
  useEffect(() => {
    if (!listening) return;
    const t = setInterval(() => {
      if (sessionStart.current) setElapsed(Math.round((Date.now() - sessionStart.current) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [listening]);

  // Уход с экрана — остановить и сохранить.
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => void (engineRef.current && stopRef.current()), []);


  // Держать текущее слово в поле зрения.
  const cursor = matcher.state.cursor;
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-w="${cursor}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 120 || r.bottom > window.innerHeight - 200) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [cursor]);

  useEffect(() => {
    if (startAyah > 1) {
      document.querySelector(`[data-ayah="${startAyah}"]`)?.scrollIntoView({ block: "start" });
    }
  }, [startAyah]);

  const restartAyah = () => {
    const a = words[Math.min(matcher.state.cursor, words.length - 1)].ayah;
    const idx = Math.max(firstWordOf[a], startIndex);
    matcher.seek(idx);
    setFinished(null);
    rerender();
  };

  const beginAt = (n: number) => {
    if (listening) return;
    matcher.seek(firstWordOf[n]);
    setStartIndex(firstWordOf[n]);
    setFinished(null);
    rerender();
  };

  const stats = summarize(words, matcher.state);
  const hide = settings.hideWords;
  const showBasmala = info.id !== 1 && info.id !== 9;

  return (
    <div className="reader">
      <header className="reader-top">
        <button className="icon-btn" onClick={onBack} aria-label="Назад">
          <BackIcon />
        </button>
        <div className="reader-title">
          <div className="reader-name">
            {info.ru} <span className="ar-inline">{info.ar}</span>
          </div>
          <div className="muted small">
            Стр. {currentAyah.p} · Джуз {currentAyah.j} · Хизб {currentAyah.h} · {info.id}:{currentAyah.n}
          </div>
        </div>
      </header>

      <main className="mushaf" style={{ fontSize: settings.fontSize }}>
        <div className="surah-frame">
          <span>سُورَةُ {info.ar}</span>
        </div>
        {showBasmala && <div className="basmala">{basmala}</div>}
        <p className="quran" dir="rtl" lang="ar">
          {ayahs.map((a) => {
            const first = firstWordOf[a.n];
            return (
              <span key={a.n} className="ayah" data-ayah={a.n}>
                {a.w.map((text, i) => {
                  const idx = first + i;
                  return (
                    <Fragment key={idx}>
                      {i > 0 && " "}
                      <Word
                      idx={idx}
                      text={text}
                      status={matcher.state.status[idx]}
                      flagged={matcher.state.flagged[idx] === 1}
                      beforeStart={idx < startIndex}
                      hide={hide}
                      current={idx === cursor && listening}
                      flash={flash.has(idx)}
                      />
                    </Fragment>
                  );
                })}{" "}
                <button
                  className="ayah-mark"
                  onClick={() => beginAt(a.n)}
                  title={`Начать с аята ${a.n}`}
                  disabled={listening}
                >
                  {arabicNumber(a.n)}
                </button>{" "}
              </span>
            );
          })}
        </p>

        {finished && (
          <div className="card done-card" dir="ltr">
            <div className="done-title">Сура прочитана</div>
            <div className="done-stats">
              <div>
                <b>{finished.mistakes}</b>
                <span>ошибок</span>
              </div>
              <div>
                <b>{finished.accuracy}%</b>
                <span>точность</span>
              </div>
              <div>
                <b>{finished.hints}</b>
                <span>подсказок</span>
              </div>
            </div>
            <div className="row gap">
              <button className="btn" onClick={() => beginAt(words[startIndex].ayah)}>
                Ещё раз
              </button>
              {info.id < 114 && (
                <button className="btn primary" onClick={() => onOpen(info.id + 1, 1)}>
                  Следующая сура
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="reader-bottom">
        {message && <div className={`toast ${engineState === "loading" ? "info" : ""}`}>{message}</div>}
        {mistakeNote && (
          <div className="toast mistake" dir="rtl" lang="ar">
            {mistakeNote}
          </div>
        )}
        {settings.showTranscript && listening && (
          <div className="transcript" dir="rtl" lang="ar">
            {transcript || "…"}
          </div>
        )}
        {settings.engine === "typing" && listening && (
          <form
            className="typing"
            onSubmit={(e) => {
              e.preventDefault();
              (engineRef.current as TypingEngine | null)?.push(typed, true);
              setTyped("");
            }}
          >
            <input
              dir="rtl"
              lang="ar"
              value={typed}
              placeholder="Введите прочитанное и нажмите Enter"
              onChange={(e) => {
                setTyped(e.target.value);
                (engineRef.current as TypingEngine | null)?.push(e.target.value, false);
              }}
              autoFocus
            />
          </form>
        )}
        <div className="controls">
          <div className="pills">
            <span className={`pill ${stats.mistakes ? "bad" : ""}`}>
              Ошибки {stats.mistakes} <i>|</i> {stats.accuracy}%
            </span>
            {listening && <span className="pill rec">● {duration(elapsed)}</span>}
          </div>
          <div className="buttons">
            <button
              className={`icon-btn round ${hide ? "active" : ""}`}
              onClick={() => updateSettings({ hideWords: !hide })}
              aria-label={hide ? "Показать текст" : "Скрыть текст (заучивание)"}
              title={hide ? "Режим заучивания: текст скрыт" : "Режим чтения: текст виден"}
            >
              {hide ? <EyeOffIcon /> : <EyeIcon />}
            </button>
            <button className="icon-btn round" onClick={() => (matcher.hint(), rerender())} aria-label="Подсказка" title="Подсказать слово">
              <BulbIcon />
            </button>
            <button className="icon-btn round" onClick={restartAyah} aria-label="Перечитать аят" title="Перечитать аят">
              <RestartIcon />
            </button>
            <button
              className={`mic ${listening ? "on" : ""} ${engineState === "loading" ? "loading" : ""}`}
              onClick={() => (active ? stop() : start())}
              aria-label={active ? "Остановить" : "Начать чтение"}
            >
              {active ? <StopIcon width={30} height={30} /> : <MicIcon width={30} height={30} />}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Word(props: {
  idx: number;
  text: string;
  status: number;
  flagged: boolean;
  beforeStart: boolean;
  hide: boolean;
  current: boolean;
  flash: boolean;
}) {
  const { idx, text, status, flagged, beforeStart, hide, current, flash } = props;
  let cls = "w";
  if (beforeStart) cls += " before";
  else if (status === Status.Hidden) cls += hide ? " hidden" : " unread";
  else if (status === Status.Correct) cls += flagged ? " fixed" : " ok";
  else if (status === Status.Missed) cls += " missed";
  else if (status === Status.Hinted) cls += " hint";
  if (current) cls += " current";
  if (flash) cls += " flash";
  return (
    <span className={cls} data-w={idx}>
      {text}
    </span>
  );
}
