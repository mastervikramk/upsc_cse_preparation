import {
  Fragment,
  useMemo,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { X, CheckCircle } from "lucide-react";
import { Sidebar, pages } from "./Sidebar";
import {
  fetchFullTree,
  request,
  fetchProgress,
  toggleProgress,
  Preparation,
  ProgressChange,
  FullTopicTree,
  authRequest,
  AuthSession,
} from "./api";
import {
  Page,
  PageTitle,
  MenuButton,
  Study,
  empty,
  study,
  Target,
  Data,
  ist,
  duration,
} from "./study";
import { Account } from "./Account";
import { AccountSecurity } from "./AccountSecurity";
import { usePageMotion } from "./navigation";
import { MotionSession } from "./Motion";
import { prepareCounts } from "./ExamStats";
import { MyStudy } from "./Dashboard";
import { Home } from "./Home";
import { UniversalSearch } from "./Workspace";
import { StudyTabs } from "./Review";
import { FocusProvider } from "./Timer";
import { FocusPage, Milestones } from "./FocusTools";
import { useActivity, pendingActivity } from "./activity";
import { Practice, Reader } from "./Library";
import { Syllabus } from "./Syllabus";
import { Mains, prepareMains, useMainsPaper } from "./Mains";
import { CSAT } from "./CSAT";
import { Companion, badges } from "./Companion";
import "@fontsource-variable/outfit";
import "@fontsource-variable/dm-sans";

type Selection = { mode: "Prelims" | "Mains"; paper: "prelims_gs" | "csat" };
type Route = { selection: Selection; target: Target; mainsPaper?: string };

function readRoute(state: Route | Target | null): Route {
  if (state && "selection" in state) return state;
  // Older sessions saved CSAT as a mode and only the practice target in history.
  const mode = localStorage.getItem("prep.mode");
  const csat =
    state?.csat ||
    mode === "CSAT" ||
    localStorage.getItem("prep.prelimsPaper") === "csat";
  return {
    selection: {
      mode: mode === "Mains" && !state?.csat ? "Mains" : "Prelims",
      paper: csat ? "csat" : "prelims_gs",
    },
    target: state ?? {},
  };
}

function workspacePath(page: Page, paper: string) {
  if (page === "Home") return "overview?paper=" + paper;
  return paper === "csat" ? "dashboard?csat=true" : "dashboard";
}
async function loadWorkspace(path: string, signal: AbortSignal) {
  const [response, progress] = await Promise.all([
    request<Data>("/api/study/" + path, { signal }),
    fetchProgress(signal),
  ]);
  return {
    path,
    data: path.startsWith("overview") ? { ...empty, ...response } : response,
    progress,
  };
}

function sameSelection(a: Selection, b?: Selection) {
  return a.mode === b?.mode && a.paper === b.paper;
}

function current(): Page {
  const hash = location.hash.slice(1);
  if (["Planner", "Progress", "My%20Study", "MyStudy"].includes(hash))
    return "My Study";
  return pages.find(([p]) => p === hash)?.[0] || "Home";
}
export default function App({ initial }: { initial: AuthSession | null }) {
  const [{ selection, target }, setRoute] = useState(() =>
    readRoute(history.state),
  );
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const [search, showSearch] = useState(false);
  const { mode, paper } = selection;
  const mains = mode === "Mains";
  const [page, setPage] = useState<Page>(current);
  const mainsPaper = useMainsPaper(mains, page !== "Practice");
  const paperKey = mains ? mainsPaper.paper : paper;
  const csat = !mains && paper === "csat";
  const loading = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<string>();
  const [failedPaper, setFailedPaper] = useState<string>();
  async function choosePaper(id: string) {
    if (id === paperKey) {
      cancelNavigation();
      setFailedPaper(undefined);
      error("");
      return true;
    }
    return go(page, { view: target.view, paperKey: id });
  }
  const [auth, setAuth] = useState(initial);
  const [trees, setTrees] = useState<Record<string, FullTopicTree[]>>({});
  const syllabus = csat ? "csat" : "prelims_gs";
  const tree = mains ? [] : (trees[syllabus] ?? []);
  const choices = useMemo(() => {
    if (!mains) return tree;
    const themes = mainsPaper.bank?.themes ?? [];
    const subjects = new Map(themes.map((t) => [t.topic_id, t.subject]));
    return Array.from(subjects, ([id, name]) => ({
      id,
      name,
      subtopics: themes
        .filter((t) => t.topic_id === id)
        .map((t) => ({ id: t.id, name: t.name, children: [] })),
    }));
  }, [mains, mainsPaper.bank, trees, syllabus]);
  const route =
    (mains ? mode : paper) + page + JSON.stringify(target) + auth?.username;
  const panel = usePageMotion(route);
  const [data, setData] = useState<Data>(empty),
    [done, setDone] = useState(new Set<number>());
  const [security, showSecurity] = useState(location.hash === "#Security");
  const [signInNotice, setSignInNotice] = useState("");
  const [account, showAccount] = useState(
    location.hash === "#Security" && !initial,
  );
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
    !!reading && !account && !security && !data.sessions.some((s) => !s.ended),
  );
  const compactData = page === "Home";
  const syncKey = workspacePath(page, paperKey);
  const prepared = useRef("");
  const source = useRef(syncKey);
  source.current = syncKey;
  const [loaded, setLoaded] = useState("");
  const refreshRequest = useRef<AbortController | null>(null);
  const currentPaper = useRef(csat);
  currentPaper.current = csat;
  const activeUser = useRef(auth?.id);
  activeUser.current = auth?.id;
  function displayPage(p: Page, route: Route) {
    setPage(p);
    setRoute(route);
    closeDrawer();
  }
  function cancelNavigation() {
    loading.current?.abort();
    loading.current = null;
    setPending(undefined);
  }
  async function go(p: Page, t: Target = {}, next: Selection = selection) {
    const key = t.paperKey;
    setFailedPaper(undefined);
    if (key)
      next =
        key === "prelims_gs" || key === "csat"
          ? { mode: "Prelims", paper: key }
          : { mode: "Mains", paper };
    const mainsKey =
      key ??
      (t.filter && Object.hasOwnProperty.call(mainsPaper.papers, t.filter)
        ? t.filter
        : mainsPaper.paper);
    cancelNavigation();
    const switching = !sameSelection(next, selection);
    const path = workspacePath(
      p,
      next.mode === "Mains" ? mainsKey : next.paper,
    );
    const needData = auth && activeUser.current === auth.id && path !== loaded;
    const needBank =
      next.mode === "Mains" &&
      (switching ||
        mainsKey !== paperKey ||
        (p === "Practice" && page !== "Practice"));
    if (switching || needData || needBank) {
      const controller = new AbortController();
      loading.current = controller;
      error("");
      setPending(next.mode === "Mains" ? mainsKey : next.paper);
      try {
        const isCsat = next.paper === "csat";
        const prelims = next.mode === "Prelims" && switching;
        // Commit data and navigation together, keeping the current page usable until both are ready.
        const [bundle, nextTree] = await Promise.all([
          needData ? loadWorkspace(path, controller.signal) : undefined,
          prelims ? (trees[next.paper] ?? fetchFullTree(isCsat)) : undefined,
          prelims && p === "Home" && prepareCounts(isCsat, controller.signal),
          needBank &&
            prepareMains(controller.signal, mainsKey, p !== "Practice"),
        ]);
        if (controller.signal.aborted) return false;
        if (nextTree) setTrees((prev) => ({ ...prev, [next.paper]: nextTree }));
        if (bundle) {
          refreshRequest.current?.abort();
          prepared.current = bundle.path;
          commitWorkspace(bundle);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          cancelNavigation();
          closeDrawer();
          if (key) setFailedPaper(key);
          error("Couldn’t load " + (key ? "this paper" : p) + ". " + String(e));
          return true;
        }
        return false;
      }
      if (controller.signal.aborted) return false;
      cancelNavigation();
      if (switching) setFocusScope({});
    }
    if (next.mode === "Mains") mainsPaper.requestPaper(mainsKey);
    const destination = {
      selection: next,
      target: t,
      mainsPaper: next.mode === "Mains" ? mainsKey : undefined,
    };
    history.pushState(destination, "", "#" + p.replace(" ", ""));
    displayPage(p, destination);
    window.scrollTo(0, 0);
    return true;
  }
  function login() {
    showAccount(true);
    closeDrawer();
  }
  function read(t: Target) {
    if (auth) setReading(t);
    else login();
  }
  function changeUser(a: AuthSession | null) {
    cancelNavigation();
    version.current++;
    today.current = "";
    activeUser.current = a?.id;
    prepared.current = "";
    setAuth(a);
    refreshRequest.current?.abort();
    setLoaded("");
    setData(empty);
    setDone(new Set());
    setStages({});
    if (!a) showSecurity(false);
    closeDrawer();
    setReading(null);
    seenAwards.current = undefined;
    showMilestones(false);
    error("");
    notify("");
    if (!a) go("Home");
  }
  function signedOut(message: string) {
    changeUser(null);
    setSignInNotice(message);
    showAccount(true);
  }
  function closeSecurity() {
    showSecurity(false);
    if (location.hash === "#Security")
      history.replaceState(history.state, "", "#Home");
  }
  useEffect(() => {
    function expire() {
      signedOut("Your session expired. Please sign in again.");
    }
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, [mode, paper]);
  function commitWorkspace({
    data: d,
    path,
    progress,
  }: Awaited<ReturnType<typeof loadWorkspace>>) {
    today.current = d.today;
    setLoaded(path);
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
  }
  async function refresh() {
    if (
      !auth ||
      source.current !== syncKey ||
      activeUser.current !== auth.id ||
      currentPaper.current !== csat
    )
      return;
    const v = ++version.current;
    refreshRequest.current?.abort();
    const controller = new AbortController();
    refreshRequest.current = controller;
    try {
      const bundle = await loadWorkspace(syncKey, controller.signal);
      if (
        version.current !== v ||
        source.current !== syncKey ||
        controller.signal.aborted
      )
        return;
      commitWorkspace(bundle);
    } catch (e) {
      if (version.current === v && !controller.signal.aborted) {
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
      const res = await study<{ seconds?: number }>(path, body);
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
    if (!mains && !trees[syllabus])
      fetchFullTree(csat)
        .then((tree) => {
          if (active) setTrees((prev) => ({ ...prev, [syllabus]: tree }));
        })
        .catch((e) => {
          if (active) error(String(e));
        });
    return () => {
      active = false;
    };
  }, [mains, csat]);
  useEffect(() => {
    localStorage.setItem("prep.mode", mode);
    localStorage.setItem("prep.prelimsPaper", paper);
  }, [mode, paper]);
  useEffect(() => {
    history.replaceState(
      { selection, target, mainsPaper: mains ? mainsPaper.paper : undefined },
      "",
    );
    function back(event: PopStateEvent) {
      cancelNavigation();
      const route = readRoute(event.state);
      if (route.selection.mode === "Mains" && route.mainsPaper)
        mainsPaper.requestPaper(route.mainsPaper);
      displayPage(current(), route);
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    let live = true;
    function resume() {
      if (document.visibilityState === "visible")
        void pendingActivity().then(() => {
          if (live) void refresh();
        });
    }
    const preloaded = prepared.current === syncKey;
    prepared.current = "";
    if (document.visibilityState === "visible")
      void pendingActivity().then((flushed) => {
        if (live && (!preloaded || flushed.length)) void refresh();
      });
    document.addEventListener("visibilitychange", resume);
    const timer = setInterval(() => {
      if (ist() !== today.current) refresh();
    }, 60000);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [auth, syncKey, page === "My Study"]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (
          !document.querySelector("dialog[open],.focus-page[data-zen=true]")
        ) {
          closeDrawer();
          showSearch(true);
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => notify(""), 2600);
    return () => clearTimeout(id);
  }, [message]);
  const access = auth || ["Home", "Practice", "Syllabus"].includes(page);
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;
  const sync = useCallback(() => latestRefresh.current(), []);
  return (
    <Study.Provider
      value={{
        auth,
        data,
        tree,
        choices,
        csat,
        paperKey,
        openFocus: (task_id) =>
          go(
            "Focus",
            task_id ? { task_id } : page === "Practice" ? focusScope : {},
          ),
        openNavigation: () => setDrawer(true),
        refresh: sync,
        done,
        stages,
        target,
        go,
        practiceTheme: (key, topic, id) => {
          if (key === "prelims_gs" || key === "csat") {
            go(
              "Practice",
              { topic_id: topic, subtopic_id: id },
              { mode: "Prelims", paper: key },
            );
          } else {
            go(
              "Practice",
              { filter: key, subtopic_id: id },
              { mode: "Mains", paper },
            );
          }
        },
        post,
        login,
        read,
        toggle,
        accountOpen: account || security || search || drawer,
        setFocusScope,
        error,
        problem,
      }}
    >
      <MotionSession user={auth?.id.toString()}>
        <FocusProvider key={auth?.id ?? "guest"}>
          <div className="shell">
            {search && <UniversalSearch close={() => showSearch(false)} />}
            <Sidebar
              page={page}
              drawer={drawer}
              close={closeDrawer}
              pending={pending}
              search={() => showSearch(true)}
              onPaper={choosePaper}
              security={() => showSecurity(true)}
              awards={() => showMilestones(true)}
              logout={() =>
                void authRequest("logout")
                  .then(() => changeUser(null))
                  .catch(() => error("Couldn’t sign out. Please try again."))
              }
            />
            <div className="workspace" inert={drawer}>
              {problem && (
                <div role="alert" className="error-banner">
                  {problem}
                  <button
                    onClick={() => {
                      error("");
                      if (failedPaper) void choosePaper(failedPaper);
                      else if (auth) void refresh();
                      else location.reload();
                    }}
                  >
                    Retry
                  </button>
                  <button aria-label="Dismiss error" onClick={() => error("")}>
                    <X />
                  </button>
                </div>
              )}
              <main data-page={page} aria-busy={!!pending} ref={panel}>
                <Fragment
                  key={
                    page === "Home" || page === "My Study"
                      ? page + auth?.id
                      : route
                  }
                >
                  {!access ? (
                    <section data-panel="intro" className="card locked">
                      <Companion />
                      <PageTitle>
                        <h1>{page}</h1>
                      </PageTitle>
                      <p>
                        {page === "Focus"
                          ? "Sign in to start a timer and save your study sessions."
                          : "Sign in to see your progress and personalised revision queue."}
                      </p>
                      <button className="primary" onClick={login}>
                        Sign in with email
                      </button>
                    </section>
                  ) : auth &&
                    (!loaded || (!compactData && loaded !== syncKey)) ? (
                    <div
                      className="workspace-skeleton"
                      role="status"
                      aria-label="Loading your workspace"
                    >
                      <MenuButton />
                      <i />
                      <i />
                      <i />
                    </div>
                  ) : page === "Home" ? (
                    <Home
                      mains={mains ? mainsPaper : undefined}
                      pending={!!auth && loaded !== syncKey}
                    />
                  ) : page === "Focus" ? (
                    <FocusPage />
                  ) : page === "My Study" ? (
                    <StudyTabs>
                      {mains ? (
                        <Mains page={page} state={mainsPaper} />
                      ) : (
                        <MyStudy />
                      )}
                    </StudyTabs>
                  ) : mains ? (
                    <Mains page={page} state={mainsPaper} />
                  ) : page === "Syllabus" ? (
                    <Syllabus />
                  ) : csat && target.csat ? (
                    <CSAT />
                  ) : (
                    <Practice />
                  )}
                </Fragment>
              </main>
            </div>
            {account && (
              <Account
                auth={auth}
                notice={signInNotice}
                success={changeUser}
                close={() => {
                  showAccount(false);
                  setSignInNotice("");
                  if (!auth && !security) closeSecurity();
                }}
              />
            )}
            {security && auth && !account && (
              <AccountSecurity close={closeSecurity} signedOut={signedOut} />
            )}
            {reading && (
              <Reader target={reading} close={() => setReading(null)} />
            )}
            {milestones && <Milestones close={() => showMilestones(false)} />}
            {message && (
              <div className="toast" role="status">
                <CheckCircle />
                {message}
              </div>
            )}
          </div>
        </FocusProvider>
      </MotionSession>
    </Study.Provider>
  );
}
