import { useEffect, useState } from "react";
import {
  Pause,
  Play,
  Square,
  Coffee,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Timer,
  Hourglass,
  Clock3,
} from "lucide-react";
import {
  clock,
  duration,
  Modal,
  PageTitle,
  TopicSelect,
  MicroSelect,
  useStudy,
} from "./study";
import { useIndicator } from "./navigation";
import { badges } from "./Companion";
import { useTimer } from "./Timer";
import { paperNames } from "./Workspace";
import "./MyStudy.css";
import "./Focus.css";

function BreakOptions({ close }: { close: () => void }) {
  const { data, problem } = useStudy();
  const { command, busy } = useTimer();
  const [length, set] = useState<number | null>(data.profile.short);
  return (
    <Modal close={close}>
      <h2>Take a break</h2>
      <p>Your study timer will pause. Resume whenever you’re ready.</p>
      <form
        className="break-options"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await command("take_break", { break_minutes: length })) close();
        }}
      >
        <div className="minute-options">
          {[...new Set([data.profile.short, data.profile.long, null])].map(
            (n) => (
              <button
                type="button"
                key={String(n)}
                aria-pressed={length === n}
                onClick={() => set(n)}
              >
                {n ? n + " min" : "Open-ended"}
              </button>
            ),
          )}
        </div>
        {length !== null && (
          <label>
            Break length in minutes
            <input
              type="number"
              min={1}
              max={1440}
              required
              value={length || ""}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
        )}
        {problem && <p role="alert">{problem}</p>}
        <button disabled={busy} className="primary">
          Start break
        </button>
      </form>
    </Modal>
  );
}

function ClockFace({
  seconds,
  progress,
  label,
  resting,
}: {
  seconds: number;
  progress: number;
  label: string;
  resting: boolean;
}) {
  return (
    <div className="clock-face" data-break={resting}>
      <svg aria-hidden="true" viewBox="0 0 320 320">
        <circle className="dial-plate" cx="160" cy="160" r="154" />
        {Array.from({ length: 60 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + i * 6 + " 160 160)"}
            d={i % 5 ? "M160 29v4" : "M160 25v10"}
            stroke="currentColor"
            opacity={i % 5 ? 0.24 : 0.55}
            strokeWidth={i % 5 ? 1.3 : 2}
            strokeLinecap="round"
          />
        ))}
        <circle
          cx="160"
          cy="160"
          r="145"
          stroke="var(--sand)"
          strokeWidth="6"
          fill="none"
        />
        <g transform="rotate(-90 160 160)">
          <circle
            className="clock-arc"
            cx="160"
            cy="160"
            r="145"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - progress}
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <div>
        <small>{label}</small>
        <strong data-wide={seconds >= 3600} role="timer">
          {clock(seconds)}
        </strong>
        {resting ? <Coffee /> : <Timer />}
      </div>
    </div>
  );
}
export function FocusPage() {
  const { data, choices, target, problem } = useStudy();
  const {
    live,
    display,
    target: limit,
    passed,
    sound,
    toggleSound,
    elapsed,
    busy,
    command,
    label,
    resting,
  } = useTimer();
  const [zen, expand] = useState(false);
  const [breaks, showBreaks] = useState(false);
  const [stopwatch, changeMode] = useState(live?.mode === "stopwatch");
  const [length, setLength] = useState(
    live?.target && !resting ? live.target / 60 : data.profile.focus,
  );
  const [topic, setTopic] = useState(target.topic_id);
  const [sub, setSub] = useState(target.subtopic_id);
  const [taskId, link] = useState(target.task_id);
  const group = useIndicator<HTMLDivElement>(stopwatch);
  const today = data.daily.find((d) => d.day === data.today)?.seconds ?? 0;
  const subject = choices.find((t) => t.id === (live ? live.topic_id : topic));
  const theme = subject?.subtopics
    .flatMap((g) => [g, ...g.children])
    .find((t) => t.id === (live ? live.subtopic_id : sub));
  const tasks = data.tasks.filter((t) => !t.completed);
  const task = live
    ? data.tasks.find((t) => t.id === live.task_id)
    : tasks.find((t) => t.id === taskId);
  const minutes = stopwatch ? 0 : length;
  const progress = live
    ? limit
      ? (display * 100) / limit
      : ((passed % 60) * 100) / 60
    : stopwatch
      ? 0
      : 100;
  useEffect(() => {
    if (!zen) return;
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        expand(false);
    }
    window.addEventListener("keydown", esc);
    window.scrollTo(0, 0);
    return () => window.removeEventListener("keydown", esc);
  }, [zen]);
  return (
    <section className="focus-page" data-zen={zen}>
      <div className="between focus-title" data-panel="intro">
        {!zen && (
          <PageTitle>
            <h1>Focus</h1>
          </PageTitle>
        )}
        <div className="row">
          {!zen && (
            <button
              className="square"
              disabled={busy}
              aria-label="Completion chime"
              title={
                sound ? "Mute completion chime" : "Enable completion chime"
              }
              aria-pressed={sound}
              onClick={toggleSound}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
          )}
          <button className="secondary" onClick={() => expand(!zen)}>
            {zen ? <Minimize2 /> : <Maximize2 />}
            {zen ? "Exit Zen" : "Zen mode"}
          </button>
        </div>
      </div>
      <div className="focus-stage" data-panel="timer">
        <div className="focus-desk">
          <div
            className="mini-tabs"
            ref={group}
            hidden={!!live || zen}
            role="group"
            aria-label="Timer mode"
          >
            <button aria-pressed={!stopwatch} onClick={() => changeMode(false)}>
              <Hourglass />
              Countdown
            </button>
            <button aria-pressed={stopwatch} onClick={() => changeMode(true)}>
              <Timer />
              Stopwatch
            </button>
          </div>
          <ClockFace
            seconds={live ? display : minutes * 60}
            progress={Math.max(0, Math.min(100, progress))}
            resting={resting}
            label={live ? label : stopwatch ? "Stopwatch" : "Focus time"}
          />
          {live || zen ? (
            <div className="session-name">
              <b>
                {task?.title ||
                  theme?.name ||
                  subject?.name ||
                  (resting
                    ? "Study break"
                    : live?.topic_id
                      ? "Study session"
                      : "Independent study")}
              </b>
              {live?.break_started && (
                <small>{duration(elapsed)} studied · Timer paused</small>
              )}
            </div>
          ) : (
            <>
              {!stopwatch && (
                <div className="minute-options">
                  {[25, 45, 60, 90].map((n) => (
                    <button
                      key={n}
                      aria-pressed={length === n}
                      onClick={() => setLength(n)}
                    >
                      {n}m
                    </button>
                  ))}
                  <label>
                    <input
                      aria-label="Custom minutes"
                      type="number"
                      min={1}
                      max={1440}
                      value={length || ""}
                      placeholder="Min"
                      onChange={(e) =>
                        setLength(
                          Math.min(
                            1440,
                            Math.max(0, Math.floor(+e.target.value)),
                          ),
                        )
                      }
                    />
                    min
                  </label>
                </div>
              )}
              <div className="focus-options">
                <select
                  aria-label="Focus task"
                  value={task?.id ?? ""}
                  onChange={(e) => {
                    const t = tasks.find((t) => t.id === +e.target.value);
                    link(t?.id ?? undefined);
                    setTopic(t?.topic_id);
                    setSub(t?.subtopic_id);
                  }}
                >
                  <option value="">No linked task</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id!}>
                      {t.title} · {t.day}
                    </option>
                  ))}
                </select>
                {task ? (
                  <small>
                    {task.paper ? paperNames[task.paper] + " · " : ""}
                    {task.minutes} min planned
                  </small>
                ) : (
                  <>
                    <TopicSelect
                      value={topic}
                      change={(v) => {
                        setTopic(v);
                        setSub(null);
                      }}
                    />
                    <MicroSelect topic={topic} value={sub} change={setSub} />
                  </>
                )}
              </div>
            </>
          )}
          <div className="clock-actions">
            {!live ? (
              <button
                disabled={busy || (!stopwatch && !length)}
                className="start-action"
                onClick={() =>
                  command("start", {
                    mode: stopwatch ? "stopwatch" : "focus",
                    minutes: minutes || undefined,
                    task_id: task?.id,
                    topic_id: topic,
                    subtopic_id: sub,
                  })
                }
              >
                <Play fill="currentColor" />
                {stopwatch ? "Start stopwatch" : "Start focus session"}
              </button>
            ) : (
              <>
                <button
                  className="start-action"
                  disabled={busy}
                  onClick={() =>
                    command(live.running_since ? "pause" : "resume")
                  }
                >
                  {live.running_since ? (
                    <>
                      <Pause />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play />
                      Resume
                    </>
                  )}
                </button>
                {!resting && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => showBreaks(true)}
                  >
                    <Coffee />
                    Take a break
                  </button>
                )}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => command("finish")}
                >
                  <Square />
                  Finish
                </button>
              </>
            )}
          </div>
          {!zen && (
            <div className="focus-total">
              <Clock3 />
              Today · {duration(today)} studied{" "}
              <span> / {data.profile.goal} min goal</span>
            </div>
          )}
          {zen && problem && <p role="alert">{problem}</p>}
        </div>
      </div>
      {breaks && live && <BreakOptions close={() => showBreaks(false)} />}
    </section>
  );
}

export function Milestones({ close }: { close: () => void }) {
  const { data } = useStudy();
  const key = "milestones-" + data.user_id;
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem(key) === "on",
  );
  return (
    <Modal close={close}>
      <h2>Milestones</h2>
      <label className="row">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            localStorage.setItem(key, e.target.checked ? "on" : "off");
          }}
        />
        Show milestone notifications on this device
      </label>
      {badges.map(([code, title, description, , Icon]) => {
        const earned = data.awards.find((a) => a.code === code);
        return (
          <div className="line" key={code}>
            <span className={"tile " + (earned ? "tone2" : "")}>
              <Icon />
            </span>
            <b>
              {title}
              <small>{description}</small>
            </b>
            {earned && (
              <small>
                {new Date(earned.created).toLocaleDateString("en-IN")}
              </small>
            )}
          </div>
        );
      })}
    </Modal>
  );
}
