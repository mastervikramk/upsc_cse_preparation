import { useId, useLayoutEffect, useRef, useState } from "react";
import { Bar, Figure, useTween } from "./Motion";
import { useResource } from "./Visuals";
import { duration, dateLabel, useStudy } from "./study";
import { useIndicator } from "./navigation";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

type ActivityDay = {
  day: string;
  seconds: number;
  sessions: number;
  tasks: number;
};
export type Series = { days: ActivityDay[]; total: number; previous: number };
export function useSeries(range: number) {
  const { data } = useStudy();
  return useResource<Series>(
    "/api/study/activity-series?days=" + range,
    data.server_time,
  );
}
function ActivityLine({
  rows,
  max,
  cursor,
}: {
  rows: ActivityDay[];
  max: number;
  cursor: number;
}) {
  const guide = useRef<HTMLSpanElement>(null);
  const latest = useRef<number[]>([]);
  function position(values: number[]) {
    latest.current = values;
    if (guide.current) guide.current.style.bottom = (values[cursor] ?? 0) + "%";
  }
  useLayoutEffect(() => position(latest.current), [cursor]);
  const fillId = useId();
  const line = useRef<SVGPathElement>(null);
  const area = useRef<SVGPathElement>(null);
  useTween(
    "activity.curve",
    rows.map((d) => (100 * d.seconds) / max),
    (heights) => {
      const path = heights
        .map((h, i) => (i ? "L" : "M") + (i + 0.5) + " " + (100 - h))
        .join(" ");
      position(heights);
      line.current!.setAttribute("d", path);
      area.current!.setAttribute("d", path + " V100 H.5 Z");
    },
  );
  return (
    <>
      <span
        className="guide"
        style={{ left: (100 * (cursor + 0.5)) / rows.length + "%" }}
        ref={guide}
      />
      <svg
        className="activity-line"
        aria-hidden="true"
        viewBox={"0 0 " + rows.length + " 100"}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".28" />
            <stop offset="100%" stopColor="currentColor" stopOpacity=".03" />
          </linearGradient>
        </defs>
        <path ref={area} fill={"url(#" + fillId + ")"} />
        <path
          ref={line}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </>
  );
}

export function ActivityChart({
  range,
  change,
  series,
}: {
  range: number;
  change: (n: number) => void;
  series: ReturnType<typeof useSeries>;
}) {
  const { data } = useStudy();
  const { value, pending, error, retry } = series;
  const [active, choose] = useState<string>();
  const [hover, preview] = useState<string>();
  const scope = useIndicator<HTMLDivElement>(range);
  const dateTick = (d: string) =>
    dateLabel(d, { day: "numeric", month: "short" });
  const goal = data.profile.goal * 60;
  const rows = value?.days || [];
  const peak = Math.max(goal, ...rows.map((r) => r.seconds), 1);
  const max = Math.max(600, Math.ceil((peak * 1.15) / 600) * 600);
  const day =
    rows.find((row) => row.day === (hover || active)) ?? rows[rows.length - 1];
  const diff = value?.previous
    ? Math.round((100 * (value.total - value.previous)) / value.previous)
    : null;
  const compact = rows.length > 7;
  const line = rows.length > 30;
  return (
    <section
      className="card rhythm"
      aria-label="Study activity"
      aria-busy={pending}
    >
      <div className="section-head">
        <h2>Study activity</h2>
        <div
          ref={scope}
          className="mini-tabs"
          role="group"
          aria-label="Activity range"
        >
          {[7, 30, 90].map((n) => (
            <button
              key={n}
              aria-pressed={range === n}
              onClick={() => {
                choose(undefined);
                change(n);
              }}
            >
              {n}d
            </button>
          ))}
        </div>
      </div>
      {error && <button onClick={retry}>Activity unavailable · Retry</button>}
      {value && day && !error ? (
        <>
          <div className="chart-number">
            <strong>
              <Figure
                id="activity.sum"
                value={value.total}
                format={(n) => duration(Math.round(n))}
              />
            </strong>
            {diff !== null && (
              <span
                title={"Compared with previous " + rows.length + " days"}
                data-down={diff < 0}
              >
                {diff >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
                <Figure id="activity.diff" value={Math.abs(diff)} suffix="%" />
              </span>
            )}
            <small>All papers</small>
          </div>
          <div className="plot">
            <div className="scale">
              {[1, 0.5, 0].map((n) => (
                <span key={n}>{Math.round((max * n) / 60)}m</span>
              ))}
            </div>
            <div
              className="plot-window"
              onMouseLeave={() => preview(undefined)}
            >
              <div className="bars" data-compact={compact} data-line={line}>
                {line && (
                  <ActivityLine
                    rows={rows}
                    max={max}
                    cursor={rows.indexOf(day)}
                  />
                )}
                <div
                  className="goal-line"
                  style={{ bottom: (goal * 100) / max + "%" }}
                >
                  <span>Goal</span>
                </div>
                {rows.map((row, i) => {
                  const tip = row.day === hover;
                  const caption = dateLabel(row.day, { weekday: "short" });
                  return (
                    <button
                      key={row.day}
                      className="bar-day"
                      tabIndex={row.day === (active || data.today) ? 0 : -1}
                      aria-label={
                        dateLabel(row.day) +
                        ", " +
                        duration(row.seconds) +
                        ", " +
                        row.tasks +
                        " tasks"
                      }
                      aria-pressed={day.day === row.day}
                      data-day={row.day}
                      data-today={data.today === row.day}
                      onClick={() => choose(row.day)}
                      onMouseEnter={() => preview(row.day)}
                      onFocus={() => preview(row.day)}
                      onBlur={() => preview(undefined)}
                      onKeyDown={(e) => {
                        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                          e.preventDefault();
                          const next =
                            e.key === "ArrowLeft"
                              ? e.currentTarget.previousElementSibling
                              : e.currentTarget.nextElementSibling;
                          if (
                            next instanceof HTMLButtonElement &&
                            next.classList.contains("bar-day")
                          ) {
                            next.focus();
                            choose(next.dataset.day);
                          }
                        }
                      }}
                    >
                      {!line && (
                        <span className="bar-track">
                          <Bar
                            id={"activity." + row.day}
                            value={(100 * row.seconds) / max}
                            vertical
                          />
                        </span>
                      )}
                      {!compact && <small>{caption}</small>}
                      {tip && (
                        <span
                          className="plot-tip"
                          data-edge={
                            i < rows.length * 0.1
                              ? "left"
                              : i >= rows.length * 0.9
                                ? "right"
                                : ""
                          }
                        >
                          {duration(row.seconds)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {compact && (
                  <div className="activity-axis">
                    {[0, 0.25, 0.5, 0.75, 1].map((n) => (
                      <span key={n}>
                        {dateTick(rows[Math.round(n * (rows.length - 1))].day)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="chart-caption">
            <b>
              {dateLabel(day.day)} · {duration(day.seconds)}
            </b>
            <span>
              {day.sessions} {day.sessions === 1 ? "session" : "sessions"} ·{" "}
              {day.tasks} {day.tasks === 1 ? "task" : "tasks"}
            </span>
          </div>
        </>
      ) : (
        !error && (
          <div
            className="loading-block"
            role="status"
            aria-label="Loading activity"
          />
        )
      )}
    </section>
  );
}

export function Heatmap() {
  const { value, error, retry } = useSeries(90);
  const { data } = useStudy();
  const [selected, set] = useState<string>();
  const active =
    value?.days.find((d) => d.day === selected) ||
    value?.days[value.days.length - 1];
  const activeDays = value?.days.filter((d) => d.seconds > 0).length || 0;
  return (
    <section className="card history-heat">
      <div className="section-head">
        <h2>Consistency</h2>
        <small>Last 90 days · All papers</small>
      </div>
      {error ? (
        <button onClick={retry}>Retry</button>
      ) : !value ? (
        <div className="loading-block" />
      ) : (
        <>
          <div className="heat-grid">
            {value.days.map((row, i) => (
              <button
                key={row.day}
                tabIndex={row.day === active?.day ? 0 : -1}
                onFocus={() => set(row.day)}
                onClick={() => set(row.day)}
                onMouseEnter={() => set(row.day)}
                onKeyDown={(event) => {
                  const step: Record<string, number> = {
                    ArrowLeft: -7,
                    ArrowRight: 7,
                    ArrowDown: 1,
                    ArrowUp: -1,
                  };
                  const offset = step[event.key];
                  if (offset) {
                    event.preventDefault();
                    const button =
                      event.currentTarget.parentElement?.children[i + offset];
                    if (button instanceof HTMLButtonElement) button.focus();
                  }
                }}
                aria-label={dateLabel(row.day) + ", " + duration(row.seconds)}
                title={dateLabel(row.day) + " · " + duration(row.seconds)}
                style={{
                  gridRow:
                    i === 0
                      ? ((new Date(row.day).getUTCDay() + 6) % 7) + 1
                      : undefined,
                }}
                data-level={Math.min(
                  4,
                  Math.ceil((4 * row.seconds) / (60 * data.profile.goal)),
                )}
              />
            ))}
          </div>
          <div className="section-head">
            <small>
              {active &&
                dateLabel(active.day) + " · " + duration(active.seconds)}
            </small>
            <small>
              {activeDays} active {activeDays === 1 ? "day" : "days"}
            </small>
          </div>
        </>
      )}
    </section>
  );
}
