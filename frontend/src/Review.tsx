import { ReactNode, useState } from "react";
import { ArrowRight, CalendarPlus, SlidersHorizontal } from "lucide-react";
import {
  PageTitle,
  useStudy,
  StudyTab,
  Task,
  Modal,
  Meter,
  dateLabel,
  duration,
  add,
  Profile,
} from "./study";
import { useResource } from "./Visuals";
import { paperNames, useStart } from "./Workspace";
import { Bar, Figure } from "./Motion";
import { useIndicator } from "./navigation";
import { Agenda, SessionHistory } from "./Agenda";
import { Overlap } from "./Overlap";
import { Heatmap } from "./ActivityChart";
import { RevisionPicks } from "./Dashboard";

type Totals = {
  seconds: number;
  tasks: number;
  questions: number;
  right: number;
  scored: number;
};
type Week = {
  start: string;
  today: string;
  current: Totals;
  previous: Totals;
  actions: Task[];
  goal: number;
  confidence: number[];
  prepared: number;
  total: number;
};
type Queue = { reviews: Task[]; ids: number[]; workload: number[] };
export function GoalSettings({ close }: { close: () => void }) {
  const { data, post, problem } = useStudy();
  const [busy, lock] = useState(false);
  const fields: [keyof Profile, string, number, number][] = [
    ["goal", "Daily goal", 1, 1440],
    ["available", "Available time per day", 5, 1440],
    ["focus", "Focus session", 1, 180],
    ["short", "Short break", 1, 60],
    ["long", "Long break", 1, 60],
  ];
  return (
    <Modal close={close}>
      <h2>Study preferences</h2>
      <p>Set your targets and timer lengths in minutes.</p>
      <form
        className="goal-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          lock(true);
          if (
            await post(
              "profile",
              Object.fromEntries(
                fields.map(([key]) => [key, Number(form.get(key))]),
              ),
              "Preferences saved",
            )
          )
            close();
          else lock(false);
        }}
      >
        {fields.map(([key, label, min, max]) => (
          <label key={key}>
            {label}
            <input
              required
              type="number"
              name={key}
              min={min}
              max={max}
              defaultValue={data.profile[key]}
            />
          </label>
        ))}
        {problem && <p role="alert">{problem}</p>}
        <button className="primary" disabled={busy}>
          Save preferences
        </button>
      </form>
    </Modal>
  );
}

function Columns({
  values,
  labels,
  id,
}: {
  values: number[];
  labels: string[];
  id: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div className="review-bars">
      {values.map((count, i) => (
        <div key={i}>
          <b>
            <Figure id={id + "n" + i} value={count} />
          </b>
          <span>
            <Bar id={id + "bar" + i} vertical value={(count * 100) / max} />
          </span>
          <small>{labels[i]}</small>
        </div>
      ))}
    </div>
  );
}

function WeeklyReview() {
  const { data, paperKey, post, go } = useStudy();
  const {
    value: w,
    error,
    retry,
    pending,
  } = useResource<Week>(
    "/api/study/weekly-review?paper=" + paperKey,
    data.server_time,
  );
  const [busy, lock] = useState(false);
  if (error)
    return <button onClick={retry}>Weekly review unavailable · Retry</button>;
  if (!w || pending)
    return (
      <div
        className="loading-block"
        role="status"
        aria-label="Loading weekly review"
      />
    );
  const { current, previous } = w;
  const prelims = ["prelims_gs", "csat"].includes(paperKey);
  return (
    <div className="stack">
      <section className="card review-card" data-panel="summary">
        <div className="section-head">
          <h2>
            {dateLabel(w.start)} – {dateLabel(w.today)}
          </h2>
          <small>Week to date · compared with the same days last week</small>
        </div>
        <div className="review-summary">
          <div>
            <small>Study time · all papers</small>
            <strong>
              <Figure
                id="week.seconds"
                value={current.seconds}
                format={(n) => duration(Math.round(n))}
              />
            </strong>
            <small>
              {duration(previous.seconds)} last week · {duration(w.goal)} goal
            </small>
          </div>
          <div>
            <small>Tasks completed</small>
            <strong>
              <Figure id="week.tasks" value={current.tasks} />
            </strong>
            <small>{previous.tasks} last week</small>
          </div>
          {prelims ? (
            <>
              <div>
                <small>Questions practised</small>
                <strong>
                  <Figure id="week.questions" value={current.questions} />
                </strong>
                <small>{previous.questions} last week</small>
              </div>
              <div>
                <small>Accuracy · incl. retries</small>
                <strong>
                  {current.scored ? (
                    <Figure
                      id="week.accuracy"
                      value={(100 * current.right) / current.scored}
                      suffix="%"
                    />
                  ) : (
                    "—"
                  )}
                </strong>
                <small>{current.scored} scored attempts</small>
              </div>
            </>
          ) : (
            <div>
              <small>Current notes coverage</small>
              <strong>
                <Figure id="week.prepared" value={w.prepared} /> /{" "}
                <Figure id="week.total" value={w.total} />
              </strong>
              <small>{paperNames[paperKey]}</small>
            </div>
          )}
        </div>
        <Meter id="week.goal" value={(100 * current.seconds) / w.goal} />
      </section>
      <div className="review-grid">
        <section className="card">
          <h2>Plan your next session</h2>
          <p>Suggestions for {paperNames[paperKey]}</p>
          {w.actions.map((t) => (
            <div className="line" key={t.suggestion}>
              <div>
                <b>{t.title}</b>
                <small>
                  {t.reason} · {t.minutes} min
                </small>
              </div>
              <button
                className="soft"
                disabled={busy}
                onClick={async () => {
                  lock(true);
                  await post("tasks", t, "Added to today’s plan");
                  lock(false);
                }}
              >
                <CalendarPlus />
                Add
              </button>
            </div>
          ))}
          {!w.actions.length && <p>No further suggestions for this paper.</p>}
          <button
            className="text-action"
            onClick={() => go("My Study", { view: "Planner" })}
          >
            Open planner <ArrowRight />
          </button>
        </section>
        <section className="card">
          <h2>Confidence by rating</h2>
          <p>
            Current ratings ·{" "}
            {w.total - w.confidence.reduce((n, c) => n + c, 0)} unrated
          </p>
          <Columns
            values={w.confidence}
            labels={["0", "1", "2", "3", "4", "5"]}
            id="confidence"
          />
        </section>
      </div>
      <Heatmap />
    </div>
  );
}

function Revision() {
  const { data, go, paperKey, target } = useStudy();
  const [version, refresh] = useState(0);
  const {
    value: q,
    error,
    retry,
    pending,
  } = useResource<Queue>(
    "/api/study/revision-queue?paper=" + paperKey,
    data.server_time + version,
  );
  const start = useStart();
  const prelims = paperKey === "prelims_gs" || paperKey === "csat";
  return (
    <div className="stack">
      {error ? (
        <button onClick={retry}>Revision unavailable · Retry</button>
      ) : !q || pending ? (
        <div className="loading-block" />
      ) : (
        <div className="review-grid">
          <section className="card">
            <h2>Ready to review</h2>
            <p>{paperNames[paperKey]}</p>
            {prelims && (
              <div className="queue-actions">
                <button
                  className="primary"
                  disabled={!q.ids.length}
                  onClick={() => go("Practice", { filter: "Revision" })}
                >
                  Review {q.ids.length} due
                </button>
                <button
                  className="soft"
                  onClick={() => go("Practice", { filter: "Mistakes" })}
                >
                  Mistakes
                </button>
                <button
                  className="soft"
                  disabled={!data.repeated_ids.length}
                  onClick={() => go("Practice", { filter: "Repeated" })}
                >
                  Repeated · {data.repeated_ids.length}
                </button>
              </div>
            )}
            {!q.reviews.length && !q.ids.length && (
              <p>
                Nothing due. Rate a topic or start practising to build your
                queue.
              </p>
            )}
            <div className="review-list">
              {q.reviews.map((t) => (
                <button
                  className="line"
                  key={t.subtopic_id}
                  onClick={() =>
                    t.sheet && t.subtopic_id === target.sheet
                      ? document.querySelector(".sheet-plan")?.scrollIntoView()
                      : start(t)
                  }
                >
                  <span>
                    {t.title}
                    <small>{t.reason}</small>
                  </span>
                  <ArrowRight />
                </button>
              ))}
            </div>
          </section>
          <section className="card">
            <h2>Scheduled reviews</h2>
            <p>All papers · Today includes overdue tasks</p>
            <Columns
              values={q.workload}
              labels={q.workload.map((_, i) =>
                i
                  ? dateLabel(add(data.today, i), { weekday: "short" })
                  : "Today",
              )}
              id="revision.work"
            />
            <button
              className="text-action"
              onClick={() => go("My Study", { view: "Planner" })}
            >
              View calendar <ArrowRight />
            </button>
          </section>
        </div>
      )}
      <Overlap key={target.sheet} onUpdate={() => refresh((v) => v + 1)} />
    </div>
  );
}

export function StudyTabs({ children }: { children: ReactNode }) {
  const { data, go, target, paperKey } = useStudy();
  const tab = target.view ?? "Overview";
  const tabs = useIndicator<HTMLDivElement>(tab);
  const [editing, edit] = useState(false);
  const views: StudyTab[] = [
    "Overview",
    "Planner",
    "Revision",
    "Weekly review",
  ];
  const prelims = paperKey === "prelims_gs" || paperKey === "csat";
  return (
    <div className="stack study-space">
      <div className="section-head" data-panel="intro">
        <div>
          <PageTitle>
            <h1>My Study</h1>
          </PageTitle>
          <small>
            {duration(
              data.daily.find((d) => d.day === data.today)?.seconds || 0,
            )}{" "}
            today · {duration(data.seconds)} all time
          </small>
        </div>
        <button className="secondary" onClick={() => edit(true)}>
          <SlidersHorizontal />
          Study preferences
        </button>
      </div>
      <div
        className="study-tabs mini-tabs"
        ref={tabs}
        role="group"
        aria-label="My Study sections"
      >
        {views.map((view) => (
          <button
            key={view}
            aria-pressed={view === tab}
            onClick={() => go("My Study", { view })}
          >
            {view}
          </button>
        ))}
      </div>
      {tab === "Planner" ? (
        <Agenda />
      ) : tab === "Revision" ? (
        <Revision />
      ) : tab === "Weekly review" ? (
        <WeeklyReview />
      ) : (
        <>
          {children}
          {prelims ? <RevisionPicks /> : <SessionHistory />}
          <Heatmap />
        </>
      )}
      {editing && <GoalSettings close={() => edit(false)} />}
    </div>
  );
}
