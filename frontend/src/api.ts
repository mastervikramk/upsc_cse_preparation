export interface TopicNode {
  id: number;
  name: string;
  slug: string;
  exam_stage: string;
  paper: string;
  question_count: number;
  min_year: number | null;
  max_year: number | null;
  children: TopicNode[];
}

export interface TopicSummaryRow {
  id: number;
  name: string;
  slug: string;
  total_questions: number;
  overall_pct: number;
  since_2011_avg: number;
  since_2011_pct: number;
  last_3y_avg: number;
  last_3y_pct: number;
}

export interface MicrothemeNode {
  id: number;
  name: string;
  slug: string;
  question_count: number;
  overall_pct: number;
  last_3y_pct: number;
}

export interface SubtopicGroup {
  id: number;
  name: string;
  slug: string;
  question_count: number;
  overall_pct: number;
  last_3y_pct: number;
  children: MicrothemeNode[];
}

export interface FullTopicTree {
  prelims_total: number;
  id: number;
  name: string;
  slug: string;
  question_count: number;
  subtopics: SubtopicGroup[];
}

export interface TopicTag {
  id: number;
  name: string;
  slug: string;
}

export interface SubtopicTag {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
}

export interface Question {
  is_verified: boolean;
  id: number;
  year: number;
  exam_type: "prelims";
  paper: string;
  paper_label: string;
  question_number: number | null;
  question_text: string;
  options: Record<string, string> | null;
  official_answer: string;
  scan_pages?: number[];
  source_pdf_url: string;
  topics: TopicTag[];
  subtopics: SubtopicTag[];
}

export interface QuestionListResponse {
  items: Question[];
  total: number;
  page: number;
  page_size: number;
}

export interface TopicNoteResponse {
  topic_id: number;
  topic_name: string;
  content_markdown: string;
  pyq_summary: {
    total_questions?: number;
    years?: { year: number; count: number }[];
  };
  model_name: string;
  updated_at: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  reply: string;
  model_name: string;
}

export interface TestLLMResponse {
  ok: boolean;
  model: string;
  reply: string;
}

export interface LLMSettings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface AuthSession {
  id: number;
  username: string;
}

export interface QuestionQuery {
  ids?: string;
  paper?: string;
  year_from?: number;
  year_to?: number;
  topic_id?: number | null;
  subtopic_id?: number | null;
  q?: string;
  page?: number;
  page_size?: number;
}

const AUTH_STORAGE_KEY = "upsc_prep_auth";
const LLM_STORAGE_KEY = "upsc_prep_llm";

let csrf = "";
let signedIn = false;
const sessionChannel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("upsc-session");
if (sessionChannel) sessionChannel.onmessage = () => location.reload();

export async function loadSession() {
  localStorage.removeItem(AUTH_STORAGE_KEY);
  const session = await request<{ user: AuthSession | null; csrf: string }>(
    "/api/auth/session",
  );
  csrf = session.csrf;
  signedIn = Boolean(session.user);
  return session.user;
}

export function loadLLMSettings(): LLMSettings {
  try {
    const raw = localStorage.getItem(LLM_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { apiKey: "", baseUrl: "", model: "" };
}

export function saveLLMSettings(cfg: LLMSettings) {
  localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(cfg));
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  if (!url.startsWith("/api/"))
    throw new Error("Invalid application endpoint.");
  const headers = new Headers(init?.headers);
  if (!["GET", "HEAD"].includes(init?.method || "GET"))
    headers.set("X-CSRFToken", csrf);
  const res = await fetch(url, {
    ...init,
    headers,
    mode: "same-origin",
    credentials: "same-origin",
  });
  if (!res.ok) {
    if (signedIn && res.status === 401 && url !== "/api/auth/login") {
      signedIn = false;
      window.dispatchEvent(new Event("session-expired"));
    }
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
      if (res.status === 403 && detail.includes("CSRF"))
        detail = "Your security check expired. Refresh the page and try again.";
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}

export function aiHeaders(llm: LLMSettings): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (llm.apiKey) headers["X-LLM-Api-Key"] = llm.apiKey;
  if (llm.baseUrl) headers["X-LLM-Base-Url"] = llm.baseUrl;
  if (llm.model) headers["X-LLM-Model"] = llm.model;
  return headers;
}

type AuthAction =
  | "code"
  | "register"
  | "login"
  | "password/reset"
  | "password/change/code"
  | "password/change"
  | "logout"
  | "logout-all";

export async function authRequest<T = { ok: boolean }>(
  action: AuthAction,
  fields: Record<string, string> = {},
) {
  const response = await request<T & { csrf?: string }>("/api/auth/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (response.csrf) {
    csrf = response.csrf;
    signedIn = action === "login" || action === "register";
    sessionChannel?.postMessage("changed");
  }
  return response;
}

export function fetchTopics(): Promise<TopicNode[]> {
  return request("/api/syllabus/topics");
}

export function fetchTopicSummary(): Promise<TopicSummaryRow[]> {
  return request("/api/syllabus/summary");
}

export function fetchTopicSubtopics(topicId: number): Promise<SubtopicGroup[]> {
  return request(`/api/syllabus/topics/${topicId}/subtopics`);
}

export function fetchFullTree(csat = false): Promise<FullTopicTree[]> {
  return request("/api/syllabus/full-tree" + (csat ? "?paper=csat" : ""));
}

export type Stage = "read" | "notes" | "practised" | "revised";
export type Preparation = Record<Stage, boolean> & {
  confidence: number | null;
};
export type ProgressChange =
  { stage: Stage; completed: boolean } | { confidence: number | null };
type TrackerProgress = {
  completed_subtopic_ids: number[];
  stages: Record<number, Preparation>;
};
export function fetchProgress(signal?: AbortSignal): Promise<TrackerProgress> {
  return request("/api/auth/progress", { signal });
}

export function toggleProgress(
  subtopicId: number,
  change: ProgressChange,
): Promise<TrackerProgress> {
  return request("/api/auth/progress/toggle", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ subtopic_id: subtopicId, ...change }),
  });
}

export function fetchQuestions(
  params: QuestionQuery,
): Promise<QuestionListResponse> {
  const qs = new URLSearchParams();
  if (params.ids) qs.set("ids", params.ids);
  if (params.paper) qs.set("paper", params.paper);
  if (params.year_from) qs.set("year_from", String(params.year_from));
  if (params.year_to) qs.set("year_to", String(params.year_to));
  if (params.topic_id) qs.set("topic_id", String(params.topic_id));
  if (params.subtopic_id) qs.set("subtopic_id", String(params.subtopic_id));
  if (params.q) qs.set("q", params.q);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));

  const query = qs.toString();
  return request(`/api/questions${query ? `?${query}` : ""}`);
}

export function fetchTopicNotes(
  topicId: number,
  llm: LLMSettings,
  refresh = false,
): Promise<TopicNoteResponse> {
  return request(`/api/ai/topics/${topicId}/notes`, {
    method: "POST",
    headers: aiHeaders(llm),
    body: JSON.stringify({ refresh }),
  });
}

export function fetchSubtopicNotes(
  subtopicId: number,
  llm: LLMSettings,
  refresh = false,
): Promise<TopicNoteResponse> {
  return request(`/api/ai/subtopics/${subtopicId}/notes`, {
    method: "POST",
    headers: aiHeaders(llm),
    body: JSON.stringify({ refresh }),
  });
}

export function sendChat(
  payload: {
    messages: ChatMessage[];
    question_id?: number;
    topic_id?: number;
    subtopic_id?: number;
  },
  llm: LLMSettings,
): Promise<ChatResponse> {
  return request("/api/ai/chat", {
    method: "POST",
    headers: aiHeaders(llm),
    body: JSON.stringify(payload),
  });
}

export function testLLMConnection(llm: LLMSettings): Promise<TestLLMResponse> {
  return request("/api/ai/test", {
    method: "POST",
    headers: aiHeaders(llm),
  });
}
