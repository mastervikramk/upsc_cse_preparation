import { useStart, paperNames } from "./Workspace";
import { Figure } from "./Motion";
import { usePanel } from "./navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
} from "lucide-react";
import { useState } from "react";
import {
  useStudy,
  add,
  Task,
  Modal,
  TopicSelect,
  MicroSelect,
  dateLabel,
  duration,
  ist,
} from "./study";

export function EditTask({ task, close }: { task: Task; close: () => void }) {
  const { post, problem, choices: tree, paperKey } = useStudy();
  function taskName(topic?: number | null, sub?: number | null) {
    const subject = tree.find((t) => t.id === topic);
    return (
      subject?.subtopics
        .flatMap((g) => [g, ...g.children])
        .find((m) => m.id === sub)?.name ||
      subject?.name ||
      ""
    );
  }
  function choose(topic_id: number | null, subtopic_id: number | null) {
    const custom =
      draft.title.trim() &&
      draft.title !== taskName(draft.topic_id, draft.subtopic_id);
    set({
      ...draft,
      topic_id,
      subtopic_id,
      title: custom ? draft.title : taskName(topic_id, subtopic_id),
    });
  }
  const [draft, set] = useState(task);
  const [busy, lock] = useState(false);
  async function save(dismissed = false) {
    lock(true);
    if (
      await post(
        "tasks",
        dismissed
          ? { ...task, dismissed }
          : { ...draft, title: draft.title.trim() },
        dismissed ? "Task removed" : "Plan saved",
      )
    )
      close();
    else lock(false);
  }
  return (
    <Modal close={close}>
      <h2>{task.id ? "Edit task" : "Add task"}</h2>
      <form
        className="plan-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {task.paper && task.paper !== paperKey ? (
          <p>
            Linked to {paperNames[task.paper]}. Switch papers to change the
            subject.
          </p>
        ) : (
          <>
            <TopicSelect
              value={draft.topic_id}
              change={(topic) => choose(topic, null)}
            />
            <MicroSelect
              topic={draft.topic_id}
              value={draft.subtopic_id}
              change={(sub) => choose(draft.topic_id, sub)}
            />
          </>
        )}
        <label>
          Task
          <input
            required
            maxLength={200}
            value={draft.title}
            onChange={(e) => set({ ...draft, title: e.target.value })}
            placeholder="Review monetary policy"
          />
        </label>
        <div className="row">
          <label>
            Date
            <input
              type="date"
              required
              value={draft.day}
              onChange={(e) => set({ ...draft, day: e.target.value })}
            />
          </label>
          <label>
            Minutes
            <input
              type="number"
              min="1"
              max="1440"
              required
              value={draft.minutes || ""}
              onChange={(e) => set({ ...draft, minutes: +e.target.value })}
            />
          </label>
        </div>
        <label>
          Activity
          <select
            value={draft.kind}
            onChange={(e) => set({ ...draft, kind: e.target.value })}
          >
            <option value="study">Study</option>
            <option value="practice">Practice</option>
            <option value="revision">Revision</option>
            {task.kind === "retry" && (
              <option value="retry">Retry mistakes</option>
            )}
          </select>
        </label>
        {draft.kind === "study" && draft.topic_id && (
          <small>
            Completing this task schedules reviews in 1, 3, 7, 14 and 30 days.
          </small>
        )}
        {problem && <p role="alert">{problem}</p>}
        <div className="between">
          {task.id && (
            <button type="button" disabled={busy} onClick={() => save(true)}>
              Remove from plan
            </button>
          )}
          <button className="primary" disabled={busy || !draft.title.trim()}>
            Save task
          </button>
        </div>
      </form>
    </Modal>
  );
}

function mondayOffset(day: string) {
  return (new Date(day).getUTCDay() + 6) % 7;
}
export function Agenda() {
  const { data, post } = useStudy();
  const startWork = useStart();
  const [selected, select] = useState<string>();
  const day = selected || data.today;
  const [monthly, expand] = useState(false);
  const dates = usePanel<HTMLDivElement>(monthly);
  const [editing, edit] = useState<Task>();
  const [saving, lock] = useState<number | null>(null);
  const month = day.slice(0, 7) + "-01";
  const start = monthly
    ? add(month, -mondayOffset(month))
    : add(day, -mondayOffset(day));
  const tasks = data.tasks.filter((t) => t.day === day);
  const overdue = data.tasks.filter((t) => !t.completed && t.day < data.today);
  const completed = tasks.filter((t) => t.completed).length;
  const planned = new Set(data.tasks.map((t) => t.day));
  function shift(n: number) {
    if (!monthly) return select(add(day, n * 7));
    const next = new Date(month);
    next.setUTCMonth(next.getUTCMonth() + n);
    select(next.toISOString().slice(0, 10));
  }
  function row(t: Task) {
    return (
      <div key={t.id} className="agenda-entry">
        <input
          aria-label={"Complete " + t.title}
          type="checkbox"
          checked={!!t.completed || saving === t.id}
          disabled={!!t.completed || saving !== null}
          onChange={async () => {
            lock(t.id!);
            await post("tasks/" + t.id + "/complete", {}, "Task completed");
            lock(null);
          }}
        />
        <div>
          <b>{t.title}</b>
          <small>
            {t.kind} · {t.minutes} min {t.day !== day ? " · " + t.day : ""}
          </small>
        </div>
        {!t.completed && (
          <button aria-label={"Edit " + t.title} onClick={() => edit(t)}>
            <Pencil />
          </button>
        )}
        <button aria-label={"Study " + t.title} onClick={() => startWork(t)}>
          <ArrowRight />
        </button>
      </div>
    );
  }
  return (
    <section className="card my-agenda">
      <div className="between">
        <h2>
          {day === data.today
            ? "Today’s plan"
            : dateLabel(day, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
        </h2>
        <button
          className="primary"
          onClick={() =>
            edit({ title: "", kind: "study", day, minutes: 25, topic_id: null })
          }
        >
          <Plus />
          Add task
        </button>
      </div>
      <div className="between agenda-nav">
        <div className="row">
          <button
            aria-label={monthly ? "Previous month" : "Previous week"}
            onClick={() => shift(-1)}
          >
            <ChevronLeft />
          </button>
          <b>{dateLabel(day, { month: "long", year: "numeric" })}</b>
          <button
            aria-label={monthly ? "Next month" : "Next week"}
            onClick={() => shift(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="row">
          {day !== data.today && (
            <button onClick={() => select(undefined)}>Today</button>
          )}
          <button aria-expanded={monthly} onClick={() => expand(!monthly)}>
            <CalendarDays />
            {monthly ? "Show week" : "View calendar"}
          </button>
        </div>
      </div>
      <div className="plan-dates" ref={dates}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: monthly ? 42 : 7 }, (_, i) => {
          const d = add(start, i);
          return (
            <button
              key={d}
              aria-label={d + (planned.has(d) ? " with tasks" : "")}
              aria-pressed={d === day}
              aria-current={d === data.today ? "date" : undefined}
              data-dim={monthly && d.slice(0, 7) !== month.slice(0, 7)}
              data-planned={planned.has(d)}
              onClick={() => select(d)}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      {tasks.length ? (
        <>
          <small>
            <Figure id="agenda.completed" value={completed} ms={300} /> of{" "}
            <Figure id="agenda.total" value={tasks.length} ms={300} /> tasks
            complete ·{" "}
            <Figure
              id="agenda.planned"
              value={tasks.reduce((sum, t) => sum + t.minutes, 0)}
              ms={300}
            />{" "}
            min planned
          </small>
          {tasks.map(row)}
        </>
      ) : (
        <p>No tasks planned. You can start practising without adding one.</p>
      )}
      {!!overdue.length && day === data.today && (
        <details>
          <summary>Overdue ({overdue.length})</summary>
          {overdue.map(row)}
        </details>
      )}
      {editing && <EditTask task={editing} close={() => edit(undefined)} />}
    </section>
  );
}

export function SessionHistory() {
  const { data, choices: tree, post } = useStudy();
  const [confirming, confirmClear] = useState(false);
  const [limit, setLimit] = useState(10);
  const past = data.sessions.filter((s) => s.ended);
  return (
    <details className="card history-list">
      <summary>Session history</summary>
      {!!past.length &&
        (confirming ? (
          <div className="row">
            Hide finished sessions? Study time and progress will be kept.
            <button onClick={() => confirmClear(false)}>Cancel</button>
            <button
              onClick={async () => {
                await post("sessions/clear", {}, "Session history cleared");
                confirmClear(false);
                setLimit(10);
              }}
            >
              Clear history
            </button>
          </div>
        ) : (
          <button onClick={() => confirmClear(true)}>
            Clear session history
          </button>
        ))}
      {!past.length && <p>Your study sessions will appear here.</p>}
      {past.slice(0, limit).map((s) => {
        const subject = tree.find((t) => t.id === s.topic_id);
        const micro = subject?.subtopics
          .flatMap((g) => [g, ...g.children])
          .find((m) => m.id === s.subtopic_id);
        return (
          <div className="line" key={s.id}>
            <b>
              {data.tasks.find((t) => t.id === s.task_id)?.title ||
                micro?.name ||
                subject?.name ||
                "Study session"}
              <small>
                {ist(new Date(s.started))} ·{" "}
                {s.mode === "auto" ? "Automatic" : s.mode}
              </small>
            </b>
            {duration(s.seconds)}
          </div>
        );
      })}
      {past.length > limit && (
        <button onClick={() => setLimit(limit + 20)}>Show more</button>
      )}
    </details>
  );
}
