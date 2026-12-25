import { useEffect, useRef, useState } from "react";
import {
  Home as House,
  CalendarDays,
  LibraryBig,
  NotebookPen,
  ChartNoAxesCombined,
  Settings,
  Star,
  LogOut,
  X,
  CheckCircle,
} from "lucide-react";
import {
  fetchFullTree,
  fetchTopicSummary,
  fetchProgress,
  toggleProgress,
  Preparation,
  ProgressChange,
  FullTopicTree,
  TopicSummaryRow,
  authRequest,
  AuthSession,
} from "./api";
import {
  Page,
  Study,
  empty,
  study,
  Target,
  Data,
  ist,
  duration,
} from "./study";
import { Account } from "./Account";
import { Home, MyStudy } from "./Dashboard";
import { FloatingTimer, Milestones } from "./FocusTools";
import { useActivity, pendingActivity } from "./activity";
import { Practice, Reader } from "./Library";
import { Syllabus } from "./Syllabus";
import { Mains } from "./Mains";
import { CSAT } from "./CSAT";
import { Companion, badges } from "./Companion";
import "@fontsource-variable/outfit";
import "@fontsource-variable/dm-sans";

const nav = [
  ["Home", House],
  ["Syllabus", LibraryBig],
  ["Practice", NotebookPen],
  ["My Study", ChartNoAxesCombined],
] as const;
function current(): Page {
  const hash = location.hash.slice(1);
  if (["Planner", "Progress", "My%20Study", "MyStudy"].includes(hash))
    return "My Study";
  return nav.find(([p]) => p === hash)?.[0] || "Home";
}
export default function App({ initial }: { initial: AuthSession | null }) {
  const [mode, setMode] = useState(
    () => localStorage.getItem("prep.mode") || "Prelims",
  );
  const mains = mode === "Mains",
    csat = mode === "CSAT";
  function selectMode(next: string) {
    if (next === mode) return;
    localStorage.setItem("prep.mode", next);
    setMode(next);
    setFocusScope({});
    go(page);
  }
  const [auth, setAuth] = useState(initial);
  const [tree, setTree] = useState<FullTopicTree[]>([]),
    [summary, setSummary] = useState<TopicSummaryRow[]>([]);
  const [page, setPage] = useState<Page>(current),
    [target, setTarget] = useState<Target>(history.state || {});
  const [data, setData] = useState<Data>(empty),
    [done, setDone] = useState(new Set<number>());
  const [account, showAccount] = useState(false),
    [menu, setMenu] = useState(false);
  const [stages, setStages] = useState<Record<number, Preparation>>({});
  const [reading, setReading] = useState<Target | null>(null);
  const [focusScope, setFocusScope] = useState<Target>({});
  const [milestones, showMilestones] = useState(false);
  const seenAwards = useRef<Set<string> | undefined>(undefined);
  const [problem, error] = useState(""),
    [message, notify] = useState("");
  const version = useRef(0),
    today = useRef("");
  useActivity(
    auth,
    reading?.topic_id,
    reading?.subtopic_id,
    !!reading && !account && !data.sessions.some((s) => !s.ended),
  );
  const currentPaper = useRef(csat);
  currentPaper.current = csat;
  const activeUser = useRef(auth?.id);
  activeUser.current = auth?.id;
  function go(p: Page, t: Target = {}) {
    history.pushState(t, "", "#" + p.replace(" ", ""));
    setPage(p);
    setTarget(t);
    setMenu(false);
    window.scrollTo(0, 0);
  }
  function login() {
    showAccount(true);
    setMenu(false);
  }
  function read(t: Target) {
    if (auth) setReading(t);
    else login();
  }
  function changeUser(a: AuthSession | null) {
    version.current++;
    today.current = "";
    setAuth(a);
    setData(empty);
    setDone(new Set());
    setStages({});
    setMenu(false);
    setReading(null);
    seenAwards.current = undefined;
    showMilestones(false);
    error("");
    notify("");
    if (!a) go("Home");
  }
  async function refresh() {
    if (
      !auth ||
      activeUser.current !== auth.id ||
      currentPaper.current !== csat
    )
      return;
    const v = ++version.current;
    try {
      const [d, progress] = await Promise.all([
        study<Data>(auth, csat ? "dashboard?csat=true" : "dashboard"),
        fetchProgress(),
      ]);
      if (version.current !== v || currentPaper.current !== csat) return;
      today.current = d.today;
      if (
        seenAwards.current &&
        localStorage.getItem("milestones-" + d.user_id) === "on"
      ) {
        const earned = d.awards.filter((a) => !seenAwards.current!.has(a.code));
        if (earned.length)
          notify(
            earned
              .map((a) => badges.find((b) => b[0] === a.code)?.[1] || a.code)
              .join(" · "),
          );
      }
      seenAwards.current = new Set(d.awards.map((a) => a.code));
      setData(d);
      setDone(new Set(progress.completed_subtopic_ids));
      setStages(progress.stages);
    } catch (e) {
      if (version.current === v) {
        if (String(e).includes("Unauthorized") || String(e).includes("401"))
          changeUser(null);
        error(String(e));
      }
    }
  }
  async function post(path: string, body: unknown, msg?: string) {
    if (!auth) {
      login();
      return false;
    }
    try {
      error("");
      const res = await study<{ seconds?: number }>(auth, path, body);
      if (activeUser.current !== auth.id) return false;
      if (msg)
        notify(
          msg +
            (res.seconds !== undefined ? " · " + duration(res.seconds) : ""),
        );
      await refresh();
      return true;
    } catch (e) {
      error(String(e));
      return false;
    }
  }
  async function toggle(id: number, change: ProgressChange) {
    if (!auth) {
      login();
      return false;
    }
    try {
      await toggleProgress(id, change);
      await refresh();
      notify(
        "stage" in change ? "Syllabus progress saved" : "Confidence updated",
      );
      return true;
    } catch (e) {
      error(String(e));
      return false;
    }
  }
  useEffect(() => {
    let active = true;
    setTree([]);
    fetchFullTree(csat)
      .then((tree) => {
        if (active) setTree(tree);
      })
      .catch((e) => error(String(e)));
    fetchTopicSummary()
      .then(setSummary)
      .catch((e) => error(String(e)));
    function back() {
      setPage(current());
      setTarget(history.state || {});
      setMenu(false);
    }
    window.addEventListener("popstate", back);
    return () => {
      active = false;
      window.removeEventListener("popstate", back);
    };
  }, [csat]);
  useEffect(() => {
    refresh();
    function resume() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(() => {
      if (ist() !== today.current) refresh();
    }, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [auth, csat]);
  useEffect(() => {
    if (page === "My Study" || page === "Home")
      void pendingActivity().then(refresh);
  }, [page]);
  useEffect(() => {
    if (!menu) return;
    function dismiss(e: PointerEvent) {
      if (!(e.target as Element).closest(".profile-popover,.avatar"))
        setMenu(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => notify(""), 2600);
    return () => clearTimeout(id);
  }, [message]);
  const access = auth || ["Home", "Practice", "Syllabus"].includes(page);
  const links = nav.map(([label, Icon]) => (
    <button
      key={label}
      className={label === page ? "active" : ""}
      aria-current={label === page ? "page" : undefined}
      onClick={() => go(label)}
    >
      <Icon />
      {label}
    </button>
  ));
  return (
    <Study.Provider
      value={{
        auth,
        data,
        tree,
        csat,
        selectMode,
        summary,
        done,
        stages,
        target,
        go,
        practiceTheme: (paper, topic, id) => {
          const isMains = paper !== "prelims_gs" && paper !== "csat";
          const next = isMains
            ? "Mains"
            : paper === "csat"
              ? "CSAT"
              : "Prelims";
          localStorage.setItem("prep.mode", next);
          if (isMains) localStorage.setItem("prep.paper", paper);
          setMode(next);
          setFocusScope({});
          go(
            "Practice",
            isMains
              ? { filter: paper, subtopic_id: id }
              : { topic_id: topic, subtopic_id: id },
          );
        },
        post,
        login,
        read,
        toggle,
        accountOpen: account,
        setFocusScope,
        error,
        problem,
      }}
    >
      <div className="shell">
        <aside className="rail">
          <button className="brand" onClick={() => go("Home")}>
            <span>
              <Star fill="#ffbf52" stroke="#141311" />
            </span>
            UPSC Prep
          </button>
          <nav>{links}</nav>
        </aside>
        <div className="workspace">
          <header className="top">
            <div className="date">
              <CalendarDays />
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: "Asia/Kolkata",
              })}
            </div>
            <button className="mobile-brand" onClick={() => go("Home")}>
              <Star fill="#ffbf52" stroke="#141311" />
              UPSC Prep
            </button>
            <div className="row">
              {auth ? (
                <>
                  {data.server_time && <FloatingTimer scope={focusScope} />}
                  <button
                    className="avatar"
                    aria-label="Profile menu"
                    aria-expanded={menu}
                    onClick={() => setMenu(!menu)}
                  >
                    {auth.username[0].toUpperCase()}
                  </button>
                  {menu && (
                    <div className="profile-popover card">
                      <b>{auth.username}</b>
                      <button onClick={login}>
                        <Settings /> Settings
                      </button>
                      <button
                        onClick={() => {
                          setMenu(false);
                          showMilestones(true);
                        }}
                      >
                        Milestones
                      </button>
                      <button
                        onClick={() => {
                          void authRequest("logout")
                            .then(() => changeUser(null))
                            .catch((e) => error(String(e)));
                        }}
                      >
                        <LogOut />
                        Sign out
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <button className="primary" onClick={login}>
                  Sign in
                </button>
              )}
            </div>
          </header>
          <div className="exam-mode" role="group" aria-label="Exam mode">
            {["Prelims", "CSAT", "Mains"].map((label) => (
              <button
                key={label}
                aria-pressed={mode === label}
                onClick={() => selectMode(label)}
              >
                {label}
              </button>
            ))}
          </div>
          {problem && (
            <div role="alert" className="error-banner">
              {problem}
              <button aria-label="Dismiss error" onClick={() => error("")}>
                <X />
              </button>
            </div>
          )}
          <main
            data-page={page}
            key={mode + page + JSON.stringify(target) + auth?.username}
          >
            {!access ? (
              <section className="card locked">
                <Companion />
                <h1>{page}</h1>
                <p>
                  Sign in to see your progress and personalised revision queue.
                </p>
                <button className="primary" onClick={login}>
                  Sign in with email
                </button>
              </section>
            ) : auth && !data.server_time ? (
              <p>Loading your workspace…</p>
            ) : mains ? (
              <Mains page={page} />
            ) : page === "Home" ? (
              <Home />
            ) : page === "Syllabus" ? (
              <Syllabus />
            ) : page === "Practice" ? (
              target.csat ? (
                <CSAT />
              ) : (
                <Practice />
              )
            ) : (
              <MyStudy />
            )}
          </main>
        </div>
        <nav className="bottom">{links}</nav>
        {account && (
          <Account
            auth={auth}
            notice=""
            success={changeUser}
            close={() => showAccount(false)}
          />
        )}
        {reading && <Reader target={reading} close={() => setReading(null)} />}
        {milestones && <Milestones close={() => showMilestones(false)} />}
        {message && (
          <div className="toast" role="status">
            <CheckCircle />
            {message}
          </div>
        )}
      </div>
    </Study.Provider>
  );
}
