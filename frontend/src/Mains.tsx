import { PracticeDivider } from "./PracticeDivider";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  Bookmark,
  BookOpen,
  MessagesSquare,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import {
  aiHeaders,
  ChatMessage,
  loadLLMSettings,
  request,
  sendChat,
} from "./api";
import { NotesCheck } from "./Syllabus";
import { Page, PageTitle, useStudy, Meter } from "./study";
import { MarkdownView } from "./MarkdownView";
import { useIndicator, usePanel, useReorder } from "./navigation";
import { Bar, Figure, Progress, Ring, useChartSlots } from "./Motion";
import "./Mains.css";
import { useActivity } from "./activity";

type Theme = {
  id: number;
  topic_id: number;
  name: string;
  subject: string;
  group: string;
};
type Prompt = {
  id: number;
  year: number;
  number: number;
  text: string;
  marks: number | null;
  words: number | null;
  answer: string;
  primary: number;
  tags: number[];
  review: boolean;
  check_marks: boolean;
};
type Bank = { themes: Theme[]; questions: Prompt[]; gs_marks_max?: number };
type Notes = { detailed: string; revision: string };
const papers: Record<string, string> = {
  essay: "Essay",
  gs1: "GS I",
  gs2: "GS II",
  gs3: "GS III",
  gs4: "GS IV",
};
const unique = <T,>(items: T[]) => Array.from(new Set(items));
// Only public questions and themes are shared between visits to a paper.
const banks = new Map<string, Bank>();
const summaries = new Map<string, Bank>();

function currentPaper() {
  const p = localStorage.getItem("prep.paper") || "";
  return Object.keys(papers).includes(p) ? p : "gs1";
}

async function loadBank(paper: string, signal: AbortSignal, summary: boolean) {
  const bank = await request<Bank>(
    "/api/mains/" + paper + (summary ? "?summary=true" : ""),
    { signal },
  );
  if (!signal.aborted) (summary ? summaries : banks).set(paper, bank);
  return bank;
}

export async function prepareMains(
  signal: AbortSignal,
  paper: string,
  summary: boolean,
) {
  if (!banks.has(paper) && !(summary && summaries.has(paper)))
    await loadBank(paper, signal, summary);
}

// The navigation and the page share one committed paper while the next bank loads.
export function useMainsPaper(active: boolean, summary: boolean) {
  const [last, setLast] = useState<{ paper: string; bank?: Bank }>(() => ({
    paper: currentPaper(),
  }));
  const [requested, requestPaper] = useState(last.paper);
  const [error, setError] = useState("");
  const [retry, reload] = useState(0);
  // Use a preloaded bank on the first render, before the page measures its height.
  const cached =
    banks.get(requested) ?? (summary ? summaries.get(requested) : undefined);
  const paper = cached ? requested : last.paper;
  const bank =
    cached ?? (summary || banks.has(last.paper) ? last.bank : undefined);
  const pending = !error && (!bank || requested !== paper);
  useLayoutEffect(() => {
    if (!active) return;
    setError("");
    if (cached && cached === last.bank) return;
    const controller = new AbortController();
    function commit(data: Bank) {
      if (controller.signal.aborted) return;
      localStorage.setItem("prep.paper", requested);
      setLast({ paper: requested, bank: data });
    }
    if (cached) {
      commit(cached);
      return;
    }
    loadBank(requested, controller.signal, summary)
      .then(commit)
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e));
      });
    return () => controller.abort();
  }, [active, requested, retry, cached, last.bank, summary]);

  return {
    paper,
    bank,
    requested,
    requestPaper,
    pending,
    error,
    retry: () => reload((n) => n + 1),
    papers,
  };
}

export function Mains({
  page,
  state,
}: {
  page: Page;
  state: ReturnType<typeof useMainsPaper>;
}) {
  const { paper, bank, requested, pending, error, retry } = state;
  const panel = usePanel<HTMLDivElement>(page === "Home" ? page : paper);
  return (
    <section className="mains">
      {page !== "Home" && page !== "My Study" && (
        <div data-panel="intro">
          <small>UPSC MAINS</small>
          <PageTitle>
            <h1>{page === "Practice" ? "Question bank" : page}</h1>
          </PageTitle>
        </div>
      )}
      {error && (
        <div role="alert">
          Couldn’t load {papers[requested]}. {error}{" "}
          <button onClick={retry}>Retry</button>
        </div>
      )}
      {!bank && pending && (
        <div className="card paper-loading" role="status">
          Loading {papers[requested]}…
        </div>
      )}
      <div className="mp-body" ref={panel} aria-busy={pending}>
        {bank && (
          <PaperContent
            key={page === "Practice" || page === "Syllabus" ? paper : page}
            paper={paper}
            page={page}
            bank={bank}
          />
        )}
      </div>
    </section>
  );
}

function PaperContent({
  paper,
  page,
  bank,
}: {
  paper: string;
  page: Page;
  bank: Bank;
}) {
  const { target, stages, go, auth, data, post, setFocusScope, accountOpen } =
    useStudy();
  const { questions: qs, themes: ts } = bank;
  const linked = target.paperKey === paper || target.filter === paper;
  const [savedOnly, setSavedOnly] = useState(linked && !!target.saved);
  const [questionOnly, showQuestion] = useState(
    linked ? target.question_id : undefined,
  );
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [subject, setSubject] = useState(
    linked
      ? target.subject ||
          (!target.subtopic_id
            ? ts.find((t) => t.topic_id === target.topic_id)?.subject
            : "") ||
          ""
      : "",
  );
  const [selected, select] = useState(
    (linked && target.subtopic_id) ||
      (page === "Practice" && !questionOnly && !subject && !savedOnly
        ? qs[0]?.primary || ts[0]?.id
        : 0) ||
      0,
  );
  const [activeId, activate] = useState(0);
  const [tab, setTab] = useState("Notes");
  const [reading, read] = useState(linked && !!target.notes);
  const [wide, expand] = useState(false);
  const [width, resize] = useState(
    () => Number(localStorage.getItem("practice-width")) || 49,
  );
  function openQuestion(q: Prompt, mode: string) {
    activate(q.id);
    setTab(mode);
    read(true);
  }
  const [limit, show] = useState(15);
  const referenceTabs = useIndicator<HTMLDivElement>(tab);
  const subjectsPanel = useReorder<HTMLDivElement>(search + "|" + subject);
  const focused = ts.find(
    (t) =>
      t.id ===
      (selected ||
        qs.find((q) => q.id === (activeId || questionOnly))?.primary),
  );
  useActivity(
    auth,
    focused?.topic_id,
    focused?.id,
    page === "Practice" && !accountOpen && !data.sessions.some((s) => !s.ended),
  );
  useEffect(() => {
    if (page !== "Practice") return;
    setFocusScope({ topic_id: focused?.topic_id, subtopic_id: focused?.id });
    return () => setFocusScope({});
  }, [page, focused?.id, focused?.topic_id, setFocusScope]);
  if (!ts.length) return <p>No syllabus loaded for this paper.</p>;
  const essay = paper === "essay";
  const subjects = unique(ts.map((t) => t.subject));
  const years = unique(qs.map((q) => q.year)).sort((a, b) => b - a);
  const rated = ts.filter((t) => stages[t.id]?.confidence != null);
  const score = (id: number) => stages[id]?.confidence ?? null;
  const prepared = ts.filter((t) => stages[t.id]?.notes).length;
  const period = qs.filter(
    (q) => q.year >= 2013 && q.year <= new Date().getFullYear(),
  );
  const share = (themes: Theme[]) => {
    const ids = new Set(themes.map((t) => t.id));
    const count = period.filter((q) => q.tags.some((id) => ids.has(id))).length;
    return period.length
      ? ((100 * count) / period.length).toFixed(2) + "%"
      : "N/A";
  };
  const filtered = ts.filter((t) => !subject || t.subject === subject);
  const byId = new Map(ts.map((t) => [t.id, t]));
  const matches = (s: string) =>
    s.toLowerCase().includes(search.trim().toLowerCase());
  const controls = (
    <div data-panel="filters" className="mp-controls">
      <input
        type="search"
        aria-label="Search"
        placeholder={
          page === "Practice" ? "Search questions…" : "Search syllabus…"
        }
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {!essay && (
        <select
          aria-label="Subject"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            select(0);
          }}
        >
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      )}
      {page === "Practice" && (
        <>
          <select
            aria-label="Theme"
            value={selected}
            onChange={(e) => select(Number(e.target.value))}
          >
            <option value={0}>All themes</option>
            {filtered.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          {auth && (
            <label>
              <input
                type="checkbox"
                checked={savedOnly}
                onChange={(e) => setSavedOnly(e.target.checked)}
              />
              Bookmarks only
            </label>
          )}
        </>
      )}
    </div>
  );
  if (page === "Practice") {
    const rows = qs.filter(
      (q) =>
        (!questionOnly || q.id === questionOnly) &&
        (!savedOnly || data.mains_bookmarks.includes(q.id)) &&
        (!selected || q.tags.includes(selected)) &&
        (!subject || q.tags.some((id) => byId.get(id)?.subject === subject)) &&
        (!year || q.year === Number(year)) &&
        matches(q.text),
    );
    const current = rows.find((q) => q.id === activeId) || rows[0];
    const theme = byId.get(selected || current?.primary);
    const discuss = tab === "Discuss" && !!current;
    return (
      <>
        {controls}
        {questionOnly && (
          <button
            className="text-action"
            onClick={() => showQuestion(undefined)}
          >
            Show all questions
          </button>
        )}
        <p>
          <Figure id="mains.matches" value={rows.length} ms={300} /> prompts ·
          Practise on paper
        </p>
        <div
          className={
            "practice-desk" +
            (reading ? " reading" : "") +
            (wide ? " expanded" : "")
          }
          style={{ gridTemplateColumns: width + "% 18px minmax(0,1fr)" }}
        >
          <section className="question-list stack">
            {!rows.length && (
              <div className="card">No questions match these filters.</div>
            )}
            {rows.slice(0, limit).map((q) => {
              const saved = data.mains_bookmarks.includes(q.id);
              return (
                <article
                  key={q.id}
                  className="card question mp-question"
                  data-current={q === current}
                  onClick={(e) => {
                    if (
                      !(e.target as Element).closest("button,a,input,textarea")
                    )
                      openQuestion(q, "Discuss");
                  }}
                >
                  <div className="between">
                    <span className="tag">
                      {q.year} · {papers[paper]} · Q{q.number}
                    </span>
                    <div className="row">
                      <button
                        aria-label={saved ? "Remove bookmark" : "Bookmark"}
                        aria-pressed={saved}
                        onClick={() =>
                          post("bookmarks", {
                            question_id: q.id,
                            saved: !saved,
                          })
                        }
                      >
                        <Bookmark fill={saved ? "currentColor" : "none"} />
                      </button>
                      <button onClick={() => openQuestion(q, "Notes")}>
                        <BookOpen />
                        Notes
                      </button>
                      <button
                        aria-label="Discuss with AI"
                        onClick={() => openQuestion(q, "Discuss")}
                      >
                        <MessagesSquare />
                        Discuss
                      </button>
                    </div>
                  </div>
                  <p>{q.text}</p>
                  <small>
                    {q.marks != null && q.marks + " marks"}
                    {q.words && " · " + q.words + " words"}
                    {q.check_marks && q.marks ? " · Marks pending review" : ""}
                  </small>
                  <div className="mp-actions">
                    {unique([q.primary, ...q.tags]).map(
                      (id) =>
                        byId.has(id) && (
                          <button
                            key={id}
                            onClick={() => {
                              activate(q.id);
                              setTab("Notes");
                              select(id);
                              setSubject("");
                              show(15);
                              window.scrollTo(0, 0);
                            }}
                          >
                            {byId.get(id)?.name}
                            {q.review && id === q.primary
                              ? " (provisional)"
                              : ""}
                          </button>
                        ),
                    )}
                  </div>
                  {q.answer && (
                    <a
                      className="mp-link"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={q.answer}
                    >
                      Model answer · Anantam IAS <ExternalLink />
                    </a>
                  )}
                  <PersonalAnswer id={q.id} />
                </article>
              );
            })}
            {rows.length > limit && (
              <button className="primary" onClick={() => show(limit + 15)}>
                Show more
              </button>
            )}
          </section>
          <PracticeDivider width={width} resize={resize} />
          <aside className="reference card" aria-label="Study reference">
            <div className="between">
              <button
                className="return-questions"
                onClick={() => {
                  read(false);
                  expand(false);
                }}
              >
                ← Questions
              </button>
              <b>{discuss ? "Question discussion" : "Microtheme notes"}</b>
              <button className="expand-notes" onClick={() => expand(!wide)}>
                {wide ? "Split view" : "Expand"}
              </button>
            </div>
            <div className="reference-tabs" ref={referenceTabs}>
              <button aria-pressed={!discuss} onClick={() => setTab("Notes")}>
                Notes
              </button>
              <button
                disabled={!current}
                aria-pressed={discuss}
                onClick={() => setTab("Discuss")}
              >
                Discuss with AI
              </button>
            </div>
            <div className="reference-body" hidden={discuss}>
              {theme ? (
                <PracticeNotes key={theme.id} theme={theme} />
              ) : (
                <p>Select a microtheme to see its notes.</p>
              )}
            </div>
            {current && (
              <div
                className="reference-body"
                hidden={!discuss}
                key={current.id}
              >
                <Discussion q={current} />
              </div>
            )}
          </aside>
        </div>
      </>
    );
  }
  const visible = filtered.filter(
    (t) =>
      (!selected || selected === t.id) &&
      matches([t.name, t.group, t.subject].join(" ")),
  );
  const stats = (
    <div className="mp-stats" data-panel="summary">
      <button onClick={() => go("Practice")}>
        <strong>
          <Figure id="mains.questions" value={qs.length} />
        </strong>
        Past questions
      </button>
      <button onClick={() => go("Syllabus")}>
        <strong>
          <Figure id="mains.prepared" value={prepared} /> /{" "}
          <Figure id="mains.total" value={ts.length} />
        </strong>
        Notes prepared
      </button>
      <button onClick={() => go("Syllabus")}>
        <strong>
          {rated.length ? (
            <Figure
              id="mains.confidence"
              digits={1}
              suffix=" / 5"
              value={
                rated.reduce((s, t) => s + Number(score(t.id)), 0) /
                rated.length
              }
            />
          ) : (
            "Unrated"
          )}
        </strong>
        <span>
          Confidence · <Figure id="mains.rated" value={rated.length} /> rated
        </span>
      </button>
    </div>
  );
  if (page === "Syllabus")
    return (
      <>
        <section className="track-head" data-panel="syllabus">
          <div className="between">
            <h2>{papers[paper]} syllabus</h2>
            <strong>
              <Figure
                id="syllabus.pct"
                value={(100 * prepared) / ts.length}
                suffix="%"
              />{" "}
              notes prepared
            </strong>
          </div>
          <Meter id="syllabus.meter" value={(100 * prepared) / ts.length} />
          <div className="track-counts">
            {[
              [ts.length, essay ? "Themes" : "Microthemes"],
              [prepared, "Notes prepared"],
              [ts.length - prepared, "Notes pending"],
              [rated.length, "Confidence rated"],
            ].map(([n, title]) => (
              <div key={title}>
                <b>
                  <Figure id={"syllabus." + title} value={Number(n)} />
                </b>
                <span>{title}</span>
              </div>
            ))}
          </div>
        </section>
        {controls}
        <p>
          2013 to {Math.max(2013, ...period.map((q) => q.year))} · Share of{" "}
          {period.length} {papers[paper]} questions. Each question counts once
          per subject, topic or theme it is linked to. Shares may overlap.
        </p>
        {selected !== 0 && (
          <button className="mp-link" onClick={() => select(0)}>
            Show full syllabus
          </button>
        )}
        {!visible.length && <p>No matching themes.</p>}
        <div className="mains-subjects" ref={subjectsPanel}>
          {subjects.map((s) => {
            const items = visible.filter((t) => t.subject === s);
            return (
              items.length > 0 && (
                <section key={s} className="card track-subject">
                  <h2>
                    {s} ({share(ts.filter((t) => t.subject === s))})
                  </h2>
                  {unique(items.map((t) => t.group)).map((g) => (
                    <details
                      key={g}
                      open={!!selected || !!search || essay || !!subject}
                    >
                      <summary>
                        {g || "Essay themes"} (
                        {share(
                          ts.filter((t) => t.subject === s && t.group === g),
                        )}
                        ) ·{" "}
                        <small>
                          {
                            items.filter(
                              (t) => t.group === g && stages[t.id]?.notes,
                            ).length
                          }
                          /{items.filter((t) => t.group === g).length} notes
                          prepared
                        </small>
                      </summary>
                      {items
                        .filter((t) => t.group === g)
                        .map((t) => (
                          <ThemeRow
                            key={t.id}
                            theme={t}
                            percent={share([t])}
                            paper={paper}
                          />
                        ))}
                    </details>
                  ))}
                </section>
              )
            );
          })}
        </div>
      </>
    );
  const priority = ts
    .filter((t) => score(t.id) != null && Number(score(t.id)) <= 2)
    .sort((a, b) => Number(score(a.id)) - Number(score(b.id)));
  return (
    <>
      {page === "My Study" && stats}
      {page === "Home" ? (
        <Trends bank={bank} years={years} paper={paper} />
      ) : (
        <section className="card">
          <h2>Study progress</h2>
          {[
            ["Notes prepared", prepared],
            ["Confidence rated", rated.length],
          ].map(([label, n]) => (
            <div className="mp-progress" key={label}>
              {label}
              <Progress
                id={"mains.progress." + label}
                max={ts.length}
                value={Number(n)}
              />
              <span>
                <Figure id={"mains.progressCount." + label} value={Number(n)} />
                /
                <Figure id={"mains.progressTotal." + label} value={ts.length} />
              </span>
            </div>
          ))}
        </section>
      )}
      {page === "My Study" && (
        <section className="card">
          <h2>Revision priorities</h2>
          <p>
            {priority.length
              ? "Confidence 0–2 · Lowest first"
              : "No low ratings yet. Rate a theme in Syllabus to plan your revision."}
          </p>
          <div className="mp-actions">
            {priority.map((t) => (
              <button
                key={t.id}
                onClick={() =>
                  go("Syllabus", { filter: paper, subtopic_id: t.id })
                }
              >
                {t.name} · {score(t.id)}/5
              </button>
            ))}
            <button onClick={() => go("Syllabus")}>
              Open syllabus <ArrowRight />
            </button>
          </div>
        </section>
      )}
    </>
  );
}

function Trends({
  bank,
  years,
  paper,
}: {
  bank: Bank;
  years: number[];
  paper: string;
}) {
  const { go } = useStudy();
  const essay = paper === "essay";
  const { themes, questions } = bank;
  const recent = years.slice(0, 3);
  const groups = unique(themes.map((t) => (essay ? t.name : t.subject)));
  const colors = ["#235747", "#db642b", "#896392", "#bd8623", "#4986a2"];
  const rows = questions.filter((q) => !q.review);
  function metric(ids: number[], period: number[]) {
    const pool = rows.filter((q) => period.includes(q.year));
    const subset = pool.filter((q) => ids.includes(q.primary));
    if (essay) return pool.length ? (100 * subset.length) / pool.length : 0;
    return (
      subset.reduce((n, q) => n + (q.marks || 0), 0) / (period.length || 1)
    );
  }
  const values = groups.map((label) => {
    const items = themes.filter((t) => (essay ? t.name : t.subject) === label);
    const ids = items.map((t) => t.id);
    return { label, items, all: metric(ids, years), last: metric(ids, recent) };
  });
  const max = essay
    ? 100
    : (bank.gs_marks_max ??
      Math.max(1, ...values.flatMap((v) => [v.all, v.last])));
  const slots = useChartSlots(values);
  const chart = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const panel = chart.current!;
    panel
      .querySelectorAll("details[open]")
      .forEach((details) => details.removeAttribute("open"));
    const frame = requestAnimationFrame(() => panel.classList.add("ready"));
    return () => cancelAnimationFrame(frame);
  }, [paper]);
  const fmt = (v: number) => v.toFixed(1) + (essay ? "%" : "");
  return (
    <section className="card marks-chart" data-panel="distribution" ref={chart}>
      <h2>{essay ? "Essay themes" : "Marks per year"}</h2>
      <p>
        {years[years.length - 1]}–{years[0]} compared with{" "}
        {recent[recent.length - 1]}–{years[0]} · Primary tags only
      </p>
      <div className="essay-slot" data-open={essay}>
        <div>
          {essay && (
            <div className="mp-ring">
              <Ring
                id="essay.ring"
                slices={values.map(({ all }, i) => ({
                  share: all,
                  color: colors[i % colors.length],
                }))}
              />
              <strong>
                <Figure id="essay.count" value={rows.length} suffix=" essays" />
              </strong>
            </div>
          )}
        </div>
      </div>
      <div className="mp-line">
        <b>{essay ? "Theme" : "Subject"}</b>
        <b>All years</b>
        <b>Last 3</b>
      </div>
      {slots.map(({ label, items, all, last }, i) => (
        <div
          className="marks-slot"
          key={i}
          data-open={i < values.length}
          inert={i >= values.length}
          aria-hidden={i >= values.length}
        >
          <div>
            <details>
              <summary>
                <span className="mp-line">
                  <span>
                    + {label}
                    <Bar
                      id={"marks.all.width." + i}
                      value={i < values.length ? (100 * all) / max : 0}
                      color={
                        essay ? colors[i % colors.length] : "var(--forest)"
                      }
                    />
                    <Bar
                      id={"marks.last.width." + i}
                      value={i < values.length ? (100 * last) / max : 0}
                      color="var(--orange)"
                    />
                  </span>
                  <b>
                    <Figure
                      id={"marks.all." + i}
                      value={i < values.length ? all : 0}
                      digits={1}
                      suffix={essay ? "%" : ""}
                    />
                  </b>
                  <b>
                    <Figure
                      id={"marks.last." + i}
                      value={i < values.length ? last : 0}
                      digits={1}
                      suffix={essay ? "%" : ""}
                    />
                  </b>
                </span>
              </summary>
              {unique(items.map((t) => t.group)).map((g) => {
                const sub = items.filter((t) => t.group === g),
                  ids = sub.map((t) => t.id);
                return (
                  <div key={g}>
                    {g && (
                      <div className="mp-line">
                        <strong>{g}</strong>
                        <span>{fmt(metric(ids, years))}</span>
                        <span>{fmt(metric(ids, recent))}</span>
                      </div>
                    )}
                    <div className="mp-actions">
                      {sub.map((t) => (
                        <button
                          key={t.id}
                          onClick={() =>
                            go("Practice", { filter: paper, subtopic_id: t.id })
                          }
                        >
                          {t.name} ·{" "}
                          {
                            questions.filter((q) => q.tags.includes(t.id))
                              .length
                          }{" "}
                          PYQs
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </details>
          </div>
        </div>
      ))}
      <p>
        Expand a row for linked questions, including secondary tags.{" "}
        {questions.length - rows.length > 0 &&
          String(questions.length - rows.length) +
            " provisional tags excluded from trends."}{" "}
        {!essay &&
          questions.some((q) => q.check_marks) &&
          "Estimates include source marks pending verification."}
      </p>
    </section>
  );
}

function ThemeRow({
  theme,
  percent,
  paper,
}: {
  theme: Theme;
  percent: string;
  paper: string;
}) {
  const { go, stages, toggle } = useStudy();
  const id = theme.id,
    row = stages[id];
  return (
    <div className="track-item">
      <div className="between">
        <b>
          {theme.name} ({percent})
        </b>
        <button
          onClick={() => go("Practice", { filter: paper, subtopic_id: id })}
        >
          Practice →
        </button>
      </div>
      <div className="track-checks">
        <label>
          <input
            type="checkbox"
            aria-label={theme.name + " Notes prepared"}
            checked={!!row?.notes}
            onChange={(e) =>
              toggle(id, { stage: "notes", completed: e.target.checked })
            }
          />
          Notes prepared
        </label>
        <label className="confidence-choice">
          Confidence
          <select
            aria-label={"Confidence for " + theme.name}
            value={row?.confidence ?? ""}
            onChange={(e) =>
              toggle(id, {
                confidence:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
          >
            <option value="">Unrated</option>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option value={n} key={n}>
                {n} / 5
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
function PracticeNotes({ theme }: { theme: Theme }) {
  const { auth, login } = useStudy();
  const id = theme.id;
  const [notes, setNotes] = useState<Notes>();
  const [tab, setTab] = useState<keyof Notes>("detailed");
  const [busy, wait] = useState(!!auth);
  const [error, fail] = useState("");
  const noteTabs = useIndicator<HTMLDivElement>(notes ? tab : "");
  const url = "/api/ai/mains/" + id + "/notes";
  useEffect(() => {
    if (!auth) return;
    let active = true;
    request<Partial<Notes>>(url, {})
      .then((n) => {
        if (active && n.detailed && n.revision)
          setNotes({ detailed: n.detailed, revision: n.revision });
      })
      .catch((e) => {
        if (active) fail(String(e));
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [auth?.id, url]);
  async function load(refresh = false) {
    if (!auth) return login();
    wait(true);
    fail("");
    try {
      const result = await request<Notes>("/api/ai/mains/" + id + "/notes", {
        method: "POST",
        headers: aiHeaders(loadLLMSettings()),
        body: JSON.stringify({ refresh }),
      });
      setNotes(result);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <small>MAINS NOTES</small>
      <h2>{theme.name}</h2>
      {auth && <NotesCheck id={id} />}
      {!notes && (
        <>
          <p>
            Study the background, causes, trade-offs and examples, then revise
            with a concise summary.
          </p>
          <button className="primary" disabled={busy} onClick={() => load()}>
            <BookOpen />
            {busy
              ? "Preparing notes…"
              : auth
                ? "Generate Mains notes"
                : "Sign in for notes"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notes && (
        <>
          <div className="mp-tabs" ref={noteTabs}>
            <button
              aria-pressed={tab === "detailed"}
              onClick={() => setTab("detailed")}
            >
              Detailed notes
            </button>
            <button
              aria-pressed={tab === "revision"}
              onClick={() => setTab("revision")}
            >
              Quick revision
            </button>
          </div>
          <MarkdownView content={notes[tab]} />
          <p>AI-generated · Verify facts with primary sources.</p>
          <button
            className="mp-link"
            disabled={busy}
            onClick={() => load(true)}
          >
            Regenerate both versions
          </button>
        </>
      )}
    </div>
  );
}
function Discussion({ q }: { q: Prompt }) {
  const { auth, login } = useStudy();
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [text, write] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function ask() {
    if (!auth) return login();
    if (!text.trim() || busy) return;
    const messages: ChatMessage[] = [
      ...history,
      { role: "user", content: text.trim() },
    ];
    wait(true);
    fail("");
    try {
      const response = await sendChat(
        { messages: messages.slice(-12), question_id: q.id },
        loadLLMSettings(),
      );
      setHistory([...messages, { role: "assistant", content: response.reply }]);
      write("");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <small>
        {q.year} · Q{q.number}
      </small>
      <p style={{ whiteSpace: "pre-line" }}>{q.text}</p>
      {!auth ? (
        <button className="primary" onClick={login}>
          Sign in to discuss
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          {history.map((m, i) => (
            <div key={i}>
              <strong>{m.role === "user" ? "You" : "AI tutor"}</strong>
              <MarkdownView content={m.content} />
            </div>
          ))}
          <textarea
            disabled={busy}
            aria-label="Discussion question"
            placeholder="Ask about the directive, examples or structure…"
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <button className="primary" disabled={busy || !text.trim()}>
            {busy ? "Thinking…" : "Ask"}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}

function PersonalAnswer({ id }: { id: number }) {
  const { auth, login } = useStudy();
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function sync(save = false) {
    if (!auth) return login();
    setBusy(true);
    setError("");
    try {
      const result = await request<{ content: string }>(
        "/api/mains/answer/" + id,
        {
          method: save ? "PUT" : "GET",
          headers: {
            "Content-Type": "application/json",
          },
          body: save ? JSON.stringify({ content: draft }) : undefined,
        },
      );
      setSaved(result.content);
      setDraft(result.content);
      setEdit(!result.content);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        className="mp-link"
        disabled={busy}
        aria-expanded={saved !== undefined}
        onClick={() => (saved === undefined ? sync() : setSaved(undefined))}
      >
        <BookOpen />
        {busy
          ? "Working…"
          : saved === undefined
            ? "Local reference answer"
            : "Close reference"}
      </button>
      {error && <p role="alert">{error}</p>}
      {saved !== undefined &&
        (edit ? (
          <div>
            <p>
              Save your own or authorised reference material to this account’s
              local database.
            </p>
            <textarea
              rows={10}
              aria-label="Reference answer"
              maxLength={100000}
              disabled={busy}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              className="primary"
              disabled={busy || !draft.trim()}
              onClick={() => sync(true)}
            >
              Save reference
            </button>
            <button
              className="mp-link"
              disabled={busy}
              onClick={() => {
                setDraft(saved);
                setEdit(false);
                if (!saved) setSaved(undefined);
              }}
            >
              Cancel
            </button>
          </div>
        ) : (
          <div>
            <p style={{ whiteSpace: "pre-wrap" }}>{saved}</p>
            <button className="mp-link" onClick={() => setEdit(true)}>
              Edit reference
            </button>
          </div>
        ))}
    </div>
  );
}
