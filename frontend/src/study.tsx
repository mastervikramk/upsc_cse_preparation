import { createContext, useContext, useEffect, useRef, ReactNode } from "react";
import {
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
  TopicSummaryRow,
  Question,
  request,
} from "./api";
export type Page = "Home" | "Syllabus" | "Practice" | "My Study";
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
};
export type Session = {
  id: number;
  subtopic_id: number | null;
  mode: string;
  topic_id: number | null;
  task_id: number | null;
  started: string;
  running_since: string | null;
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
export type Data = {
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
export function study<T>(auth: AuthSession, path: string, body?: unknown) {
  return request<T>("/api/study/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + auth.token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
export const Study = createContext<{
  data: Data;
  auth: AuthSession | null;
  csat: boolean;
  selectMode: (mode: string) => void;
  tree: FullTopicTree[];
  summary: TopicSummaryRow[];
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
  const i = tree.findIndex((t) => t.id === id);
  const Icon =
    [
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
    ][i] || BookOpen;
  return (
    <span className={"tile tone" + (i % 5)}>
      <Icon />
    </span>
  );
}
export function TopicSelect({
  value,
  change,
}: {
  value?: number | null;
  change: (v: number | null) => void;
}) {
  const { tree } = useStudy();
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
  const { tree } = useStudy();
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
export function Meter({ value }: { value: number }) {
  return (
    <div className="meter">
      <div style={{ width: Math.min(100, value || 0) + "%" }} />
    </div>
  );
}
