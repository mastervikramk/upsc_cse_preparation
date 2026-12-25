import { Bar } from "./Motion";
import { createContext, useContext, useEffect, useRef, ReactNode } from "react";
import {
  Menu,
  Coins,
  Leaf,
  Landmark,
  Globe2,
  Atom,
  Newspaper,
  Scroll,
  Flag,
  Palette,
  Castle,
  BookOpen,
  X,
} from "lucide-react";
import {
  AuthSession,
  Preparation,
  ProgressChange,
  FullTopicTree,
  Question,
  request,
} from "./api";
export type Page = "Home" | "Syllabus" | "Practice" | "My Study" | "Focus";
export type Profile = {
  goal: number;
  available: number;
  focus: number;
  short: number;
  long: number;
};
export type Task = {
  id?: number | null;
  title: string;
  kind: string;
  day: string;
  topic_id: number | null;
  subtopic_id?: number | null;
  minutes: number;
  completed?: string | null;
  suggestion?: string;
  reason?: string;
  paper?: string | null;
  sheet?: boolean;
};
export type Session = {
  id: number;
  subtopic_id: number | null;
  mode: string;
  topic_id: number | null;
  task_id: number | null;
  started: string;
  running_since: string | null;
  break_started: string | null;
  break_minutes: number | null;
  ended: string | null;
  seconds: number;
  target: number;
};
export type Day = {
  day: string;
  seconds: number;
  questions: number;
  scored: number;
  right: number;
  tasks: number;
  revisions: number;
  sessions: number;
  qualified: boolean;
};
export type Stats = {
  seconds: number;
  right: number;
  scored: number;
  missed: number[];
  attempted: number;
};
export type StudyTab = "Overview" | "Planner" | "Revision" | "Weekly review";
export type SubjectSummary = {
  id: number;
  name: string;
  prepared: number;
  total: number;
  questions: number;
};
export type Overview = {
  paper: string;
  action: Task | null;
  subjects: SubjectSummary[];
  total: number;
  prepared: number;
  rated: number;
  confidence: number[];
  questions: number;
  attempted: number;
  scored: number;
  right: number;
  due: number;
  reviews: number;
};
export type Data = {
  overview?: Overview;
  user_id: number;
  revision_ids: number[];
  repeated_ids: number[];
  bank_size: number;
  breakdown: Record<
    number,
    {
      attempted: number;
      right: number;
      scored: number;
      last: string;
      due: number;
      repeated: number;
      recovered: number;
    }
  >;
  profile: Profile;
  configured: boolean;
  roadmap?: {
    start: string;
    deadline: string;
    initial: number;
    history: Record<string, number>;
  };
  today: string;
  server_time: string;
  streak: number;
  longest: number;
  seconds: number;
  subjects: Record<number, Stats>;
  weak_topics: {
    id: number;
    topic_id: number;
    name: string;
    scored: number;
    right: number;
  }[];
  awards: { code: string; created: string }[];
  daily: Day[];
  tasks: Task[];
  sessions: Session[];
  suggestions: Task[];
  bookmarks: number[];
  mains_bookmarks: number[];
  attempts: Record<number, { choice: string; correct: boolean | null }>;
};
export type Target = {
  task_id?: number;
  view?: StudyTab;
  paperKey?: string;
  question_id?: number;
  notes?: boolean;
  saved?: boolean;
  subject?: string;
  sheet?: number;
  csat?: boolean;
  topic_id?: number | null;
  subtopic_id?: number | null;
  resume?: boolean;
  filter?: string;
  question?: Question;
};
export const ist = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(d);
export const add = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export const dateLabel = (
  day: string,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) => new Date(day + "T12:00:00").toLocaleDateString("en-IN", opts);
export function duration(seconds: number) {
  return seconds >= 3600
    ? Math.floor(seconds / 3600) +
        "h " +
        Math.floor((seconds % 3600) / 60) +
        "m"
    : seconds >= 60
      ? Math.floor(seconds / 60) + " min"
      : seconds + "s";
}
export const clock = (s: number) =>
  [
    ...(s >= 3600 ? [Math.floor(s / 3600)] : []),
    Math.floor((s % 3600) / 60),
    Math.floor(s % 60),
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
export const pct = (a: number, b: number) =>
  b ? Math.round((a * 100) / b) + "%" : "—";
export const empty: Data = {
  user_id: 0,
  revision_ids: [],
  repeated_ids: [],
  bank_size: 0,
  breakdown: {},
  profile: { goal: 60, available: 60, focus: 25, short: 5, long: 15 },
  configured: false,
  today: ist(),
  server_time: "",
  streak: 0,
  longest: 0,
  seconds: 0,
  subjects: {},
  weak_topics: [],
  awards: [],
  daily: [],
  tasks: [],
  sessions: [],
  suggestions: [],
  bookmarks: [],
  mains_bookmarks: [],
  attempts: {},
};
export function study<T>(path: string, body?: unknown) {
  return request<T>("/api/study/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
export const Study = createContext<{
  data: Data;
  auth: AuthSession | null;
  csat: boolean;
  paperKey: string;
  openFocus: (task_id?: number) => void;
  openNavigation: () => void;
  refresh: () => Promise<void>;
  tree: FullTopicTree[];
  choices: {
    id: number;
    name: string;
    subtopics: {
      id: number;
      name: string;
      children: { id: number; name: string }[];
    }[];
  }[];
  done: Set<number>;
  target: Target;
  go: (page: Page, target?: Target) => void;
  practiceTheme: (paper: string, topic: number, id: number) => void;
  post: (path: string, body: unknown, msg?: string) => Promise<boolean>;
  login: () => void;
  accountOpen: boolean;
  setFocusScope: (scope: Target) => void;
  read: (target: Target) => void;
  stages: Record<number, Preparation>;
  toggle: (id: number, change: ProgressChange) => Promise<boolean>;
  error: (s: string) => void;
  problem: string;
}>(null!);
export const useStudy = () => useContext(Study);
export function Subject({ id }: { id?: number | null }) {
  const { tree } = useStudy();
  const subject = tree.find((t) => t.id === id);
  return <SubjectIcon name={subject?.name || ""} />;
}
const subjectIcons: [RegExp, typeof BookOpen][] = [
  [/econom|financ/i, Coins],
  [/environ|ecology/i, Leaf],
  [/polity|constitution|govern/i, Landmark],
  [/geograph|international/i, Globe2],
  [/science|technology/i, Atom],
  [/current/i, Newspaper],
  [/ancient|history/i, Scroll],
  [/modern|freedom/i, Flag],
  [/art|culture/i, Palette],
  [/medieval/i, Castle],
];
export function SubjectIcon({ name }: { name: string }) {
  const i = subjectIcons.findIndex(([pattern]) => pattern.test(name));
  const Icon = subjectIcons[i]?.[1] || BookOpen;
  return (
    <span className={"tile tone" + (Math.max(0, i) % 5)}>
      <Icon />
    </span>
  );
}
export function MenuButton() {
  const { openNavigation } = useStudy();
  return (
    <button
      className="open-navigation"
      aria-label="Open navigation"
      aria-controls="navigation"
      onClick={openNavigation}
    >
      <Menu />
    </button>
  );
}
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <div className="page-title">
      <MenuButton />
      {children}
    </div>
  );
}

export function TopicSelect({
  value,
  change,
}: {
  value?: number | null;
  change: (v: number | null) => void;
}) {
  const { choices: tree } = useStudy();
  return (
    <select
      aria-label="Subject"
      value={value || ""}
      onChange={(e) => change(Number(e.target.value) || null)}
    >
      <option value="">All subjects</option>
      {tree.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}
export function MicroSelect({
  topic,
  value,
  change,
}: {
  topic?: number | null;
  value?: number | null;
  change: (v: number | null) => void;
}) {
  const { choices: tree } = useStudy();
  const subject = tree.find((t) => t.id === topic);
  if (!subject) return null;
  return (
    <select
      aria-label="Subtopic or microtheme"
      value={value || ""}
      onChange={(e) => change(Number(e.target.value) || null)}
    >
      <option value="">All topics</option>
      {subject.subtopics.map((s) => (
        <optgroup key={s.id} label={s.name}>
          <option value={s.id}>{s.name}</option>
          {s.children.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
export function Modal({
  children,
  close,
  wide = false,
}: {
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      className={wide ? "wide" : ""}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-body">
        <button aria-label="Close" className="close icon" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function Meter({ id, value }: { id: string; value: number }) {
  return (
    <div className="meter">
      <Bar id={id} value={value} />
    </div>
  );
}
