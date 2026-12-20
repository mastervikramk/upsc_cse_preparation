import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { request } from "./api";
import { useStudy } from "./study";
import "./ExamStats.css";

type Count = { year: number; group: number; count: number };
const palette = [
  "#246351",
  "#f36a28",
  "#6086b5",
  "#e5a22c",
  "#90689d",
  "#d66775",
  "#61a69d",
  "#9b6444",
  "#929f44",
  "#454568",
];

export function ExamStats() {
  const { tree, go, csat } = useStudy();
  const [data, setData] = useState<Count[]>();
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState("all");
  const [selected, select] = useState<number>();
  const [highlight, setHighlight] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    request<Count[]>(
      "/api/syllabus/prelims-counts" + (csat ? "?paper=csat" : ""),
      {
        signal: controller.signal,
      },
    )
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed)
    return (
      <section className="card">
        Couldn’t load Prelims statistics. Refresh to try again.
      </section>
    );
  if (!data)
    return <section className="card">Loading Prelims statistics…</section>;
  if (!data.length)
    return (
      <section className="card">
        No tagged {csat ? "CSAT" : "Prelims GS"} questions yet.
      </section>
    );

  const years = [...new Set(data.map((d) => d.year))].sort((a, b) => b - a);
  const latest = years[0];
  const counts = new Map<number, number>();
  for (const { year, group, count } of data) {
    if (
      period === "all" ||
      (period === "recent"
        ? year >= latest - 4
        : period === "modern"
          ? year >= 2011
          : year === Number(period))
    ) {
      counts.set(group, (counts.get(group) || 0) + count);
    }
  }
  const subject = tree.find((t) => t.id === selected);
  const items = subject
    ? subject.subtopics.map((g) => ({ ...g, n: counts.get(g.id) || 0 }))
    : tree.map((t) => ({
        ...t,
        n: t.subtopics.reduce((sum, g) => sum + (counts.get(g.id) || 0), 0),
      }));
  const ranked = items.filter((i) => i.n).sort((a, b) => b.n - a.n);
  const total = ranked.reduce((sum, i) => sum + i.n, 0);
  let offset = 0;
  const slices = ranked.map((item, i) => {
    const share = (100 * item.n) / total;
    const slice = {
      ...item,
      offset,
      share,
      label: share.toFixed(1) + "%",
      color: palette[i] || `hsl(${i * 137.5} 46% 46%)`,
    };
    offset += share;
    return slice;
  });
  const current = slices.find((s) => s.id === highlight);
  function choose(id?: number) {
    setHighlight(undefined);
    select(id);
  }

  return (
    <section
      className="card exam"
      aria-label={csat ? "CSAT distribution" : "Prelims GS distribution"}
    >
      <header>
        <div>
          <small>
            {csat ? "CSAT · GENERAL STUDIES II" : "PRELIMS · GENERAL STUDIES"}
          </small>
          <h2>{subject ? subject.name : "Question share by subject"}</h2>
        </div>
        <select
          aria-label="Exam years"
          value={period}
          onChange={(e) => {
            setPeriod(e.target.value);
            setHighlight(undefined);
          }}
        >
          <option value="all">
            All years · {years[years.length - 1]}–{latest}
          </option>
          {!csat && latest >= 2011 && (
            <option value="modern">2011–{latest}</option>
          )}
          <option value="recent">
            Last 5 years · {latest - 4}–{latest}
          </option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </header>
      {subject ? (
        <div className="between">
          <button className="exam-back" onClick={() => choose()}>
            <ArrowLeft size={16} /> All subjects
          </button>
          <div className="row">
            <button onClick={() => go("Syllabus", { topic_id: subject.id })}>
              View syllabus
            </button>
            <button
              className="primary"
              onClick={() => go("Practice", { topic_id: subject.id })}
            >
              Start studying
            </button>
          </div>
        </div>
      ) : (
        <p>Select a subject to see how its questions break down by subtopic.</p>
      )}
      {!total ? (
        <p>No questions in this period. Try another year.</p>
      ) : (
        <div className="exam-grid">
          <div className="exam-wheel">
            <svg viewBox="0 0 240 240" aria-hidden="true">
              {slices.map((s) => (
                <circle
                  key={s.id}
                  cx="120"
                  cy="120"
                  r="94"
                  fill="none"
                  transform="rotate(-90 120 120)"
                  pathLength="100"
                  stroke={s.color}
                  strokeWidth={current === s ? 43 : 36}
                  strokeDasharray={`${s.share - (slices.length === 1 ? 0 : Math.min(0.32, s.share / 6))} 100`}
                  strokeDashoffset={-s.offset}
                  opacity={!current || current === s ? 1 : 0.48}
                  onMouseEnter={() => setHighlight(s.id)}
                  onMouseLeave={() => setHighlight(undefined)}
                  onClick={() => (subject ? setHighlight(s.id) : choose(s.id))}
                />
              ))}
            </svg>
            <div>
              <span>
                {current?.name ||
                  (subject ? "In this subject" : "All subjects")}
              </span>
              <strong>{current?.label || total.toLocaleString("en-IN")}</strong>
              <span>{current ? current.n + " of " + total : "questions"}</span>
            </div>
          </div>
          <div className="exam-list" key={selected ?? "all"}>
            {slices.map((s) => (
              <button
                key={s.id}
                className={current === s ? "lit" : ""}
                onMouseEnter={() => setHighlight(s.id)}
                onMouseLeave={() => setHighlight(undefined)}
                onFocus={() => setHighlight(s.id)}
                onBlur={() => setHighlight(undefined)}
                onClick={() => (subject ? setHighlight(s.id) : choose(s.id))}
              >
                <i style={{ background: s.color }} />
                <span>{s.name}</span>
                <span className="exam-count">{s.n}</span>
                <strong>{s.label}</strong>
                {!subject && <ChevronRight aria-hidden="true" />}
                <b>
                  <em style={{ background: s.color, width: s.share + "%" }} />
                </b>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
