import { useState } from "react";
import { useStudy } from "./study";
import "./Roadmap.css";

const day = (s: string) => Date.parse(s) / 86400000;
const label = (d: number) =>
  new Date(d * 86400000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export function Roadmap() {
  const { data, tree, done, auth, login, post } = useStudy();
  const [editing, edit] = useState(false);
  const plan = data.roadmap;
  const items = tree.flatMap((t) => t.subtopics.flatMap((g) => g.children));
  const total = items.length,
    count = items.filter((m) => done.has(m.id)).length;
  const today = day(data.today),
    start = plan ? day(plan.start) : today;
  const deadline = plan?.deadline ?? "2027-05-25";
  const end = day(deadline),
    left = end - today,
    initial = plan?.initial ?? count;
  const span = Math.max(1, today - start, end - start);
  const x = (d: number) => 40 + (350 * (d - start)) / span;
  const y = (n: number) => 154 - (132 * n) / (total || 1);
  const expected =
    end <= today
      ? total
      : Math.round(
          initial + ((total - initial) * (today - start)) / (end - start),
        );
  const delta = count - expected;

  let path = `M40 ${y(initial)}`;
  for (const [date, n] of Object.entries(plan?.history ?? {}).sort()) {
    const d = day(date);
    path += ` H${x(Math.max(start, d - 1))} L${x(d)} ${y(n)}`;
  }
  path += ` H${x(today)} V${y(count)}`;
  const ticks = [...new Set([0, Math.round(total / 2), total])];
  return (
    <aside className="road">
      <div className="between">
        <b>
          {count} / {total} microthemes
        </b>
        {editing ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const date = new FormData(e.currentTarget).get("deadline");
              if (
                await post("deadline", { deadline: date }, "Final date saved")
              )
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
            <button className="date-action">Save</button>
            <button
              type="button"
              className="date-action"
              onClick={() => edit(false)}
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            className="date-action"
            onClick={() => (auth ? edit(true) : login())}
          >
            Final date &middot; {label(end)}{" "}
            {new Date(end * 86400000).getUTCFullYear()} &#9998;
          </button>
        )}
      </div>
      <svg
        viewBox="0 0 420 185"
        role="img"
        aria-label={`Notes prepared by day. ${count} completed, target ${total} by ${deadline}`}
      >
        {ticks.map((n) => (
          <g key={n}>
            <path d={`M40 ${y(n)}H390`} stroke="#ffffff38" />
            <text x="32" y={y(n) + 4} textAnchor="end">
              {n}
            </text>
          </g>
        ))}
        <path
          d={`M40 ${y(initial)} L${x(end)} ${y(total)} H390`}
          stroke="#ffac70"
          strokeWidth="2.5"
          strokeDasharray="6 5"
          fill="none"
        />
        <path
          d={`M${x(today)} 22V154`}
          stroke="#ffffff70"
          strokeDasharray="2 4"
        />
        <path d={path} fill="none" stroke="#87ebba" strokeWidth="3" />
        <circle cx={x(today)} cy={y(count)} r="5" fill="#87ebba">
          <title>Today &middot; {count} prepared</title>
        </circle>
        <circle cx={x(end)} cy={y(total)} r="4" fill="#ffac70" />
        {Array.from(
          { length: Math.min(5, span + 1) },
          (_, i) => start + Math.round((span * i) / Math.min(4, span)),
        ).map((d) => (
          <text key={d} x={x(d)} y="177" textAnchor="middle">
            {label(d)}
          </text>
        ))}
      </svg>
      <div className="between">
        <span style={{ color: "#87ebba" }}>Notes prepared</span>
        <span style={{ color: "#ffac70" }}>Target pace</span>
      </div>
      <footer>
        {!auth
          ? "Sign in to set your final date and track progress."
          : count === total
            ? "Syllabus complete"
            : left < 0
              ? "Deadline passed. Choose a new final date."
              : left === 0
                ? `${total - count} remaining today`
                : `${delta === 0 ? "On track" : Math.abs(delta) + (delta > 0 ? " ahead" : " behind")} | ${left} days left | ${Math.ceil((total - count) / left)} per day`}
      </footer>
    </aside>
  );
}
