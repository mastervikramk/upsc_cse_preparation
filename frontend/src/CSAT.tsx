import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { request } from "./api";
import { PageTitle, useStudy } from "./study";
import "./CSAT.css";
import { Figure, Progress } from "./Motion";
import { useIndicator } from "./navigation";

type Paper = { year: number; paper: number; key: number };
const blank = "-".repeat(80);
const count = (value = blank) => value.replace(/-/g, "").length;

export function CSAT() {
  const { auth, go, login } = useStudy();
  const [papers, setPapers] = useState<Paper[]>();
  const [sheets, setSheets] = useState<Record<string, string>>({});
  const [year, choose] = useState(Number(localStorage.getItem("csat-year")));
  const [ready, setReady] = useState(!auth);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [block, section] = useState(0);
  const [key, showKey] = useState(false);
  const [page, turn] = useState(1);
  const [keyPage, turnKey] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [broken, setBroken] = useState("");
  useEffect(() => {
    let active = true;
    request<Paper[]>("/api/csat/papers")
      .then((rows) => {
        if (active) setPapers(rows);
      })
      .catch((e) => {
        if (active) fail(String(e));
      });
    if (auth)
      request<Record<string, string>>("/api/csat/sheets", {})
        .then((rows) => {
          if (active) {
            setSheets(rows);
            setReady(true);
          }
        })
        .catch((e) => {
          if (active) fail(String(e));
        });
    return () => {
      active = false;
    };
  }, [auth?.id]);
  const tabs = useIndicator<HTMLDivElement>(String(!!papers) + key);
  const paper = papers?.find((p) => p.year === year) || papers?.[0];
  if (!paper)
    return (
      <section className="card">
        <PageTitle>
          <h1>CSAT</h1>
        </PageTitle>
        <p>
          {error ||
            (papers ? "No local CSAT papers available." : "Loading papers…")}
        </p>
        <button onClick={() => go("Practice")}>Back to Practice</button>
      </section>
    );
  const y = paper.year;
  const answers = sheets[y] || blank;
  const number = key ? keyPage : page;
  const change = key ? turnKey : turn;
  const total = key ? paper.key : paper.paper;
  const url = "/api/csat/papers/" + y + "/" + (key ? "key" : "paper");
  const src = url + "/" + number;
  async function mark(i: number, choice: string) {
    if (!auth) return login();
    if (!ready || busy) return;
    const next =
      answers.slice(0, i) +
      (answers[i] === choice ? "-" : choice) +
      answers.slice(i + 1);
    wait(true);
    fail("");
    try {
      await request("/api/csat/sheets/" + y, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ answers: next }),
      });
      setSheets((prev) => ({ ...prev, [y]: next }));
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack csat" data-panel="reader">
      <div className="between">
        <div>
          <small>PRELIMS · GS PAPER II</small>
          <PageTitle>
            <h1>CSAT practice</h1>
          </PageTitle>
        </div>
        <button onClick={() => go("Practice")}>
          <ArrowLeft />
          Interactive practice
        </button>
      </div>
      <div className="csat-controls" ref={tabs}>
        <select
          aria-label="CSAT year"
          value={y}
          onChange={(e) => {
            choose(+e.target.value);
            localStorage.setItem("csat-year", e.target.value);
            turn(1);
            turnKey(1);
            showKey(false);
            section(0);
            setZoom(100);
          }}
        >
          {papers?.map((p) => (
            <option key={p.year} value={p.year}>
              {p.year}
              {sheets[p.year] ? " · " + count(sheets[p.year]) + "/80" : ""}
            </option>
          ))}
        </select>
        <button aria-pressed={!key} onClick={() => showKey(false)}>
          Question paper
        </button>
        <button
          disabled={!paper.key}
          aria-pressed={key}
          onClick={() => showKey(true)}
        >
          Answer key
        </button>
        <a href={url} target="_blank" rel="noreferrer">
          <Download size={16} /> Open PDF
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="csat-layout">
        <section className="card csat-reader">
          <div className="csat-controls">
            <button
              aria-label="Previous page"
              disabled={number === 1}
              onClick={() => change(number - 1)}
            >
              <ChevronLeft />
            </button>
            <select
              aria-label="Page number"
              value={number}
              onChange={(e) => change(+e.target.value)}
            >
              {Array.from({ length: total }, (_, i) => (
                <option key={i} value={i + 1}>
                  Page {i + 1} / {total}
                </option>
              ))}
            </select>
            <button
              aria-label="Next page"
              disabled={number === total}
              onClick={() => change(number + 1)}
            >
              <ChevronRight />
            </button>
            <button
              aria-label="Zoom out"
              disabled={zoom <= 75}
              onClick={() => setZoom(zoom - 25)}
            >
              <ZoomOut />
            </button>
            <button onClick={() => setZoom(100)}>{zoom}%</button>
            <button
              aria-label="Zoom in"
              disabled={zoom >= 300}
              onClick={() => setZoom(zoom + 25)}
            >
              <ZoomIn />
            </button>
          </div>
          <div className="csat-page" key={src}>
            {broken === src ? (
              <p>
                Page unavailable. <a href={url}>Open the PDF</a>
              </p>
            ) : (
              <img
                alt={
                  y +
                  " CSAT " +
                  (key ? "answer key" : "question paper") +
                  ", page " +
                  number
                }
                src={src}
                style={{ width: zoom + "%" }}
                onLoad={(e) => e.currentTarget.classList.add("loaded")}
                onError={() => setBroken(src)}
              />
            )}
          </div>
        </section>
        <aside className="card csat-sheet">
          <div className="between">
            <h2>Answer sheet</h2>
            <b>
              <Figure id="csat.answered" value={count(answers)} />
              /80
            </b>
          </div>
          <Progress id="csat.meter" max={80} value={count(answers)} />
          {key ? (
            <p>
              Match the booklet series on the cover before checking your
              answers. Keys are unverified.
            </p>
          ) : (
            <p>
              Use rough paper for working. Select an answer again to clear it.
            </p>
          )}
          {!auth && (
            <button className="primary" onClick={login}>
              Sign in to save answers
            </button>
          )}
          <div className="csat-controls">
            {Array.from({ length: 8 }, (_, i) => (
              <button
                key={i}
                aria-pressed={block === i}
                onClick={() => section(i)}
              >
                {i * 10 + 1}–{i * 10 + 10}
              </button>
            ))}
          </div>
          {Array.from({ length: 10 }, (_, n) => {
            const i = block * 10 + n;
            return (
              <div className="csat-choice" key={i}>
                <b>{i + 1}</b>
                {["A", "B", "C", "D"].map((c) => (
                  <button
                    key={c}
                    disabled={busy || !ready}
                    aria-label={"Question " + (i + 1) + " option " + c}
                    aria-pressed={answers[i] === c}
                    onClick={() => mark(i, c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            );
          })}
          {auth && (
            <small role="status">
              {busy
                ? "Saving…"
                : !ready
                  ? "Answer sheet unavailable"
                  : error
                    ? "Changes not saved"
                    : "Answers saved to your account"}
            </small>
          )}
        </aside>
      </div>
    </div>
  );
}
