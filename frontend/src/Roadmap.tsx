import { useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChartSpline,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { Figure, useTween } from "./Motion";
import { Modal, useStudy } from "./study";
import { Dial } from "./Visuals";

const day = (s: string) => Date.parse(s) / 86400000;
const label = (d: number, year = false) =>
  new Date(d * 86400000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });

function Deadline() {
  const { post, data } = useStudy();
  const [editing, edit] = useState(false);
  const { deadline } = data.roadmap!;
  return editing ? (
    <form
      className="deadline"
      onSubmit={async (e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("deadline");
        if (await post("deadline", { deadline: value }, "Final date saved"))
          edit(false);
      }}
    >
      <input
        type="date"
        aria-label="Final date"
        name="deadline"
        required
        min={data.today}
        defaultValue={deadline}
      />
      <button className="primary">Save</button>
      <button type="button" onClick={() => edit(false)}>
        Cancel
      </button>
    </form>
  ) : (
    <button className="final-date" onClick={() => edit(true)}>
      <CalendarDays /> Final date · {label(day(deadline), true)}
    </button>
  );
}

function Timeline({ count, total }: { count: number; total: number }) {
  const { data } = useStudy();
  const plan = data.roadmap!;
  const start = day(plan.start),
    today = day(data.today),
    end = day(plan.deadline);
  const span = Math.max(1, today - start, end - start);
  const x = (d: number) => 48 + (628 * (d - start)) / span;
  const y = (n: number) => 206 - 182 * Math.min(1, n / Math.max(1, total));
  const first = y(plan.initial);
  const goal = useRef<SVGPathElement>(null);
  const history = useRef<SVGPathElement>(null);
  const shade = useRef<SVGPathElement>(null);
  const todayDot = useRef<SVGCircleElement>(null);
  const goalDot = useRef<SVGCircleElement>(null);
  const gradient = useId();
  const series = Object.entries({ ...plan.history, [data.today]: count })
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([date]) => day(date) >= start && day(date) <= today);
  const [cursor, inspect] = useState<string>();
  const hovered = series.find(([date]) => date === cursor);
  const coords = [
    first,
    x(end),
    y(total),
    ...series.flatMap(([date, n]) => [x(day(date)), y(n)]),
  ];
  useTween(
    "roadmap.path",
    coords,
    ([origin, endX, endY, ...points]) => {
      let lastX = 48,
        lastY = origin;
      let path = "M48 " + origin;
      for (let i = 0; i < points.length; i += 2) {
        const px = points[i],
          py = points[i + 1],
          mid = (lastX + px) / 2;
        path +=
          " C" + mid + " " + lastY + " " + mid + " " + py + " " + px + " " + py;
        lastX = px;
        lastY = py;
      }
      history.current!.setAttribute("d", path);
      shade.current!.setAttribute("d", path + " V206 H48Z");
      goal.current!.setAttribute(
        "d",
        "M48 " +
          origin +
          " L" +
          endX +
          " " +
          endY +
          (end < today ? " H676" : ""),
      );
      todayDot.current!.setAttribute("cx", String(lastX));
      todayDot.current!.setAttribute("cy", String(lastY));
      goalDot.current!.setAttribute("cx", String(endX));
      goalDot.current!.setAttribute("cy", String(endY));
    },
    800,
    coords.map((_, i) => (i % 2 ? 48 : first)),
  );
  const expected =
    end <= today
      ? total
      : Math.round(
          plan.initial +
            ((total - plan.initial) * (today - start)) / (end - start),
        );
  const delta = count - expected;
  const range = Math.min(4, Math.max(today - start, end - start));
  return (
    <div className="timeline">
      <h2>GS I preparation timeline</h2>
      <div className="between">
        <strong>
          <Figure id="timeline.count" value={count} /> /{" "}
          <Figure id="timeline.total" value={total} /> microthemes
        </strong>
        <Deadline />
      </div>
      <svg
        viewBox="0 0 724 250"
        role="img"
        aria-label={`Notes prepared by day. ${count} completed, target ${total} by ${plan.deadline}`}
        onPointerMove={(e) => {
          const pos =
            ((e.clientX - e.currentTarget.getBoundingClientRect().left) /
              e.currentTarget.getBoundingClientRect().width) *
            724;
          const closest = series.reduce((best, row) =>
            Math.abs(x(day(row[0])) - pos) < Math.abs(x(day(best[0])) - pos)
              ? row
              : best,
          );
          inspect(closest[0]);
        }}
        onPointerLeave={() => inspect(undefined)}
      >
        <defs>
          <linearGradient id={gradient} x2="0" y2="1">
            <stop stopColor="var(--forest)" stopOpacity=".2" />
            <stop offset="1" stopColor="var(--forest)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[...new Set([0, Math.round(total / 2), total])].map((n) => (
          <g key={n}>
            <path d={`M48 ${y(n)}H676`} stroke="var(--line)" />
            <text x="38" y={y(n) + 5} textAnchor="end">
              {n}
            </text>
          </g>
        ))}
        {Array.from(
          { length: range + 1 },
          (_, i) => start + Math.round((span * i) / (range || 1)),
        ).map((d) => (
          <text key={d} x={x(d)} y="237" textAnchor="middle">
            {label(d)}
          </text>
        ))}
        <path ref={shade} fill={`url(#${gradient})`} />
        <path
          ref={goal}
          fill="none"
          stroke="var(--orange)"
          strokeWidth="3"
          strokeDasharray="7 6"
        />
        <path
          ref={history}
          fill="none"
          stroke="var(--forest)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle ref={goalDot} r="6" fill="var(--orange)" />
        <circle ref={todayDot} r="6" fill="var(--forest)" />
        {hovered && (
          <g>
            <path
              d={`M${x(day(hovered[0]))} 24V206`}
              stroke="var(--muted)"
              strokeDasharray="3 4"
            />
            <circle
              cx={x(day(hovered[0]))}
              cy={y(hovered[1])}
              r="6"
              fill="var(--forest)"
            />
          </g>
        )}
      </svg>
      <div className="between">
        <span>
          {hovered
            ? label(day(hovered[0]), true) + " · " + hovered[1] + " prepared"
            : "Notes prepared"}
        </span>
        <span>Target pace</span>
      </div>
      <p>
        {count === total
          ? "All notes prepared"
          : end < today
            ? "Final date passed. Set a new date to update your pace."
            : delta === 0
              ? "On track"
              : Math.abs(delta) +
                " " +
                (Math.abs(delta) === 1 ? "microtheme" : "microthemes") +
                (delta > 0 ? " ahead of target" : " behind target")}
      </p>
      <details>
        <summary>Daily records</summary>
        {series.map(([date, n]) => (
          <div className="between" key={date}>
            <time dateTime={date}>{label(day(date), true)}</time>
            <strong>{n} prepared</strong>
          </div>
        ))}
      </details>
    </div>
  );
}

export function Roadmap({ subject }: { subject?: number }) {
  const { tree, done, data, go } = useStudy();
  const [detail, open] = useState(false);
  const selected = tree.find((t) => t.id === subject);
  const items = tree.flatMap((t) =>
    t.subtopics.flatMap((g) => g.children.map((m) => ({ ...m, topic: t.id }))),
  );
  const scoped = selected
    ? items.filter((m) => m.topic === selected.id)
    : items;
  const count = items.filter((m) => done.has(m.id)).length;
  const remaining = scoped
    .filter((m) => !done.has(m.id))
    .sort((a, b) => b.question_count - a.question_count);
  const completed = scoped.length - remaining.length;
  const left = day(data.roadmap!.deadline) - day(data.today);
  const pace = left > 0 ? Math.ceil((items.length - count) / left) : 0;
  const ms = 750;
  if (!tree.length)
    return (
      <section className="card" aria-busy="true">
        Loading progress…
      </section>
    );
  return (
    <section
      className="card micro-progress"
      aria-label="Microtheme preparation"
    >
      <header className="between">
        <div>
          <small>PRELIMS · GS I</small>
          <h2>Microtheme preparation</h2>
        </div>
        <button className="text-action" onClick={() => open(true)}>
          <ChartSpline /> View progress <ArrowUpRight />
        </button>
      </header>
      <div className="micro-summary">
        <div className="micro-dial">
          <Dial
            id="micro.dial"
            percent={scoped.length ? (100 * completed) / scoped.length : 0}
            ms={ms}
            size={112}
          />
          <strong>
            <Figure
              id="micro.percent"
              value={scoped.length ? (100 * completed) / scoped.length : 0}
              suffix="%"
              ms={ms}
            />
          </strong>
        </div>
        <div>
          <b>{selected?.name ?? "All subjects"}</b>
          <strong>
            <Figure id="micro.done" value={completed} ms={ms} />{" "}
            <span>
              / <Figure id="micro.total" value={scoped.length} ms={ms} />
            </span>
          </strong>
          Notes prepared
        </div>
      </div>
      {remaining.length ? (
        <div className="micro-list">
          <h3>
            {remaining[0].question_count
              ? "Most asked without notes"
              : "Next microthemes"}
          </h3>
          {remaining.slice(0, 3).map((m, i) => (
            <button
              key={m.id}
              title={m.name}
              onClick={() =>
                go("Practice", {
                  paperKey: "prelims_gs",
                  topic_id: m.topic,
                  subtopic_id: m.id,
                  notes: true,
                })
              }
            >
              <span>{i + 1}</span>
              <b>{m.name}</b>
              <small>
                <Figure
                  id={"micro.pyq." + i}
                  value={m.question_count}
                  ms={ms}
                />{" "}
                {m.question_count === 1 ? "PYQ" : "PYQs"}
              </small>
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <p>
          <CheckCircle2 />{" "}
          {scoped.length ? "All notes prepared" : "No microthemes here yet"}
        </p>
      )}
      <footer className="between">
        <span>
          {count === items.length ? (
            "GS I complete"
          ) : left < 0 ? (
            "GS I · Final date passed"
          ) : left === 0 ? (
            "GS I · Due today"
          ) : (
            <>
              GS I · <Figure id="micro.days" value={left} />{" "}
              {left === 1 ? "day" : "days"} left ·{" "}
              <Figure id="micro.pace" value={pace} /> per day
            </>
          )}
        </span>
        <Deadline />
      </footer>
      {detail && (
        <Modal wide close={() => open(false)}>
          <Timeline count={count} total={items.length} />
        </Modal>
      )}
    </section>
  );
}
