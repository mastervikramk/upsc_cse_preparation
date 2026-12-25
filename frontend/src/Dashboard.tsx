import { ArrowRight, ChevronDown } from "lucide-react";
import { Figure } from "./Motion";
import { SessionHistory } from "./Agenda";
import { Trends } from "./StudyCurve";
import { useStudy, duration, pct, Subject, Meter } from "./study";
import "./Progress.css";
export function RevisionPicks() {
  const { tree, stages, data, go } = useStudy();
  const weak = new Set(data.weak_topics.map((item) => item.id));
  const picks = tree
    .flatMap((subject) =>
      subject.subtopics.flatMap((group) =>
        group.children.flatMap((m) => {
          const score = stages[m.id]?.confidence;
          if (score == null || !m.question_count) return [];
          const stats = data.breakdown[m.id];
          const reason = weak.has(m.id)
            ? `${stats.right} of ${stats.scored} correct`
            : score <= 2
              ? "Low confidence"
              : score === 3 && stats?.due
                ? `${stats.due} due for review`
                : null;
          return reason
            ? [{ subject, m, score, reason, due: stats?.due ?? 0 }]
            : [];
        }),
      ),
    )
    .sort(
      (a, b) =>
        a.score - b.score ||
        b.due - a.due ||
        b.m.question_count - a.m.question_count,
    );
  if (!picks.length) return null;
  return (
    <section className="card performance" aria-label="Suggested revision">
      <h2>Suggested revision</h2>
      <small>
        Choose a microtheme to review its questions and notes. Update confidence
        in Syllabus after revising.
      </small>
      {picks.slice(0, 3).map(({ subject, m, score, reason }) => (
        <button
          className="line"
          key={m.id}
          onClick={() =>
            go("Practice", { topic_id: subject.id, subtopic_id: m.id })
          }
        >
          <b>
            {m.name}
            <small>
              {subject.name} &middot; Confidence {score}/5 &middot; {reason}
            </small>
          </b>
          <ArrowRight aria-hidden="true" />
        </button>
      ))}
    </section>
  );
}

export function MyStudy() {
  const { data, go, tree } = useStudy();
  const answers = Object.values(data.attempts);
  const scored = answers.filter((a) => a.correct !== null);
  const right = scored.filter((a) => a.correct).length;
  const missed = scored.length - right;
  return (
    <div className="stack insights">
      <h2>My progress</h2>
      <section className="progress-summary" data-panel="summary">
        <div>
          <span>
            <b>
              <Figure id="study.attempted" value={answers.length} />
            </b>
            Attempted
          </span>
          <span>
            <b>
              {scored.length ? (
                <Figure
                  id="study.accuracy"
                  value={(100 * right) / scored.length}
                  suffix="%"
                />
              ) : (
                "—"
              )}
            </b>
            Accuracy
          </span>
          <button onClick={() => go("Practice", { filter: "Mistakes" })}>
            <b>
              <Figure id="study.missed" value={missed} />
            </b>
            Mistakes ↗
          </button>
          <button onClick={() => go("Practice", { filter: "Bookmarks" })}>
            <b>
              <Figure id="study.saved" value={data.bookmarks.length} />
            </b>
            Bookmarks ↗
          </button>
        </div>
        <Meter
          id="study.meter"
          value={(100 * answers.length) / (data.bank_size || 1)}
        />
        <div className="between">
          <span>
            <Figure id="study.count" value={answers.length} /> of{" "}
            <Figure id="study.bank" value={data.bank_size} /> questions
            attempted
          </span>
          <b>
            {data.bank_size ? (
              <Figure
                id="study.coverage"
                value={(100 * answers.length) / data.bank_size}
                suffix="%"
              />
            ) : (
              "—"
            )}{" "}
            coverage
          </b>
        </div>
      </section>
      <small>
        Accuracy uses your latest scored answer per question, including
        unverified keys. {answers.length - scored.length} unscored. Automatic
        tracking pauses when the tab is hidden or after two minutes without
        activity.
      </small>
      <Trends />
      <details className="card performance">
        <summary>Subject performance</summary>
        <p>
          Open a subject to see subtopic results. Select a subtopic to practise.
        </p>
        {tree.map((t) => {
          const stats = data.subjects[t.id];
          const attempted = stats?.attempted || 0;
          return (
            <details key={t.id}>
              <summary>
                <Subject id={t.id} />
                <span>
                  <b>{t.name}</b>
                  <small>
                    {attempted}/{t.question_count} attempted ·{" "}
                    {duration(stats?.seconds || 0)} studied
                  </small>
                </span>
                <span>
                  {stats?.scored
                    ? pct(stats.right, stats.scored)
                    : attempted
                      ? "Unscored"
                      : "Not started"}
                </span>
                <ChevronDown />
              </summary>
              {t.subtopics.map((g) => {
                const s = data.breakdown[g.id];
                return (
                  <button
                    key={g.id}
                    className="line"
                    onClick={() =>
                      go("Practice", { topic_id: t.id, subtopic_id: g.id })
                    }
                  >
                    <b>
                      {g.name}
                      <small>
                        {s?.attempted || 0}/{g.question_count} attempted
                        {s?.recovered
                          ? " · " + s.recovered + " corrected on retry"
                          : ""}
                        {s?.due ? " · " + s.due + " due" : ""}
                      </small>
                    </b>
                    <span>{s?.scored ? pct(s.right, s.scored) : "—"}</span>
                    <ArrowRight />
                  </button>
                );
              })}
            </details>
          );
        })}
      </details>
      <SessionHistory />
    </div>
  );
}
