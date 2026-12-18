import { useEffect, useState, useRef, useLayoutEffect } from "react";
import {
  fetchSubtopicNotes,
  fetchTopicNotes,
  loadLLMSettings,
  request,
  TopicNoteResponse,
} from "./api";
import { Target, useStudy } from "./study";
import { MarkdownView } from "./MarkdownView";

type Props = { path: string; label: string };
const readingPositions = new WeakMap<
  object,
  Map<string, { top: number; open: boolean[] }>
>();
type Article = {
  summary: string;
  published_date: string;
  source_name: string;
};

function useReference<T>(path: string) {
  const { auth } = useStudy();
  const [result, setResult] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<T>("/api/ai/" + path, {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + auth?.token },
    })
      .then(setResult)
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e));
      });
    return () => controller.abort();
  }, [path, auth?.token]);
  return { result, error };
}

export function News({ path, label }: Props) {
  const { result, error } = useReference<Article[]>("news/" + path);
  return (
    <>
      <p>Recent current affairs for {label}</p>
      <small>
        Highlights from recent PIB and RBI releases, up to 30 days old.
      </small>
      {error ? (
        <p role="alert">{error}</p>
      ) : !result ? (
        <p role="status">Reading recent releases...</p>
      ) : !result.length ? (
        <p>No recent releases matched this topic. Try a broader subject.</p>
      ) : (
        result.map((article) => (
          <article key={article.summary}>
            <small>
              {article.source_name} &middot; {article.published_date}
            </small>
            <p>{article.summary}</p>
          </article>
        ))
      )}
    </>
  );
}

export function StudyNotes({
  path,
  scope,
  label,
  onYear,
}: Props & { scope: Target; onYear: (year: number) => void }) {
  const { auth, data } = useStudy();
  const { result, error } = useReference<{ note: TopicNoteResponse | null }>(
    "reference/" + path,
  );
  const [generated, setGenerated] = useState<TopicNoteResponse>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const note = generated || result?.note;
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const content = body.current;
    const panel = content?.parentElement;
    if (!auth || !note || !panel || !content) return;
    const key = path + note.updated_at;
    const positions = readingPositions.get(auth) || new Map();
    readingPositions.set(auth, positions);
    const details = Array.from(content.querySelectorAll("details"));
    const storageKey = "reading-" + data.user_id + "-" + key;
    let saved = positions.get(key);
    if (!saved) {
      try {
        saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      } catch {}
    }
    if (saved) {
      details.forEach((d, i) => {
        d.open = saved.open[i] ?? d.open;
      });
      panel.scrollTop = saved.top;
    }
    const save = () => {
      if (panel.clientHeight) {
        positions.set(key, {
          top: panel.scrollTop,
          open: details.map((d) => d.open),
        });
        try {
          localStorage.setItem(storageKey, JSON.stringify(positions.get(key)));
        } catch {}
      }
    };
    panel.addEventListener("scroll", save);
    content.addEventListener("toggle", save, true);
    return () => {
      panel.removeEventListener("scroll", save);
      content.removeEventListener("toggle", save, true);
    };
  }, [auth, path, note, data.user_id]);
  async function generate() {
    if (!auth || !scope.topic_id) return;
    setBusy(true);
    setProblem("");
    try {
      const load = scope.subtopic_id ? fetchSubtopicNotes : fetchTopicNotes;
      setGenerated(
        await load(
          scope.subtopic_id || scope.topic_id,
          auth.token,
          loadLLMSettings(),
          !!note,
        ),
      );
    } catch (e) {
      setProblem(String(e));
    } finally {
      setBusy(false);
    }
  }
  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p>Opening saved notes…</p>;
  const sections =
    note?.content_markdown.split(/(?=^## )/m).filter((s) => s.trim()) || [];
  return (
    <>
      {note ? (
        <div ref={body}>
          <small>
            {note.model_name} · {new Date(note.updated_at).toLocaleDateString()}{" "}
            · {note.pyq_summary.total_questions} PYQs
          </small>
          {!!note.pyq_summary.years?.length && (
            <details>
              <summary>Find questions by year</summary>
              <div className="prompt-list">
                {note.pyq_summary.years.map(({ year, count }) => (
                  <button key={year} onClick={() => onYear(year)}>
                    {year} · {count}
                  </button>
                ))}
              </div>
            </details>
          )}
          {sections.map((section, i) => {
            if (!section.startsWith("## "))
              return <MarkdownView key={i} content={section} />;
            const [title, ...body] = section.slice(3).split("\n");
            return (
              <details
                key={title}
                open={i === 0 || /quick revision/i.test(title)}
              >
                <summary>{title}</summary>
                <MarkdownView content={body.join("\n")} />
              </details>
            );
          })}
        </div>
      ) : (
        <>
          <h3>Study {label}</h3>
          <p>
            Generate a reference from past questions, with concepts, common
            traps and a short summary for your notebook. Saved notes reopen
            automatically.
          </p>
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
      <button className="primary" disabled={busy} onClick={generate}>
        {busy
          ? "Preparing notes…"
          : note
            ? "Regenerate notes"
            : "Generate notes"}
      </button>
    </>
  );
}
