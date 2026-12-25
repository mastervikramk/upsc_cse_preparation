import { Bar, Figure, useChartSlots } from "./Motion";
import { useState } from "react";
import { useStudy, add, dateLabel, pct } from "./study";

export function Trends() {
  const { data } = useStudy();
  const [period, setPeriod] = useState("7");
  const [active, setActive] = useState<number>();
  const start =
    period === "all"
      ? data.daily.find((d) => d.questions)?.day || data.today
      : add(data.today, 1 - Number(period));
  const days =
    1 + Math.round((Date.parse(data.today) - Date.parse(start)) / 86400000);
  const count = Math.min(10, days);
  const bins = Array.from({ length: count }, (_, i) => {
    const first = add(start, Math.floor((days * i) / count));
    const last = add(start, Math.floor((days * (i + 1)) / count) - 1);
    const rows = data.daily.filter((d) => d.day >= first && d.day <= last);
    const sum = (key: "questions" | "right" | "scored") =>
      rows.reduce((s, d) => s + d[key], 0);
    return {
      first,
      last,
      questions: sum("questions"),
      right: sum("right"),
      scored: sum("scored"),
    };
  });
  const slots = useChartSlots(bins);
  const index =
    active ?? bins.reduce((last, b, i) => (b.questions ? i : last), 0);
  const point = bins[index] || bins[0];
  const max = Math.max(...bins.map((b) => b.questions), 1);
  return (
    <section className="card trends">
      <div className="between">
        <h2>Practice trends</h2>
        <select
          aria-label="Trend period"
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value);
            setActive(undefined);
          }}
        >
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="all">All time</option>
        </select>
      </div>
      <p>
        {point.first}
        {point.first !== point.last ? " – " + point.last : ""} ·{" "}
        <Figure
          id="trend.count"
          value={point.questions}
          ms={active == null ? 550 : 300}
        />{" "}
        questions ·{" "}
        {point.scored ? (
          <Figure
            id="trend.accuracy"
            value={(100 * point.right) / point.scored}
            suffix="% accuracy"
            ms={active == null ? 550 : 300}
          />
        ) : (
          "No scored attempts"
        )}
      </p>
      <div className="trend-grid">
        {["Questions attempted", "Accuracy"].map((label, chart) => (
          <div key={label}>
            <b>{label}</b>
            <div className="trend-bars">
              {slots.map((b, i) => {
                const value = chart
                  ? b.scored
                    ? (100 * b.right) / b.scored
                    : 0
                  : (100 * b.questions) / max;
                const caption = chart
                  ? pct(b.right, b.scored)
                  : String(b.questions);
                return (
                  <button
                    key={i}
                    aria-hidden={i >= count}
                    inert={i >= count}
                    data-empty={!(chart ? b.scored : b.questions)}
                    aria-label={
                      label + " " + b.first + " to " + b.last + " " + caption
                    }
                    aria-pressed={i === index}
                    onClick={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onMouseEnter={() => setActive(i)}
                  >
                    <Bar
                      id={"trend." + chart + "." + i}
                      vertical
                      value={i < count ? value : 0}
                    />
                  </button>
                );
              })}
            </div>
            <div className="between">
              <small>{dateLabel(start)}</small>
              <small>{dateLabel(data.today)}</small>
            </div>
          </div>
        ))}
      </div>
      <small>
        Each question counts once per day. Trend accuracy includes all scored
        attempts, including retries.
      </small>
    </section>
  );
}
