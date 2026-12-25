import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { request } from "./api";
import { Modal, useStudy } from "./study";
import "./ExamStats.css";
import { Bar, Figure, Ring } from "./Motion";
import { usePanel, useReorder } from "./navigation";

type Count = { year: number; group: number; count: number };
const countsByPaper = new Map<boolean, Count[]>();
export async function prepareCounts(csat: boolean, signal: AbortSignal) {
  const counts =
    countsByPaper.get(csat) ??
    (await request<Count[]>(
      "/api/syllabus/prelims-counts" + (csat ? "?paper=csat" : ""),
      { signal },
    ));
  if (!signal.aborted) countsByPaper.set(csat, counts);
  return counts;
}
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

export function ExamStats({
  onSubject,
}: {
  onSubject?: (id?: number) => void;
}) {
  const [expanded, expand] = useState(false);
  const { tree, go, csat } = useStudy();
  const [data, setData] = useState(() => countsByPaper.get(csat));
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState("all");
  const [selected, select] = useState<number>();
  const [highlight, setHighlight] = useState<number>();

  const order = [selected, period, tree.length, data?.length].join("|");
  const list = useReorder<HTMLDivElement>(order);
  const panel = usePanel<HTMLElement>(order);
  useEffect(() => {
    const controller = new AbortController();
    prepareCounts(csat, controller.signal)
      .then((counts) => {
        if (!controller.signal.aborted) setData(counts);
      })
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
  if (!data || !tree.length)
    return <section className="card">Loading Prelims statistics…</section>;
  if (!data.length)
    return (
      <section className="card">
        No tagged {csat ? "GS II (CSAT)" : "GS I"} questions yet.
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
  const slices = ranked.map((item, i) => {
    const share = (100 * item.n) / total;
    return {
      ...item,
      share,
      color: palette[i] || `hsl(${i * 137.5} 46% 46%)`,
    };
  });
  const current = slices.find((s) => s.id === highlight);
  function choose(id?: number) {
    setHighlight(undefined);
    select(id);
    onSubject?.(id);
  }

  return (
    <section
      className="card exam"
      ref={panel}
      data-panel="distribution"
      aria-label={
        csat ? "Prelims GS II (CSAT) distribution" : "Prelims GS I distribution"
      }
    >
      <header>
        <div>
          <small>{csat ? "PRELIMS · GS II (CSAT)" : "PRELIMS · GS I"}</small>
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
            All years · {years.length > 1 ? years[years.length - 1] + "–" : ""}
            {latest}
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
            <Ring
              id="exam.ring"
              slices={slices}
              active={current && slices.indexOf(current)}
              highlight={(i) =>
                setHighlight(i == null ? undefined : slices[i].id)
              }
              choose={(i) =>
                subject ? setHighlight(slices[i].id) : choose(slices[i].id)
              }
            />
            <div>
              <span>
                {current?.name ||
                  (subject ? "In this subject" : "All subjects")}
              </span>
              <strong>
                {current ? (
                  <Figure
                    id="exam.highlight"
                    value={current.share}
                    suffix="%"
                    digits={1}
                    ms={300}
                  />
                ) : (
                  <Figure id="exam.total" value={total} />
                )}
              </strong>
              <span>{current ? current.n + " of " + total : "questions"}</span>
            </div>
          </div>
          <div className="exam-list" ref={list} key={selected ?? "all"}>
            {(onSubject ? slices.slice(0, 5) : slices).map((s) => (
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
                <span className="exam-count">
                  <Figure
                    id={"exam.count." + selected + "." + s.id}
                    value={s.n}
                  />
                </span>
                <strong>
                  <Figure
                    id={"exam.share." + selected + "." + s.id}
                    value={s.share}
                    digits={1}
                    suffix="%"
                  />
                </strong>
                {!subject && <ChevronRight aria-hidden="true" />}
                <b>
                  <Bar
                    id={"exam.bar." + selected + "." + s.id}
                    color={s.color}
                    value={s.share}
                  />
                </b>
              </button>
            ))}
          </div>
        </div>
      )}
      {onSubject && slices.length > 5 && (
        <button className="text-action exam-more" onClick={() => expand(true)}>
          View all {slices.length} {subject ? "subtopics" : "subjects"}{" "}
          <ChevronRight />
        </button>
      )}
      {expanded && (
        <Modal close={() => expand(false)}>
          <h2>{subject?.name ?? "All subjects"}</h2>
          <div className="exam-list">
            {slices.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  expand(false);
                  if (subject)
                    go("Practice", { topic_id: subject.id, subtopic_id: s.id });
                  else choose(s.id);
                }}
              >
                <i style={{ background: s.color }} />
                <span>{s.name}</span>
                <span className="exam-count">
                  {s.n.toLocaleString("en-IN")}
                </span>
                <strong>{s.share.toFixed(1)}%</strong>
                <ChevronRight aria-hidden="true" />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}
