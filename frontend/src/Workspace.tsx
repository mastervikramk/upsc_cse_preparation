import { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Bookmark,
  BookMarked,
  CalendarDays,
  ChartNoAxesCombined,
  CircleAlert,
  Command,
  CornerDownLeft,
  Moon,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Timer,
  X,
} from "lucide-react";
import { request } from "./api";
import { useStudy, Modal, Task, Target } from "./study";
import { useReorder } from "./navigation";

export const paperNames: Record<string, string> = {
  prelims_gs: "Prelims · GS I",
  csat: "Prelims · GS II",
  essay: "Mains · Essay",
  gs1: "Mains · GS I",
  gs2: "Mains · GS II",
  gs3: "Mains · GS III",
  gs4: "Mains · GS IV",
};

const scheme = window.matchMedia("(prefers-color-scheme: dark)");
function readTheme() {
  const saved = localStorage.getItem("prep.theme");
  return saved === "light" || saved === "dark"
    ? saved
    : scheme.matches
      ? "dark"
      : "light";
}
document.documentElement.dataset.theme = readTheme();
export function Appearance() {
  const [theme, setTheme] = useState(readTheme);
  const dark = theme === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const sync = () => setTheme(readTheme());
    window.addEventListener("storage", sync);
    scheme.addEventListener("change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      scheme.removeEventListener("change", sync);
    };
  }, []);
  return (
    <button
      className="theme-switch"
      aria-pressed={dark}
      aria-label={label}
      title={label}
      onClick={() => {
        const next = dark ? "light" : "dark";
        localStorage.setItem("prep.theme", next);
        setTheme(next);
      }}
    >
      {dark ? <Moon key="moon" /> : <Sun key="sun" />}
      <span>Dark mode</span>
      <i data-dark={dark} />
    </button>
  );
}

export function useStart() {
  const { go, openFocus } = useStudy();
  return (task: Task) => {
    if (task.kind === "timer") return openFocus();
    const paperKey = task.paper || undefined;
    if (task.kind === "due")
      return go("Practice", { paperKey, filter: "Revision" });
    if (task.sheet)
      return go("My Study", {
        view: "Revision",
        sheet: task.subtopic_id ?? undefined,
        paperKey,
      });
    if (!task.topic_id && !task.subtopic_id) {
      openFocus(task.id ?? undefined);
      return;
    }
    go("Practice", {
      paperKey,
      topic_id: task.topic_id,
      subtopic_id: task.subtopic_id,
      filter: task.kind === "retry" ? "Mistakes" : undefined,
      notes: task.kind === "study",
    });
  };
}

const tools = [
  ["Past questions", BookOpen, "Explore PYQs"],
  ["Notes", BookMarked, "Read by topic"],
  ["Revision", RotateCcw, "Review due work"],
  ["Planner", CalendarDays, "Organise your week"],
  ["Bookmarks", Bookmark, "Saved questions"],
  ["Mistakes", CircleAlert, "Retry missed PYQs"],
  ["Focus", Timer, "Start a session"],
  ["Weekly review", ChartNoAxesCombined, "See your results"],
] as const;
function useTools() {
  const { go, auth, login, csat, paperKey, openFocus } = useStudy();
  const prelims = paperKey === "prelims_gs" || csat;
  return tools
    .filter(([label]) => label !== "Mistakes" || prelims)
    .map(([label, Icon, hint]) => ({
      label,
      Icon,
      hint,
      run: () => {
        if (!auth && label !== "Past questions") return login();
        switch (label) {
          case "Focus":
            return openFocus();
          case "Notes":
            return go("Practice", { paperKey, notes: true });
          case "Bookmarks":
            return go(
              "Practice",
              prelims ? { filter: label } : { paperKey, saved: true },
            );
          case "Mistakes":
            return go("Practice", { filter: label });
          case "Revision":
          case "Planner":
          case "Weekly review":
            return go("My Study", { view: label });
          default:
            return go("Practice");
        }
      },
    }));
}
export function FavouriteTools() {
  const { data } = useStudy();
  const all = useTools();
  const key = "prep.pins." + data.user_id;
  const [pins, setPins] = useState<string[]>(() => {
    const fallback = [
      "Past questions",
      "Notes",
      "Revision",
      "Planner",
      "Bookmarks",
    ];
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return Array.isArray(saved)
        ? saved.filter((label) => tools.some((t) => t[0] === label))
        : fallback;
    } catch {
      return fallback;
    }
  });
  const [edit, show] = useState(false);
  const list = useReorder<HTMLDivElement>(pins.join());
  const visible = pins.flatMap((label) => all.filter((t) => t.label === label));
  function save(next: string[]) {
    localStorage.setItem(key, JSON.stringify(next));
    setPins(next);
  }
  function move(index: number, offset: number) {
    const next = pins.slice();
    const from = pins.indexOf(visible[index].label);
    const to = pins.indexOf(visible[index + offset].label);
    [next[from], next[to]] = [next[to], next[from]];
    save(next);
  }
  return (
    <section className="toolbox" data-panel="tools">
      <div className="section-head">
        <h2>Study tools</h2>
        <button className="text-action" onClick={() => show(true)}>
          <SlidersHorizontal /> Customise
        </button>
      </div>
      <div className="quick-tools" ref={list}>
        {visible.map(({ label, Icon, hint, run }) => (
          <button key={label} onClick={run}>
            <span className="tool-icon">
              <Icon />
            </span>
            <span>
              {label}
              <small>{hint}</small>
            </span>
            <ArrowUpRight />
          </button>
        ))}
        {!visible.length && (
          <button onClick={() => show(true)}>
            <Pin /> Pin a study tool
          </button>
        )}
      </div>
      {edit && (
        <Modal close={() => show(false)}>
          <h2>Study tools</h2>
          <p>Pin and reorder shortcuts on this device.</p>
          <div className="pin-menu">
            {[...visible, ...all.filter((t) => !pins.includes(t.label))].map(
              ({ label, Icon, run }) => {
                const index = visible.findIndex((t) => t.label === label);
                return (
                  <div key={label}>
                    <button
                      onClick={() => {
                        show(false);
                        run();
                      }}
                    >
                      <Icon />
                      {label}
                    </button>
                    {index >= 0 && (
                      <>
                        <button
                          disabled={!index}
                          aria-label={"Move " + label + " up"}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp />
                        </button>
                        <button
                          disabled={index === visible.length - 1}
                          aria-label={"Move " + label + " down"}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown />
                        </button>
                      </>
                    )}
                    <button
                      aria-label={(index === -1 ? "Pin " : "Unpin ") + label}
                      onClick={() =>
                        save(
                          index === -1
                            ? [...pins, label]
                            : pins.filter((p) => p !== label),
                        )
                      }
                    >
                      {index === -1 ? <Pin /> : <PinOff />}
                    </button>
                  </div>
                );
              },
            )}
          </div>
          <button className="primary" onClick={() => show(false)}>
            Done
          </button>
        </Modal>
      )}
    </section>
  );
}

type Hit = Target & { kind: string; title: string; paper: string };
export function UniversalSearch({ close }: { close: () => void }) {
  const [q, set] = useState("");
  const [hits, results] = useState<Hit[]>([]);
  const [at, select] = useState(0);
  const [status, note] = useState("");
  const { go } = useStudy();
  const term = q.trim();
  const local = useTools().filter((t) =>
    (t.label + " " + t.hint).toLowerCase().includes(term.toLowerCase()),
  );
  const rows = [
    ...local.map((t) => ({
      label: t.label,
      detail: "Study tool",
      Icon: t.Icon,
      run: t.run,
    })),
    ...hits.map((h) => ({
      label: h.title,
      detail: h.kind + " · " + paperNames[h.paper],
      Icon: h.kind === "Question" ? BookOpen : BookMarked,
      run: () =>
        go(h.kind === "Subject" ? "Syllabus" : "Practice", {
          paperKey: h.paper,
          topic_id: h.topic_id,
          subtopic_id: h.subtopic_id,
          subject: h.kind === "Subject" ? h.title : undefined,
          question_id: h.question_id,
          notes: h.kind === "Notes",
        }),
    })),
  ];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    results([]);
    select(0);
    note("");
    if (term.length < 2) return;
    note("Searching…");
    const timer = setTimeout(
      () =>
        request<Hit[]>("/api/search?q=" + encodeURIComponent(term), {
          signal: controller.signal,
        })
          .then((r) => {
            if (!controller.signal.aborted) {
              results(r);
              note("");
            }
          })
          .catch(() => {
            if (!controller.signal.aborted)
              note("Couldn’t search. Change your query and try again.");
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);
  function choose(i: number) {
    if (rows[i]) {
      close();
      rows[i].run();
    }
  }
  return (
    <Modal close={close}>
      <div className="command-box">
        <h2>Search</h2>
        <div className="search-field">
          <Search />
          <input
            autoFocus
            aria-label="Search everything"
            placeholder="Questions, subjects, notes or tools"
            value={q}
            maxLength={100}
            onChange={(e) => set(e.target.value)}
            role="combobox"
            aria-expanded={true}
            aria-controls="results"
            aria-activedescendant={rows[at] ? "hit-" + at : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                choose(at);
              } else if (
                rows.length &&
                ["ArrowDown", "ArrowUp"].includes(e.key)
              ) {
                e.preventDefault();
                select(
                  (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
                    rows.length,
                );
              }
            }}
          />
          {q && (
            <button aria-label="Clear search" onClick={() => set("")}>
              <X />
            </button>
          )}
        </div>
        <div
          className="command-list"
          role="listbox"
          id="results"
          aria-label="Results"
          ref={list}
        >
          {rows.map(({ Icon, label, detail }, i) => (
            <button
              tabIndex={-1}
              key={i}
              id={"hit-" + i}
              role="option"
              aria-selected={i === at}
              onClick={() => choose(i)}
            >
              <Icon />
              <span>
                <small>{detail}</small>
                {label}
              </span>
              {at === i ? <CornerDownLeft /> : <ArrowRight />}
            </button>
          ))}
        </div>
        <small role="status">
          {status ||
            (!rows.length
              ? term.length < 2
                ? "Enter at least two letters."
                : "No matching study material."
              : "↑ ↓ to navigate · Enter to open · Esc to close")}
        </small>
      </div>
    </Modal>
  );
}
export function SearchButton({ show }: { show: () => void }) {
  return (
    <button
      className="open-search"
      title="Search"
      aria-label="Open search"
      onClick={show}
    >
      <Search />
      <span>Search anything…</span>
      <kbd>{navigator.platform.includes("Mac") ? <Command /> : "Ctrl"} K</kbd>
    </button>
  );
}
