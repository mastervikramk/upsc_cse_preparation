import { useState, useLayoutEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  FileText,
  Layers,
  ListChecks,
  Play,
  Plus,
  RotateCcw,
  Search,
  Target,
} from "lucide-react";
import { Figure } from "./Motion";
import { useReorder } from "./navigation";
import { EditTask } from "./Agenda";
import { Roadmap } from "./Roadmap";
import { Mains, useMainsPaper } from "./Mains";
import { ExamStats } from "./ExamStats";
import {
  PageTitle,
  useStudy,
  Task,
  Overview,
  SubjectSummary,
  SubjectIcon,
  add,
  dateLabel,
  Meter,
} from "./study";
import { lastPlace } from "./Library";
import { ActivityChart, useSeries } from "./ActivityChart";
import { Dial, Greeting, Skyline } from "./Visuals";
import { FavouriteTools, paperNames, useStart } from "./Workspace";
import { GoalSettings } from "./Review";

type Paper = ReturnType<typeof useMainsPaper>;
function MiniCalendar() {
  const { data, post } = useStudy();
  const start = useStart();
  const [selected, select] = useState<string>();
  const day = selected || data.today;
  const calendar = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);
  useLayoutEffect(() => {
    if (keyboard.current) {
      calendar.current
        ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus();
      keyboard.current = false;
    }
  }, [day]);
  const first = day.slice(0, 7) + "-01";
  const monday = add(first, -((new Date(first).getUTCDay() + 6) % 7));
  const [editing, edit] = useState<Task>();
  const [busy, lock] = useState(false);
  const tasks = data.tasks.filter((t) => t.day === day);
  const planned = new Set(
    data.tasks.filter((t) => !t.completed).map((t) => t.day),
  );
  function move(offset: number) {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + offset);
    select(d.toISOString().slice(0, 10));
  }
  return (
    <section className="card mini-calendar">
      <div className="section-head">
        <button
          className="month-label"
          title="Go to today"
          onClick={() => select(undefined)}
        >
          {dateLabel(day, { month: "long", year: "numeric" })}
        </button>
        <div>
          <button aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="month-days" ref={calendar}>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label) => (
          <span key={label}>{label}</span>
        ))}
        {Array.from(
          {
            length: add(monday, 35).slice(0, 7) === first.slice(0, 7) ? 42 : 35,
          },
          (_, i) => {
            const d = add(monday, i);
            return (
              <button
                key={d}
                aria-label={d}
                aria-pressed={d === day}
                tabIndex={d === day ? 0 : -1}
                onKeyDown={(event) => {
                  const steps: Record<string, number> = {
                    ArrowLeft: -1,
                    ArrowRight: 1,
                    ArrowDown: 7,
                    ArrowUp: -7,
                  };
                  const offset = steps[event.key];
                  if (offset) {
                    event.preventDefault();
                    keyboard.current = true;
                    select(add(day, offset));
                  }
                }}
                aria-current={d === data.today ? "date" : undefined}
                data-planned={planned.has(d)}
                data-muted={d.slice(0, 7) !== first.slice(0, 7)}
                onClick={() => select(d)}
              >
                {Number(d.slice(-2))}
              </button>
            );
          },
        )}
      </div>
      <div className="section-head">
        <b>{day === data.today ? "Today’s plan" : dateLabel(day)}</b>
        <button
          aria-label="Add task"
          onClick={() =>
            edit({ day, kind: "study", minutes: 25, topic_id: null, title: "" })
          }
        >
          <Plus />
        </button>
      </div>
      <div className="mini-tasks">
        {tasks.length === 0 ? (
          <button
            className="empty-plan"
            onClick={() =>
              edit({
                day,
                kind: "study",
                minutes: 25,
                topic_id: null,
                title: "",
              })
            }
          >
            <CalendarDays />
            Plan a study session <ArrowUpRight />
          </button>
        ) : (
          tasks.map((t) => (
            <div key={t.id}>
              <button
                aria-pressed={!!t.completed}
                aria-label={"Complete " + t.title}
                disabled={busy || !!t.completed}
                onClick={async () => {
                  lock(true);
                  await post(
                    "tasks/" + t.id + "/complete",
                    {},
                    "Task completed",
                  );
                  lock(false);
                }}
              >
                {t.completed && <Check />}
              </button>
              <button
                title={t.title}
                disabled={!!t.completed}
                onClick={() => start(t)}
              >
                {t.title}
              </button>
              <button
                onClick={() => edit(t)}
                disabled={!!t.completed}
                aria-label={"Edit " + t.title}
              >
                {t.minutes}m
              </button>
            </div>
          ))
        )}
      </div>
      {editing && <EditTask task={editing} close={() => edit(undefined)} />}
    </section>
  );
}

function NextAction({
  overview,
  seconds,
}: {
  overview: Overview;
  seconds?: number;
}) {
  const { data, go, csat, paperKey } = useStudy();
  const start = useStart();
  const [editing, edit] = useState(false);
  const place =
    paperKey === "prelims_gs" || csat
      ? lastPlace(data.user_id, csat)
      : undefined;
  const task = overview.action;
  const percent = ((seconds || 0) * 100) / (60 * data.profile.goal);
  const label = task?.kind === "timer" ? "View timer" : "Start";
  const title =
    task?.title || (place ? "Continue practising" : "Explore past questions");
  return (
    <section className="next-up">
      <div className="section-head">
        <span className="kicker">
          <span />
          Up next
        </span>
        {task?.minutes ? (
          <span className="time-tag">
            <Clock3 />
            {task.minutes} min
          </span>
        ) : (
          <BookOpen />
        )}
      </div>
      <div className="next-copy">
        <h2 title={title}>{title}</h2>
        <p>
          {task?.reason || paperNames[paperKey]}
          {task?.paper && task.paper !== paperKey
            ? " · " + paperNames[task.paper]
            : ""}
        </p>
      </div>
      <button
        className="start-action"
        onClick={() =>
          task ? start(task) : go("Practice", place ? { resume: true } : {})
        }
      >
        <Play fill="currentColor" />
        {label}
        <ArrowRight />
      </button>
      <button
        className="daily-goal"
        aria-label="Edit daily goal"
        onClick={() => edit(true)}
      >
        <span className="goal-icon">
          <Dial id="daily.ring" size={48} percent={percent} />
          <Target />
        </span>
        <span>
          <small>Daily goal</small>
          <b>
            {seconds === undefined ? (
              "—"
            ) : (
              <Figure id="daily.done" value={Math.floor(seconds / 60)} />
            )}{" "}
            / <Figure id="daily.goal" value={data.profile.goal} /> min
          </b>
        </span>
        <ChevronRight />
      </button>
      {editing && <GoalSettings close={() => edit(false)} />}
    </section>
  );
}

function Metrics({ s }: { s: Overview }) {
  const { go } = useStudy();
  const mains = !["prelims_gs", "csat"].includes(s.paper);
  const rows = [
    ...(mains
      ? [
          {
            label: "Past questions",
            value: s.questions,
            icon: BookOpen,
            caption: paperNames[s.paper],
            open: () => go("Practice"),
          },
          {
            label: "Confidence",
            value: s.rated
              ? s.confidence.reduce((total, n, i) => total + n * i, 0) / s.rated
              : null,
            suffix: " / 5",
            icon: Target,
            caption: (
              <>
                <Figure id="metric.rated" value={s.rated} /> themes rated
              </>
            ),
            open: () => go("Syllabus"),
          },
        ]
      : [
          {
            label: "Coverage",
            value: s.questions ? (s.attempted * 100) / s.questions : null,
            suffix: "%",
            icon: Layers,
            caption: (
              <>
                <Figure id="metric.attempted" value={s.attempted} /> of{" "}
                <Figure id="metric.questions" value={s.questions} /> questions
              </>
            ),
            open: () => go("Practice"),
          },
          {
            label: "Accuracy",
            value: s.scored ? (s.right * 100) / s.scored : null,
            suffix: "%",
            icon: Target,
            caption: s.scored ? (
              <>
                <Figure id="metric.right" value={s.right} /> of{" "}
                <Figure id="metric.scored" value={s.scored} /> scored
              </>
            ) : (
              "No scored questions"
            ),
            open: () => go("My Study"),
          },
        ]),
    {
      label: "Revision",
      value: s.due + s.reviews,
      icon: RotateCcw,
      caption: (
        <>
          <Figure id="metric.due" value={s.due} /> due ·{" "}
          <Figure id="metric.reviews" value={s.reviews} />{" "}
          {s.reviews === 1 ? "topic" : "topics"}
        </>
      ),
      open: () => go("My Study", { view: "Revision" }),
    },
    {
      label: "Notes prepared",
      value: s.prepared,
      icon: BookMarked,
      caption: (
        <>
          of <Figure id="metric.themes" value={s.total} />{" "}
          {s.paper === "essay" ? "themes" : "microthemes"}
        </>
      ),
      open: () => go("Syllabus"),
    },
  ];
  return (
    <div className="metrics" data-panel="summary">
      {rows.map(
        ({ label, value, caption, open, icon: Icon, suffix }, index) => (
          <button className="metric" key={index} onClick={open}>
            <span className="metric-title">
              <Icon />
              {label}
              <ArrowUpRight />
            </span>
            <strong>
              {value == null ? (
                "—"
              ) : (
                <Figure
                  id={"metric." + index}
                  value={value}
                  suffix={suffix}
                  digits={suffix ? 1 : 0}
                />
              )}
            </strong>
            <small>{caption}</small>
          </button>
        ),
      )}
    </div>
  );
}

function Subjects({ items }: { items: SubjectSummary[] }) {
  const { go, auth, paperKey } = useStudy();
  const [query, search] = useState("");
  const [sort, order] = useState("default");
  const [showAll, toggle] = useState(false);
  const visible = items.filter(
    (t) =>
      t.name.toLowerCase().includes(query.toLowerCase().trim()) &&
      (sort !== "pending" || t.total > t.prepared),
  );
  if (sort === "count") visible.sort((a, b) => b.questions - a.questions);
  if (sort === "name") visible.sort((a, b) => a.name.localeCompare(b.name));
  const list = useReorder<HTMLDivElement>(visible.map((t) => t.id).join("/"));
  return (
    <section className="collections" data-panel="subjects">
      <div className="section-head">
        <h2>
          Subjects <span>{items.length}</span>
        </h2>
        <div className="collection-controls">
          <label>
            <Search />
            <input
              aria-label="Find a subject"
              placeholder="Find a subject"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="Sort subjects"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="default">Syllabus order</option>
            <option value="count">Most questions</option>
            <option value="name">Name A–Z</option>
            {auth && <option value="pending">Notes pending</option>}
          </select>
        </div>
      </div>
      <div className="subject-grid" ref={list}>
        {visible.slice(0, showAll ? undefined : 6).map((t) => (
          <button
            className="course"
            key={t.id}
            onClick={() =>
              go("Practice", { paperKey, topic_id: t.id, subject: t.name })
            }
          >
            <SubjectIcon name={t.name} />
            <span>
              <b>{t.name}</b>
              <small>
                {t.questions} PYQs ·{" "}
                {auth
                  ? t.prepared + " / " + t.total + " notes"
                  : t.total + " microthemes"}
              </small>
              {auth && (
                <Meter
                  id={"subject." + t.id}
                  value={(t.prepared * 100) / (t.total || 1)}
                />
              )}
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      {!visible.length && <p>No subjects match these filters.</p>}
      {visible.length > 6 && (
        <button className="text-action" onClick={() => toggle(!showAll)}>
          {showAll ? "Show fewer" : "All " + visible.length + " subjects"}{" "}
          <ArrowRight />
        </button>
      )}
    </section>
  );
}

function Guest({ mains }: { mains?: Paper }) {
  const { go, tree, paperKey } = useStudy();
  const bank = mains?.bank;
  const themes = bank?.themes ?? [];
  const items: SubjectSummary[] = mains
    ? Array.from(new Set(themes.map((t) => t.subject))).map((name, i) => {
        const group = themes.filter((t) => t.subject === name);
        const ids = new Set(group.map((t) => t.id));
        return {
          id: group[0].topic_id || i,
          name,
          total: group.length,
          questions:
            bank?.questions.filter((q) => q.tags.some((id) => ids.has(id)))
              .length || 0,

          prepared: 0,
        };
      })
    : tree.map((t) => ({
        id: t.id,
        name: t.name,
        total: t.subtopics.reduce((n, g) => n + g.children.length, 0),

        prepared: 0,
        questions: t.question_count,
      }));
  const metrics = [
    {
      name: "Past questions",
      value: mains ? bank?.questions.length : tree[0]?.prelims_total,
      Icon: FileText,
    },
    { name: "Subjects", value: items.length, Icon: Layers },
    {
      name: paperKey === "essay" ? "Themes" : "Microthemes",
      value: items.reduce((n, t) => n + t.total, 0),
      Icon: ListChecks,
    },
  ];
  return (
    <div className="stack home-guest">
      <section className="guest-lead" data-panel="intro">
        <div>
          <div className="kicker">{paperNames[paperKey]}</div>
          <PageTitle>
            <h1>Explore past papers</h1>
          </PageTitle>
          <p>
            See what comes up most often. Pick a subject and practise at your
            own pace.
          </p>
          <button className="start-action" onClick={() => go("Practice")}>
            Start practising <ArrowRight />
          </button>
        </div>
        <Skyline />
      </section>
      <div className="facts" data-panel="summary">
        {metrics.map(({ name, value, Icon }, i) => (
          <button key={name} onClick={() => go(i ? "Syllabus" : "Practice")}>
            <span className="tool-icon">
              <Icon />
            </span>
            <span>
              <small>{name}</small>
              <strong>
                {value == null ? (
                  "—"
                ) : (
                  <Figure id={"facts." + i} value={value} />
                )}
              </strong>
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      {mains ? (
        <Mains page="Home" state={mains} />
      ) : (
        <ExamStats key={paperKey} />
      )}
      {paperKey === "csat" && <CsatLink />}
      {items.length > 0 && <Subjects key={paperKey} items={items} />}
    </div>
  );
}
function CsatLink() {
  const { go } = useStudy();
  return (
    <button
      className="card between"
      onClick={() => go("Practice", { csat: true })}
    >
      <strong>GS II · CSAT</strong>Past papers &amp; answer keys <ArrowRight />
    </button>
  );
}

function PersonalHome({ mains, pending }: { mains?: Paper; pending: boolean }) {
  const { auth, data, go, csat, paperKey } = useStudy();
  const key = "prep.activity." + data.user_id;
  const [range, setRange] = useState(() =>
    [30, 90].includes(Number(localStorage.getItem(key)))
      ? Number(localStorage.getItem(key))
      : 7,
  );
  const series = useSeries(range);
  const seconds = series.value?.days[series.value.days.length - 1]?.seconds;
  const s = data.overview;
  const remaining =
    seconds === undefined
      ? null
      : Math.max(0, data.profile.goal - Math.floor(seconds / 60));
  const place = !mains && lastPlace(data.user_id, csat);
  const openTasks = data.tasks.filter(
    (t) => !t.completed && t.day <= data.today,
  ).length;
  if (!s)
    return (
      <div className="workspace-skeleton" aria-label="Loading your dashboard">
        <i />
        <i />
        <i />
      </div>
    );
  return (
    <div className="stack home-personal">
      <div className="welcome-line" data-panel="intro">
        <div>
          <Greeting name={auth!.username} />
          <p>
            {openTasks} {openTasks === 1 ? "task" : "tasks"} open
            {remaining !== null &&
              (remaining === 0
                ? " · Daily goal reached"
                : " · " + remaining + " min left in today’s goal")}
          </p>
        </div>
        <button
          className="secondary"
          onClick={() => go("Practice", place ? { resume: true } : {})}
        >
          {place ? "Continue studying" : "Start practising"} <ArrowUpRight />
        </button>
      </div>
      <div className="day-grid" data-panel="day">
        <NextAction overview={s} seconds={seconds} />
        <ActivityChart
          range={range}
          change={(n) => {
            localStorage.setItem(key, String(n));
            setRange(n);
          }}
          series={series}
        />
        <MiniCalendar />
      </div>
      <section aria-busy={pending} inert={pending}>
        <div className="section-head">
          <h2>
            Preparation <small>{paperNames[s.paper]}</small>
          </h2>
          <button
            className="text-action"
            onClick={() => go("My Study", { view: "Weekly review" })}
          >
            Weekly review <ArrowUpRight />
          </button>
        </div>
        <Metrics s={s} />
      </section>
      <FavouriteTools />
      <div inert={pending} aria-busy={pending}>
        <Subjects key={s.paper} items={s.subjects} />
      </div>
      {paperKey === "csat" && <CsatLink />}
      {mains ? (
        <Mains page="Home" state={mains} />
      ) : paperKey === "prelims_gs" && data.roadmap ? (
        <PrelimsAnalysis />
      ) : (
        <ExamStats key={paperKey} />
      )}
    </div>
  );
}
function PrelimsAnalysis() {
  const [subject, select] = useState<number>();
  return (
    <div className="analysis-grid">
      <ExamStats onSubject={select} />
      <Roadmap subject={subject} />
    </div>
  );
}
export function Home(props: { mains?: Paper; pending: boolean }) {
  return useStudy().auth ? (
    <PersonalHome {...props} />
  ) : (
    <Guest mains={props.mains} />
  );
}
