import { Figure } from "./Motion";
import { useIndicator } from "./navigation";
import { PracticeDivider } from "./PracticeDivider";
import { NotesCheck } from "./Syllabus";
import { useState, useEffect, useRef } from "react";
import { News, StudyNotes } from "./Reference";
import "./Practice.css";
import { Bookmark, BookOpen, MessagesSquare } from "lucide-react";
import {
  Question,
  fetchQuestions,
  fetchTopicNotes,
  fetchSubtopicNotes,
  ChatMessage,
  sendChat,
  loadLLMSettings,
  TopicNoteResponse,
} from "./api";
import {
  Target,
  PageTitle,
  useStudy,
  TopicSelect,
  MicroSelect,
  Modal,
} from "./study";
import { MarkdownView } from "./MarkdownView";
import { useActivity } from "./activity";

const initialQuery = {
  q: "",
  paper: "prelims_gs",
  year_from: 1995,
  year_to: 2026,
  page: 1,
  page_size: 20,
};
type Place = {
  filter?: string;
  test?: boolean;
  title?: string;
  micro?: number;
  pinned?: Target;
  topic?: number | null;
  sub?: number | null;
  query: typeof initialQuery;
  question?: number;
  scroll: number;
};
const places = new WeakMap<object, Map<string, Place>>();
const guest = {};
export function lastPlace(user: number, csat = false): Place | undefined {
  try {
    const place = JSON.parse(
      localStorage.getItem((csat ? "csat-place-" : "practice-place-") + user) ||
        "null",
    );
    if (place?.query && place.query.page > 0) return place;
  } catch {}
}

export function Practice() {
  const { go, csat } = useStudy();
  const defaults = csat
    ? { ...initialQuery, paper: "csat", year_from: 2011 }
    : initialQuery;
  const {
    data,
    auth,
    target,
    post,
    login,
    error,
    tree,
    accountOpen,
    setFocusScope,
  } = useStudy();
  // The paper is already in the prefix, whether we arrived via Home or the paper picker.
  const placeKey =
    defaults.paper + JSON.stringify({ ...target, paperKey: undefined });
  const [positions] = useState(() => {
    const owner = auth || guest;
    const entries = places.get(owner) || new Map<string, Place>();
    places.set(owner, entries);
    return entries;
  });
  const previous = useRef(
    target.resume ? lastPlace(data.user_id, csat) : positions.get(placeKey),
  );
  const [test, setTest] = useState(previous.current?.test || false);
  const [tab, setTab] = useState("Notes");
  const practiceModes = useIndicator<HTMLDivElement>(test);
  const referenceTabs = useIndicator<HTMLDivElement>(tab);
  const referenceOptions = [
    "Notes",
    ...(csat ? [] : ["Current affairs"]),
    "Discuss",
    "General chat",
  ];
  const [activeId, setActiveId] = useState(previous.current?.question);
  const [pinned, pin] = useState<Target | undefined>(previous.current?.pinned);
  const [wide, setWide] = useState(false);
  const [font, setFont] = useState(17);
  const [mobileReader, showReader] = useState(!!target.notes);
  const [width, resize] = useState(
    () => Number(localStorage.getItem("practice-width")) || 49,
  );
  const list = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const [topic, setTopic] = useState(
      previous.current ? previous.current.topic : target.topic_id,
    ),
    [sub, setSub] = useState(
      previous.current ? previous.current.sub : target.subtopic_id,
    );
  const [filter, setFilter] = useState(
    previous.current?.filter || target.filter || "All",
  );
  const filters = useIndicator<HTMLDivElement>(filter);
  const [queue] = useState({
    Revision: data.revision_ids,
    Repeated: data.repeated_ids,
  });
  const [ids, freeze] = useState<number[]>(() =>
    Object.entries(data.attempts)
      .filter(([, a]) => a.correct === false)
      .map(([id]) => +id),
  );
  const [query, setQuery] = useState({
    ...defaults,
    ...previous.current?.query,
    paper: defaults.paper,
  });
  const [items, setItems] = useState<Question[]>([]),
    [total, setTotal] = useState(0);
  const lastSearch = useRef(query.q);
  const [busy, setBusy] = useState(true),
    [saving, setSaving] = useState(false);
  const [picked, pick] = useState<Record<number, string>>({});
  const [specific, showSpecific] = useState(target.question_id);
  const subset = specific
    ? [specific]
    : filter === "Revision" || filter === "Repeated"
      ? queue[filter]
      : filter === "Mistakes"
        ? ids
        : filter === "Bookmarks"
          ? data.bookmarks
          : null;
  const selected = subset
    ?.slice((query.page - 1) * 400, query.page * 400)
    .join(",");
  function reset(change: Partial<typeof query> = {}) {
    setBusy(true);
    previous.current = undefined;
    showSpecific(undefined);
    setActiveId(undefined);
    if (!pinned && tab !== "General chat") setTab("Notes");
    showReader(false);
    setWide(false);
    list.current?.scrollTo(0, 0);
    setQuery({ ...query, page: 1, ...change });
  }
  useEffect(() => {
    if (busy || !items.length) return;
    const el = list.current!;
    if (previous.current) {
      el.scrollTop = previous.current.scroll;
      previous.current = undefined;
    }
    const save = () => {
      const articles = Array.from(el.querySelectorAll("article"));
      const rect = el.getBoundingClientRect();
      const selectedIndex = items.findIndex((q) => q.id === activeId);
      const selectedBox = articles[selectedIndex]?.getBoundingClientRect();
      const selectedVisible =
        selectedBox &&
        selectedBox.bottom > rect.top &&
        selectedBox.top < rect.bottom;
      const visible = articles.findIndex(
        (a) => a.getBoundingClientRect().bottom > rect.top + 25,
      );
      const question =
        items[selectedVisible ? selectedIndex : Math.max(visible, 0)];
      const micro = question.subtopics.find((s) => s.parent_id);
      const place: Place = {
        topic,
        sub,
        query,
        question: question.id,
        filter,
        test,
        pinned,
        title: [
          question.topics[0]?.name,
          micro?.name || question.subtopics[0]?.name,
          question.year + " · Q" + (question.question_number || question.id),
        ]
          .filter(Boolean)
          .join(" / "),
        micro: micro?.id,
        scroll: el.scrollTop,
      };
      positions.set(placeKey, place);
      if (data.user_id && !["Revision", "Repeated"].includes(filter)) {
        try {
          localStorage.setItem(
            (csat ? "csat-place-" : "practice-place-") + data.user_id,
            JSON.stringify(place),
          );
        } catch {}
      }
    };
    if (el?.clientHeight && !wide) {
      save();
      el.addEventListener("scroll", save);
      return () => el.removeEventListener("scroll", save);
    }
  }, [
    items,
    busy,
    activeId,
    filter,
    topic,
    sub,
    query,
    placeKey,
    positions,
    target.filter,
    data.user_id,
    test,
    pinned,
    wide,
    mobileReader,
  ]);
  useEffect(() => {
    let active = true;
    setBusy(true);
    const typing = lastSearch.current !== query.q;
    lastSearch.current = query.q;
    const id = setTimeout(
      async () => {
        try {
          const res =
            selected === ""
              ? { items: [], total: 0 }
              : await fetchQuestions({
                  ...query,
                  topic_id: topic,
                  subtopic_id: sub,
                  ids: selected,
                  page: subset ? 1 : query.page,
                  page_size: subset ? 400 : query.page_size,
                });
          if (active) {
            if (filter === "Revision") {
              const order = new Map(queue.Revision.map((id, i) => [id, i]));
              res.items.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
            }
            setItems(res.items);
            setTotal(res.total);
          }
        } catch (e) {
          if (active) error(String(e));
        } finally {
          if (active) setBusy(false);
        }
      },
      typing ? 150 : 0,
    );
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [query, topic, sub, selected]);
  const current = items.find((q) => q.id === activeId) || items[0];
  const tag = current?.subtopics[0];
  const skill = csat && current?.subtopics.find((s) => s.parent_id);
  const dest = {
    topic_id: topic || current?.topics[0]?.id,
    subtopic_id:
      sub ||
      (topic && !activeId
        ? null
        : (skill && skill.id) || tag?.parent_id || tag?.id),
  };
  const scope = pinned || dest;
  useEffect(() => {
    setFocusScope({ topic_id: scope.topic_id, subtopic_id: scope.subtopic_id });
    return () => setFocusScope({});
  }, [scope.topic_id, scope.subtopic_id, setFocusScope]);
  useActivity(
    auth,
    scope.topic_id,
    scope.subtopic_id,
    !accountOpen && !busy && !!current && !data.sessions.some((s) => !s.ended),
  );
  const subject = tree.find((t) => t.id === scope.topic_id);
  const group = subject?.subtopics
    .flatMap((g) => [g, ...g.children])
    .find((g) => g.id === scope.subtopic_id);
  const label = group?.name || subject?.name;
  const path = scope.subtopic_id
    ? "subtopics/" + scope.subtopic_id
    : "topics/" + scope.topic_id;
  function openQuestion(q: Question, next: string) {
    if (!auth) return login();
    setActiveId(q.id);
    setTab(next);
    showReader(true);
    if (matchMedia("(max-width: 900px)").matches)
      desk.current?.scrollIntoView();
  }
  const answered = items.filter((q) => picked[q.id]);
  const scored = answered.filter(
    (q) => q.official_answer && q.options?.[q.official_answer],
  );
  const right = scored.filter((q) => q.official_answer === picked[q.id]).length;
  const pages = Math.ceil(
    subset ? subset.length / 400 : total / query.page_size,
  );
  return (
    <div className="stack">
      <div className="study-tools" data-panel="filters">
        <div className="between">
          <PageTitle>
            <h1>{csat ? "CSAT practice" : "Practice"}</h1>
          </PageTitle>
          <div ref={practiceModes} className="practice-modes">
            {csat && (
              <button onClick={() => go("Practice", { csat: true })}>
                CSAT papers
              </button>
            )}
            {!test && (
              <button
                className="mobile-chat"
                onClick={() => {
                  if (!auth) return login();
                  showReader(true);
                  setTab("General chat");
                  desk.current?.scrollIntoView();
                }}
              >
                General chat
              </button>
            )}
            <button aria-pressed={!test} onClick={() => setTest(false)}>
              Study
            </button>
            <button
              aria-pressed={test}
              onClick={() => {
                setTest(true);
                setWide(false);
                showReader(false);
              }}
            >
              Test
            </button>
          </div>
        </div>
        <div className="card filters tucked">
          <input
            type="search"
            placeholder="Search past questions"
            value={query.q}
            onChange={(e) => reset({ q: e.target.value })}
          />
          <TopicSelect
            value={topic}
            change={(v) => {
              setTopic(v);
              setSub(null);
              reset();
            }}
          />
          <MicroSelect
            topic={topic}
            value={sub}
            change={(v) => {
              setSub(v);
              reset();
            }}
          />
          <div className="practice-years">
            {(["year_from", "year_to"] as const).map((k) => (
              <label key={k}>
                {k === "year_from" ? "From" : "To"}{" "}
                <select
                  value={query[k]}
                  onChange={(e) => reset({ [k]: +e.target.value })}
                >
                  {Array.from({ length: 2027 - defaults.year_from }, (_, i) => (
                    <option key={i}>{defaults.year_from + i}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div ref={filters} className="tabs">
            {[
              "All",
              "Bookmarks",
              "Mistakes",
              ...(["Revision", "Repeated"].includes(filter) ? [filter] : []),
            ].map((f) => (
              <button
                className={filter === f ? "active" : ""}
                key={f}
                onClick={() => {
                  if (!auth && f !== "All") return login();
                  setFilter(f);
                  reset();
                  if (f === "Mistakes") {
                    freeze(
                      Object.keys(data.attempts)
                        .map(Number)
                        .filter((id) => data.attempts[id].correct === false),
                    );
                    pick({});
                  }
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      </div>
      {specific && (
        <button className="text-action" onClick={() => reset()}>
          Show all questions
        </button>
      )}
      <p>
        {busy && !items.length ? (
          "Loading…"
        ) : (
          <Figure id="practice.total" value={total} suffix=" questions" />
        )}{" "}
        · This page — <Figure id="practice.right" value={right} ms={300} />{" "}
        correct,{" "}
        <Figure
          id="practice.incorrect"
          value={scored.length - right}
          ms={300}
        />{" "}
        incorrect,{" "}
        <Figure
          id="practice.unscored"
          value={answered.length - scored.length}
          ms={300}
        />{" "}
        unscored
      </p>
      <div
        ref={desk}
        className={
          "practice-desk" +
          (test ? " testing" : "") +
          (wide ? " expanded" : "") +
          (mobileReader ? " reading" : "")
        }
        style={{ gridTemplateColumns: width + "% 18px minmax(0,1fr)" }}
      >
        <div
          ref={list}
          className="question-list stack"
          aria-busy={busy}
          inert={busy}
        >
          {!busy && !items.length && (
            <section className="card">
              No questions here yet. Try another filter or subject.
            </section>
          )}
          {items.map((q) => {
            const choice = picked[q.id];
            const valid =
              !!q.official_answer && !!q.options?.[q.official_answer];
            const saved = data.bookmarks.includes(q.id);
            return (
              <article
                className="card question"
                key={q.id}
                data-current={!test && current === q}
                onClick={() => {
                  setActiveId(q.id);
                }}
              >
                <div className="between">
                  <span className="tag">
                    {q.year} · {csat ? "GS II (CSAT)" : "GS I"} · Q
                    {q.question_number || q.id}
                  </span>
                  <div className="row">
                    <button
                      aria-label="Bookmark"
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
                    {!test && (
                      <button onClick={() => openQuestion(q, "Notes")}>
                        <BookOpen /> Notes
                      </button>
                    )}
                    {!test && (
                      <button onClick={() => openQuestion(q, "Discuss")}>
                        <MessagesSquare />
                        Discuss
                      </button>
                    )}
                  </div>
                </div>
                {q.scan_pages?.length ? (
                  <details open className="question-scan">
                    <summary>
                      Original figure or passage · booklet numbering may differ
                    </summary>
                    {q.scan_pages.map((page) => {
                      const url =
                        "/api/csat/papers/" + q.year + "/paper/" + page;
                      return (
                        <a
                          key={page}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img
                            loading="lazy"
                            style={{ width: "100%" }}
                            src={url}
                            alt={"Original CSAT scan, page " + page}
                          />
                        </a>
                      );
                    })}
                  </details>
                ) : null}
                <p style={csat ? { whiteSpace: "pre-line" } : undefined}>
                  {q.question_text}
                </p>
                {Object.entries(q.options || {}).map(([key, text]) => (
                  <button
                    key={key}
                    disabled={saving || !!choice}
                    className={
                      "option " +
                      (choice && valid && key === q.official_answer
                        ? "correct"
                        : choice === key
                          ? valid
                            ? "wrong"
                            : "chosen"
                          : "")
                    }
                    onClick={async () => {
                      setSaving(true);
                      if (
                        !auth ||
                        (await post("attempts", {
                          question_id: q.id,
                          choice: key,
                        }))
                      )
                        pick((prev) => ({ ...prev, [q.id]: key }));
                      setSaving(false);
                    }}
                  >
                    <b>{key}</b>
                    {text}
                  </button>
                ))}
                <div className="between">
                  <small>
                    {!valid
                      ? csat
                        ? q.year <= 2013
                          ? "Decision making · Unscored"
                          : "Dropped · Unscored"
                        : "Answer unavailable · Unscored"
                      : (choice
                          ? (choice === q.official_answer
                              ? "Correct"
                              : "Incorrect") +
                            " · Answer " +
                            q.official_answer +
                            " · "
                          : "") +
                        (q.is_verified
                          ? "Verified key"
                          : csat
                            ? "PrepLord key · Unverified"
                            : "Unverified answer key")}
                  </small>
                  {choice && (
                    <button onClick={() => pick({ ...picked, [q.id]: "" })}>
                      Try again
                    </button>
                  )}
                </div>
                <small>{q.subtopics.map((s) => s.name).join(" / ")}</small>
                {!test &&
                  q.subtopics
                    .filter((s) => s.parent_id)
                    .map((m) => <NotesCheck key={m.id} id={m.id} />)}
              </article>
            );
          })}
          {pages > 1 && (
            <div className="between">
              <button
                disabled={query.page === 1}
                onClick={() => reset({ page: query.page - 1 })}
              >
                Previous
              </button>
              {query.page} / {pages}
              <button
                disabled={query.page >= pages}
                onClick={() => {
                  reset({ page: query.page + 1 });
                  desk.current?.scrollIntoView();
                }}
              >
                Next
              </button>
            </div>
          )}
        </div>
        <PracticeDivider width={width} resize={resize} />
        <aside className="reference card" aria-label="Study reference">
          <div className="between">
            <button
              className="return-questions"
              onClick={() => showReader(false)}
            >
              ← Questions
            </button>
            <b>
              {tab === "Discuss"
                ? "Question discussion"
                : tab === "General chat"
                  ? "General chat"
                  : label || "Study reference"}
            </b>
            <div>
              <button
                aria-label="Decrease reading size"
                disabled={font <= 14}
                onClick={() => setFont(font - 1)}
              >
                A−
              </button>
              <button
                aria-label="Increase reading size"
                disabled={font >= 24}
                onClick={() => setFont(font + 1)}
              >
                A+
              </button>
              {label && tab !== "Discuss" && tab !== "General chat" && (
                <button
                  aria-pressed={!!pinned}
                  onClick={() => pin(pinned ? undefined : dest)}
                >
                  {pinned ? "Unpin" : "Pin"}
                </button>
              )}
              <button className="expand-notes" onClick={() => setWide(!wide)}>
                {wide ? "Split view" : "Expand"}
              </button>
            </div>
          </div>
          <div ref={referenceTabs} className="reference-tabs">
            {referenceOptions.map((name) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {!auth ? (
            <button className="primary" onClick={login}>
              Sign in for notes and discussion
            </button>
          ) : (
            <>
              <div
                className="reference-body"
                style={{ fontSize: font }}
                hidden={tab !== "Notes"}
                key={path}
              >
                {label ? (
                  <>
                    {subject?.subtopics.some((s) =>
                      s.children.some((m) => m.id === scope.subtopic_id),
                    ) && <NotesCheck id={scope.subtopic_id!} />}
                    <StudyNotes
                      path={path}
                      scope={scope}
                      label={label}
                      onYear={(year) => {
                        setTopic(scope.topic_id);
                        setSub(scope.subtopic_id);
                        setFilter("All");
                        reset({
                          ...defaults,
                          year_from: year,
                          year_to: year,
                        });
                      }}
                    />
                  </>
                ) : (
                  <p>Select a subject or a tagged question to view notes.</p>
                )}
              </div>
              <div
                className="reference-body"
                hidden={tab !== "General chat"}
                style={{ fontSize: font }}
              >
                <Reader inline target={{}} close={() => setTab("Notes")} />
              </div>
              {!csat && tab === "Current affairs" && (
                <div className="reference-body" style={{ fontSize: font }}>
                  {label ? (
                    <News key={path} path={path} label={label} />
                  ) : (
                    "Select a subject to find related news."
                  )}
                </div>
              )}
              <div
                className="reference-body"
                style={{ fontSize: font }}
                hidden={tab !== "Discuss"}
                key={"q" + current?.id}
              >
                {current ? (
                  <Reader
                    inline
                    target={{ ...dest, question: current }}
                    close={() => setTab("Notes")}
                  />
                ) : (
                  "Select a question to discuss."
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export function Reader({
  target: t,
  close,
  inline,
}: {
  inline?: boolean;
  target: Target;
  close: () => void;
}) {
  const { auth, tree } = useStudy();
  const topic = tree.find((s) => s.id === t.topic_id);
  const name =
    topic?.subtopics
      .flatMap((s) => [s, ...s.children])
      .find((s) => s.id === t.subtopic_id)?.name || topic?.name;
  const [note, setNote] = useState<TopicNoteResponse | null>(null),
    [chat, setChat] = useState(!!inline || !!t.question);
  const [messages, setMessages] = useState<ChatMessage[]>([]),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState("");
  async function load(refresh = false) {
    if (!auth || !t.topic_id) return;
    setBusy(true);
    setProblem("");
    try {
      setNote(
        await (t.subtopic_id ? fetchSubtopicNotes : fetchTopicNotes)(
          t.subtopic_id || t.topic_id,
          loadLLMSettings(),
          refresh,
        ),
      );
    } catch (e) {
      setProblem(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function ask(content: string) {
    if (!auth || busy) return;
    if (!content) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setBusy(true);
    setProblem("");
    try {
      const res = await sendChat(
        {
          messages: next,
          topic_id: t.topic_id || undefined,
          subtopic_id: t.subtopic_id || undefined,
          question_id: t.question?.id,
        },
        loadLLMSettings(),
      );
      setMessages([...next, { role: "assistant", content: res.reply }]);
    } catch (e) {
      setProblem(String(e));
    } finally {
      setBusy(false);
    }
  }
  const body = (
    <>
      {!inline && <h2>{t.question ? "Question discussion" : name}</h2>}
      {inline && !t.question && (
        <div className="between">
          <small>
            Ask anything. This chat is independent of your selected question and
            subject.
          </small>
          {!!messages.length && (
            <button
              disabled={busy}
              onClick={() => {
                setMessages([]);
                setProblem("");
              }}
            >
              New chat
            </button>
          )}
        </div>
      )}
      {!inline && !t.question && (
        <div className="row">
          <button onClick={() => setChat(false)}>Notes</button>
          <button onClick={() => setChat(true)}>AI discussion</button>
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {chat ? (
        <>
          {t.question && (
            <section className="discussion-question">
              <p>{t.question.question_text}</p>
              {Object.entries(t.question.options || {}).map(([key, v]) => (
                <p key={key}>
                  {key}. {v}
                </p>
              ))}
            </section>
          )}
          {messages.map((m, i) => (
            <section key={i} className={m.role}>
              <b>{m.role === "user" ? "You" : "AI mentor"}</b>
              <MarkdownView content={m.content} />
            </section>
          ))}
          {t.question && (
            <div className="prompt-list">
              {[
                "Explain each option",
                "How can I eliminate options?",
                "What should I write in my notes?",
                "Give me a similar question",
              ].map((prompt) => (
                <button
                  key={prompt}
                  disabled={busy}
                  onClick={() => ask(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = String(
                new FormData(e.currentTarget).get("message") || "",
              ).trim();
              if (!busy && text) {
                e.currentTarget.reset();
                void ask(text);
              }
            }}
          >
            <textarea
              required
              name="message"
              placeholder={
                inline && !t.question
                  ? "Ask anything…"
                  : "Ask about the concept or elimination strategy"
              }
            />
            <button disabled={busy} className="primary">
              {busy ? "Thinking…" : "Send"}
            </button>
          </form>
        </>
      ) : (
        <>
          {note && (
            <>
              <MarkdownView content={note.content_markdown} />
              <small>
                {note.model_name} · {new Date(note.updated_at).toLocaleString()}
              </small>
            </>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => load(!!note)}
          >
            {busy
              ? "Preparing notes…"
              : note
                ? "Regenerate notes"
                : "Open or generate notes"}
          </button>
        </>
      )}
    </>
  );
  return inline ? (
    body
  ) : (
    <Modal wide close={close}>
      {body}
    </Modal>
  );
}
