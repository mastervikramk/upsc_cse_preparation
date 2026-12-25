import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CheckCircle, Pause, Play, X } from "lucide-react";
import { clock, duration, study, useStudy } from "./study";

type Action = "start" | "take_break" | "pause" | "resume" | "finish" | "expire";
type Summary = { seconds: number; task?: number | null; rest: boolean };
const Focus = createContext<ReturnType<typeof useClock> | null>(null);
export const useTimer = () => useContext(Focus)!;

function useClock() {
  const { data, refresh, error, auth } = useStudy();
  const live = data.sessions.find((s) => !s.ended);
  const [busy, setBusy] = useState(false);
  const [notice, announce] = useState<Summary>();
  const soundKey = "prep.chime." + auth?.id;
  const [sound, enable] = useState(
    () => localStorage.getItem(soundKey) === "1",
  );
  const audio = useRef<AudioContext | null>(null);
  const lock = useRef(false);
  const retry = useRef(0);
  const alerted = useRef("");
  const syncKey = "prep.clock." + auth?.id;
  const [now, tick] = useState(Date.now);
  const offset = useMemo(
    () => (data.server_time ? Date.parse(data.server_time) - Date.now() : 0),
    [data.server_time],
  );
  const running = live?.running_since;
  const rest = live?.break_started;
  const secondsSince = (iso: string) =>
    Math.max(0, Math.floor((now + offset - Date.parse(iso)) / 1000));
  const elapsed = (live?.seconds ?? 0) + (running ? secondsSince(running) : 0);
  const target = rest ? (live?.break_minutes ?? 0) * 60 : (live?.target ?? 0);
  const passed = rest ? secondsSince(rest) : elapsed;
  const display = target ? Math.max(0, target - passed) : passed;
  const resting = !!rest || live?.mode === "break";
  const due = !!(rest && target && display === 0);
  const label = due
    ? "Break complete"
    : resting
      ? "On a break"
      : live && !running
        ? "Paused"
        : live?.mode === "stopwatch"
          ? "Stopwatch"
          : "Focus";
  function prepareAudio() {
    if (!window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state === "suspended")
        void audio.current.resume().catch(() => {});
    } catch {
      /* A visual notice is always available. */
    }
  }
  function chime() {
    const ctx = audio.current;
    if (!sound || !ctx || ctx.state !== "running") return;
    [660, 880].forEach((hz, i) => {
      const tone = ctx.createOscillator(),
        vol = ctx.createGain(),
        at = ctx.currentTime + i * 0.17;
      tone.frequency.value = hz;
      vol.gain.setValueAtTime(0, at);
      vol.gain.linearRampToValueAtTime(0.09, at + 0.025);
      vol.gain.exponentialRampToValueAtTime(0.0001, at + 0.65);
      tone.connect(vol).connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.7);
    });
  }
  // A restored timer may need a new user gesture before the browser will play a chime.
  useEffect(() => {
    if (!sound || !live) return;
    const unlock = () => prepareAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [sound, live?.id]);
  function toggleSound() {
    if (!sound) prepareAudio();
    localStorage.setItem(soundKey, sound ? "0" : "1");
    enable(!sound);
  }
  useEffect(() => {
    if (!auth) return;
    const sync = (e: StorageEvent) => {
      if (e.key === syncKey) {
        announce(undefined);
        void refresh();
      }
    };
    const online = () => {
      retry.current = 0;
      void refresh();
    };
    window.addEventListener("storage", sync);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("online", online);
      void audio.current?.close();
      audio.current = null;
    };
  }, [syncKey, refresh, auth]);
  useEffect(() => {
    tick(Date.now());
    if (!running && !rest) return;
    const id = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(id);
  }, [running, rest, offset]);
  async function command(
    action: Action,
    options: Record<string, unknown> = {},
  ) {
    if (lock.current) return false;
    if (sound && action !== "expire") prepareAudio();
    lock.current = true;
    setBusy(true);
    try {
      const result = await study<{
        id: number;
        seconds?: number;
        ended?: string;
      }>("sessions", {
        action,
        id: action === "start" ? undefined : live?.id,
        ...options,
      });
      if (result.ended && live) {
        if (action === "expire") chime();
        announce({
          seconds: result.seconds ?? elapsed,
          task: live.task_id,
          rest: live.mode === "break",
        });
      } else if (action !== "expire") announce(undefined);
      if (action === "expire") retry.current = Date.now() + 2000;
      localStorage.setItem(syncKey, String(Date.now()));
      error("");
      await refresh();
      return true;
    } catch {
      retry.current = Date.now() + 10000;
      error("Couldn’t update the timer. Check your connection and retry.");
      await refresh();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (due && rest && alerted.current !== rest) {
      alerted.current = rest;
      chime();
      announce({ seconds: passed, rest: true });
    }
    if (running && target && display === 0 && now >= retry.current && !busy)
      void command("expire");
  }, [running, target, display, now, due, rest, busy]);
  return {
    live,
    display,
    elapsed,
    resting,
    target,
    passed,
    due,
    label,
    busy,
    notice,
    announce,
    sound,
    toggleSound,
    command,
  };
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const timer = useClock();
  const { notice, announce, command, live, busy } = timer;
  const { data, openFocus, post } = useStudy();
  const task =
    notice && data.tasks.find((t) => t.id === notice.task && !t.completed);
  const today = data.daily.find((d) => d.day === data.today);
  return (
    <Focus.Provider value={timer}>
      {children}
      {notice && (
        <aside className="focus-notice card" role="status">
          <div className="between">
            <strong>
              <CheckCircle />
              {notice.rest ? "Break complete" : "Session saved"}
            </strong>
            <button
              aria-label="Dismiss session notice"
              onClick={() => announce(undefined)}
            >
              <X />
            </button>
          </div>
          <p>
            {notice.rest
              ? "Resume when you’re ready."
              : duration(notice.seconds) +
                " studied" +
                (today
                  ? " · " +
                    Math.floor(today.seconds / 60) +
                    " / " +
                    data.profile.goal +
                    " min today"
                  : "")}
          </p>
          {task && (
            <button
              className="soft"
              onClick={() =>
                post("tasks/" + task.id + "/complete", {}, "Task completed")
              }
            >
              Complete {task.title}
            </button>
          )}
          {live?.break_started ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() => command("resume")}
            >
              Resume study
            </button>
          ) : (
            <button
              className="primary"
              onClick={() => {
                announce(undefined);
                openFocus();
              }}
            >
              New session
            </button>
          )}
        </aside>
      )}
    </Focus.Provider>
  );
}
export function ActiveTimer({ compact }: { compact: boolean }) {
  const { openFocus } = useStudy();
  const { live, label, display, busy, command } = useTimer();
  if (!live) return null;
  const paused = !live.running_since;
  return (
    <div className="active-clock">
      <button
        aria-label="View active timer"
        title={label + " · " + clock(display)}
        onClick={() => openFocus()}
      >
        {!compact && <small>{label}</small>}
        <b>{clock(display)}</b>
      </button>
      <button
        aria-label={paused ? "Resume timer" : "Pause timer"}
        title={paused ? "Resume" : "Pause"}
        disabled={busy}
        onClick={() => command(paused ? "resume" : "pause")}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  );
}
