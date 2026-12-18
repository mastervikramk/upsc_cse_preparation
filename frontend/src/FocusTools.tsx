import { useEffect, useMemo, useRef, useState } from "react";
import { Timer, Pause, Play, Square, X } from "lucide-react";
import { clock, Modal, Target, TopicSelect, useStudy } from "./study";
import { badges } from "./Companion";
import "./MyStudy.css";

export function FloatingTimer({ scope }: { scope: Target }) {
  const { data, tree, post } = useStudy();
  const session = data.sessions.find((s) => !s.ended);
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<number | null>(null);
  const [taskId, setTask] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, tick] = useState(Date.now);
  const offset = useMemo(
    () => Date.parse(data.server_time) - Date.now(),
    [data.server_time],
  );
  const panel = useRef<HTMLDivElement>(null);
  const finishing = useRef<number | undefined>(undefined);
  const elapsed = session
    ? session.seconds +
      (session.running_since
        ? Math.max(
            0,
            Math.floor(
              (now + offset - Date.parse(session.running_since)) / 1000,
            ),
          )
        : 0)
    : 0;
  const left = session?.target
    ? Math.max(0, session.target - elapsed)
    : elapsed;
  const subject = tree.find((t) => t.id === session?.topic_id);
  const label =
    data.tasks.find((t) => t.id === session?.task_id)?.title ||
    subject?.subtopics
      .flatMap((g) => [g, ...g.children])
      .find((g) => g.id === session?.subtopic_id)?.name ||
    subject?.name;

  async function command(action: string) {
    if (busy) return;
    setBusy(true);
    const ok = await post(
      "sessions",
      action === "start"
        ? {
            action,
            mode: "stopwatch",
            topic_id: topic,
            subtopic_id: topic === scope.topic_id ? scope.subtopic_id : null,
            task_id: taskId,
          }
        : { action, id: session?.id },
      action === "finish" ? "Session saved" : undefined,
    );
    setBusy(false);
    if (ok && ["start", "finish"].includes(action)) setOpen(false);
    return ok;
  }
  useEffect(() => {
    if (!session?.running_since) return;
    tick(Date.now());
    const id = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(id);
  }, [session?.running_since]);
  useEffect(() => {
    if (
      !busy &&
      session?.running_since &&
      session.target &&
      !left &&
      finishing.current !== session.id
    ) {
      finishing.current = session.id;
      void command("finish").then((ok) => {
        if (!ok)
          setTimeout(() => {
            finishing.current = undefined;
          }, 10000);
      });
    }
  }, [now, busy, session, left]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={panel} className="focus-widget">
      <button
        className="timer-pill"
        aria-label="Focus timer"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            setTopic(scope.topic_id || null);
            setTask(null);
          }
          setOpen(!open);
        }}
      >
        {session && !session.running_since ? <Pause /> : <Timer />}
        {session ? clock(left) : "Focus"}
      </button>
      {open && (
        <section className="card focus-pop" aria-label="Focus controls">
          <div className="between">
            <h2>{session?.mode === "break" ? "Break" : "Stopwatch"}</h2>
            <button aria-label="Minimise timer" onClick={() => setOpen(false)}>
              <X />
            </button>
          </div>
          {session ? (
            <>
              <strong>{clock(left)}</strong>
              <small>
                {label ||
                  (session.mode === "stopwatch"
                    ? "Stopwatch"
                    : "Study session")}{" "}
                · {session.running_since ? "Running" : "Paused"}
              </small>
              <div className="row">
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    command(session.running_since ? "pause" : "resume")
                  }
                >
                  {session.running_since ? (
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
                <button disabled={busy} onClick={() => command("finish")}>
                  <Square />
                  Finish
                </button>
              </div>
            </>
          ) : (
            <>
              <strong>00:00</strong>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void command("start");
                }}
              >
                <TopicSelect
                  value={topic}
                  change={(v) => {
                    setTopic(v);
                    setTask(null);
                  }}
                />
                {data.tasks.some(
                  (t) => !t.completed && t.day <= data.today,
                ) && (
                  <select
                    aria-label="Focus task"
                    value={taskId || ""}
                    onChange={(e) => {
                      const task = data.tasks.find(
                        (t) => t.id === +e.target.value,
                      );
                      setTask(task?.id || null);
                      setTopic(task?.topic_id || null);
                    }}
                  >
                    <option value="">No linked task</option>
                    {data.tasks
                      .filter((t) => !t.completed && t.day <= data.today)
                      .map((t) => (
                        <option value={t.id!} key={t.id}>
                          {t.title}
                        </option>
                      ))}
                  </select>
                )}
                <small>
                  Runs across pages and away from this tab. Automatic time
                  tracking pauses until you finish.
                </small>
                <button disabled={busy} className="primary">
                  <Play />
                  Start stopwatch
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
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
