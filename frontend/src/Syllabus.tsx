import { useState } from "react";
import { ChevronDown, NotebookPen } from "lucide-react";
import { Preparation } from "./api";
import { Meter, Subject, duration, pct, useStudy } from "./study";
import "./Syllabus.css";

const legend = [
  "Unrated",
  "Confidence 0-1",
  "Confidence 2-3",
  "Confidence 4-5",
];
function status(row?: Preparation) {
  const score = row?.confidence;
  return score == null ? 0 : 1 + Math.floor(score / 2);
}

export function NotesCheck({ id }: { id: number }) {
  const { stages, toggle } = useStudy();
  const entry = stages[id];
  return (
    <div className="notes-check">
      <button
        aria-pressed={!!entry?.notes}
        onClick={() => toggle(id, { stage: "notes", completed: !entry?.notes })}
      >
        <NotebookPen size={16} />
        {entry?.notes ? "Notes prepared ✓" : "Mark notes prepared"}
      </button>
    </div>
  );
}

export function Syllabus() {
  const { csat, tree, data, stages, done, auth, login, go, toggle, target } =
    useStudy();
  const [open, setOpen] = useState(target.topic_id);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const all = tree.flatMap((t) => t.subtopics.flatMap((g) => g.children));
  const prepared = all.filter((m) => done.has(m.id)).length;
  const rated = all.filter((m) => stages[m.id]?.confidence != null).length;
  const total = tree[0]?.prelims_total ?? 0;
  const share = (n: number) =>
    `(${(total ? (100 * n) / total : 0).toFixed(2)}%)`;
  const cutoff = all.map((m) => m.question_count).sort((a, b) => b - a)[
    Math.max(0, Math.ceil(all.length / 4) - 1)
  ];
  const weak = new Set(data.weak_topics.map((m) => m.id));
  const searching = !!term || filter !== "All";
  const matches = tree
    .map((t) => {
      const groups = t.subtopics
        .map((g) => ({
          ...g,
          visible: g.children.filter((m) => {
            if (
              ![t.name, g.name, m.name].join(" ").toLowerCase().includes(term)
            )
              return false;
            if (legend.includes(filter))
              return legend[status(stages[m.id])] === filter;
            switch (filter) {
              case "Notes pending":
                return !stages[m.id]?.notes;
              case "Never practised":
                return !stages[m.id]?.practised;
              case "High weightage":
                return (
                  !done.has(m.id) &&
                  m.question_count >= cutoff &&
                  m.question_count > 0
                );
              case "Frequent mistakes":
                return weak.has(m.id);
              case "Notes prepared":
                return done.has(m.id);
              default:
                return true;
            }
          }),
        }))
        .filter((g) => g.visible.length);
      return { ...t, groups };
    })
    .filter((t) => t.groups.length)
    .sort(
      (a, b) =>
        Number(b.id === target.topic_id) - Number(a.id === target.topic_id),
    );
  return (
    <div className="stack tracker">
      <section className="track-head">
        <div className="between">
          <h1>My syllabus</h1>
          <strong>{pct(prepared, all.length)} notes prepared</strong>
        </div>
        <Meter
          id="syllabus.meter"
          value={(100 * prepared) / (all.length || 1)}
        />
        <div className="track-counts">
          {[
            [all.length, "Microthemes"],
            [prepared, "Notes prepared"],
            [all.length - prepared, "Notes pending"],
            [rated, "Confidence rated"],
          ].map(([n, title]) => (
            <div key={title}>
              <b>{n}</b>
              <span>{title}</span>
            </div>
          ))}
        </div>
        {!auth && (
          <button onClick={login}>Sign in to track your preparation →</button>
        )}
      </section>
      <small>
        Percentages in brackets show the share of all {total.toLocaleString()}{" "}
        {csat ? "CSAT" : "Prelims GS"} questions across all years.
      </small>
      <div className="track-tools">
        <input
          type="search"
          aria-label="Search syllabus"
          placeholder="Search subjects, topics or microthemes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Preparation filter"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setOpen(undefined);
          }}
        >
          {[
            "All",
            "Notes pending",
            "Never practised",
            "High weightage",
            "Frequent mistakes",
            "Notes prepared",
            ...legend,
          ].map((f) => (
            <option key={f} value={f}>
              {f === "All" ? "All microthemes" : f}
            </option>
          ))}
        </select>
      </div>
      {filter === "High weightage" && (
        <small>
          Microthemes without prepared notes in the top quarter by PYQ count,
          including ties ({cutoff}+ questions).
        </small>
      )}
      {filter === "Frequent mistakes" && (
        <small>
          Below 60% accuracy across at least five distinct scored questions.
        </small>
      )}
      <div className="between track-key">
        <b>Choose a square to practise</b>
        <div className="row">
          {legend.map((label, i) => (
            <span key={i}>
              <i data-level={i} />
              {label}
            </span>
          ))}
        </div>
      </div>
      {!matches.length && (
        <section className="card">
          No matching microthemes.{" "}
          <button
            onClick={() => {
              setFilter("All");
              setSearch("");
            }}
          >
            Clear filters
          </button>
        </section>
      )}
      {matches.map((t) => {
        const micro = t.subtopics.flatMap((g) => g.children);
        const covered = micro.filter((m) => done.has(m.id)).length;
        const dest = { topic_id: t.id };
        const stats = data.subjects[t.id];
        const expanded = open === t.id;
        return (
          <section key={t.id} className="card syllabus track-subject">
            <button
              className="track-title"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? undefined : t.id)}
            >
              <Subject id={t.id} />
              <span>
                <b>
                  {t.name} {share(t.question_count)}
                </b>
                <small>{t.question_count} PYQs</small>
              </span>
              <span>
                <small>
                  {covered}/{micro.length} notes prepared ·{" "}
                  {pct(covered, micro.length)}
                </small>
                <Meter
                  id={"subject.meter." + t.id}
                  value={(100 * covered) / micro.length}
                />
              </span>
              <ChevronDown />
            </button>
            <div className="track-map">
              {t.groups.map((g) =>
                g.visible.map((m) => {
                  const level = status(stages[m.id]);
                  const hint = [
                    g.name,
                    m.name,
                    m.question_count + " PYQs",
                    legend[level],
                  ].join(" · ");
                  return (
                    <button
                      key={m.id}
                      data-level={level}
                      title={hint}
                      aria-label={hint}
                      onClick={() =>
                        go("Practice", { ...dest, subtopic_id: m.id })
                      }
                    />
                  );
                }),
              )}
            </div>
            {expanded && (
              <>
                <div className="between track-actions">
                  <small>
                    {duration(stats?.seconds || 0)} studied · Accuracy{" "}
                    {stats?.scored ? pct(stats.right, stats.scored) : "—"}
                  </small>
                  <div className="row">
                    <button
                      className="primary"
                      onClick={() => go("Practice", dest)}
                    >
                      Practice
                    </button>
                  </div>
                </div>
                {t.groups.map((g) => {
                  const sub = { ...dest, subtopic_id: g.id };
                  return (
                    <details key={g.id} open={searching}>
                      <summary>
                        {g.name} {share(g.question_count)}{" "}
                        <small>
                          {g.children.filter((m) => done.has(m.id)).length}/
                          {g.children.length} notes prepared
                        </small>
                      </summary>
                      <div className="row">
                        <button onClick={() => go("Practice", sub)}>
                          {g.question_count} PYQs →
                        </button>
                      </div>
                      {g.visible.map((m) => {
                        const row = stages[m.id];
                        const target = { ...dest, subtopic_id: m.id };
                        return (
                          <div className="track-item" key={m.id}>
                            <div className="between">
                              <b>
                                {m.name} {share(m.question_count)}
                              </b>
                              <div className="row">
                                <button onClick={() => go("Practice", target)}>
                                  {m.question_count} PYQs →
                                </button>
                              </div>
                            </div>
                            <div className="track-checks">
                              <label>
                                <input
                                  type="checkbox"
                                  aria-label={m.name + " Notes prepared"}
                                  checked={!!row?.notes}
                                  onChange={(e) =>
                                    toggle(m.id, {
                                      stage: "notes",
                                      completed: e.target.checked,
                                    })
                                  }
                                />
                                Notes prepared
                              </label>
                              <label className="confidence-choice">
                                Confidence
                                <select
                                  aria-label={"Confidence for " + m.name}
                                  value={row?.confidence ?? ""}
                                  onChange={(e) =>
                                    toggle(m.id, {
                                      confidence:
                                        e.target.value === ""
                                          ? null
                                          : Number(e.target.value),
                                    })
                                  }
                                >
                                  <option value="">Unrated</option>
                                  {[0, 1, 2, 3, 4, 5].map((n) => (
                                    <option key={n} value={n}>
                                      {n} / 5
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </details>
                  );
                })}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
