import { FormEvent, useEffect, useState } from "react";
import {
  AuthSession,
  ChatMessage,
  fetchQuestions,
  fetchSubtopicNotes,
  fetchTopicNotes,
  fetchTopics,
  fetchTopicSubtopics,
  fetchTopicSummary,
  LLMSettings,
  loadAuth,
  loadLLMSettings,
  loginUser,
  logoutUser,
  Question,
  registerUser,
  saveAuth,
  saveLLMSettings,
  sendChat,
  SubtopicGroup,
  testLLMConnection,
  TopicNode,
  TopicNoteResponse,
  TopicSummaryRow,
} from "./api";
import { MarkdownView } from "./MarkdownView";

export default function App() {
  const [view, setView] = useState<"dashboard" | "pyqs">("dashboard");
  const [topics, setTopics] = useState<TopicNode[]>([]);
  const [summary, setSummary] = useState<TopicSummaryRow[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<TopicNode | null>(null);
  const [subtopics, setSubtopics] = useState<SubtopicGroup[]>([]);
  const [selectedSubtopic, setSelectedSubtopic] = useState<{ id: number; name: string } | null>(null);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(false);

  const [paper, setPaper] = useState("");
  const [yearFrom, setYearFrom] = useState("1995");
  const [yearTo, setYearTo] = useState("2026");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const years = Array.from({ length: 2026 - 1995 + 1 }, (_, i) => String(2026 - i));
  const [selectedOptions, setSelectedOptions] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  // Auth & BYOK LLM settings
  const [auth, setAuth] = useState<AuthSession | null>(() => loadAuth());
  const [llm, setLlm] = useState<LLMSettings>(() => loadLLMSettings());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [showLLMModal, setShowLLMModal] = useState(false);
  const [llmTestStatus, setLlmTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [llmTesting, setLlmTesting] = useState(false);

  // Right-hand Notes & Chat panel (only active when logged in)
  const [sideTab, setSideTab] = useState<"notes" | "chat">("notes");
  const [noteData, setNoteData] = useState<TopicNoteResponse | null>(null);
  const [noteLoading, setNoteLoading] = useState(false);

  const [chatQuestion, setChatQuestion] = useState<Question | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    fetchTopics()
      .then(setTopics)
      .catch((err) => setError(err.message));
    fetchTopicSummary()
      .then(setSummary)
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    setSelectedSubtopic(null);
    setNoteData(null);
    if (!selectedTopic) {
      setSubtopics([]);
      return;
    }
    fetchTopicSubtopics(selectedTopic.id)
      .then(setSubtopics)
      .catch((err) => setError(err.message));
  }, [selectedTopic]);

  useEffect(() => {
    setPage(1);
  }, [paper, yearFrom, yearTo, selectedTopic, selectedSubtopic, search, pageSize]);

  useEffect(() => {
    setLoadingList(true);
    setError("");
    fetchQuestions({
      paper: paper || undefined,
      year_from: yearFrom || undefined,
      year_to: yearTo || undefined,
      topic_id: selectedTopic?.id ?? null,
      subtopic_id: selectedSubtopic?.id ?? null,
      q: search || undefined,
      page,
      page_size: pageSize,
    })
      .then((res) => {
        setQuestions(res.items);
        setTotal(res.total);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoadingList(false));
  }, [paper, yearFrom, yearTo, selectedTopic, selectedSubtopic, search, page, pageSize]);

  // Auto-load notes for logged-in users when switching topic/subtopic on the Notes tab.
  useEffect(() => {
    if (!auth || sideTab !== "notes" || (!selectedTopic && !selectedSubtopic)) return;
    loadNotes(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, sideTab, selectedTopic?.id, selectedSubtopic?.id]);

  async function loadNotes(refresh: boolean) {
    if (!auth) {
      setShowAuthModal(true);
      return;
    }
    if (!selectedSubtopic && !selectedTopic) return;
    setNoteLoading(true);
    setError("");
    try {
      const data = selectedSubtopic
        ? await fetchSubtopicNotes(selectedSubtopic.id, auth.token, llm, refresh)
        : await fetchTopicNotes(selectedTopic!.id, auth.token, llm, refresh);
      setNoteData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notes");
    } finally {
      setNoteLoading(false);
    }
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    try {
      const session =
        authMode === "login"
          ? await loginUser(authUsername, authPassword)
          : await registerUser(authUsername, authPassword);
      saveAuth(session);
      setAuth(session);
      setShowAuthModal(false);
      setAuthPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    }
  }

  async function handleLogout() {
    if (auth) {
      logoutUser(auth.token).catch(() => {});
    }
    saveAuth(null);
    setAuth(null);
    setNoteData(null);
    setChatMessages([]);
  }

  function handleSaveLLM(e: FormEvent) {
    e.preventDefault();
    saveLLMSettings(llm);
    setShowLLMModal(false);
  }

  async function handleTestLLM() {
    if (!auth) return;
    setLlmTesting(true);
    setLlmTestStatus(null);
    try {
      const res = await testLLMConnection(auth.token, llm);
      setLlmTestStatus({ ok: res.ok, msg: res.ok ? `Connected (${res.model}): ${res.reply}` : res.reply });
    } catch (err) {
      setLlmTestStatus({ ok: false, msg: err instanceof Error ? err.message : "Test failed" });
    } finally {
      setLlmTesting(false);
    }
  }

  function openQuestionChat(q: Question) {
    if (!auth) {
      setShowAuthModal(true);
      return;
    }
    setChatQuestion(q);
    setChatMessages([]);
    setSideTab("chat");
  }

  async function handleSendChat(e: FormEvent) {
    e.preventDefault();
    if (!auth) {
      setShowAuthModal(true);
      return;
    }
    const text = chatInput.trim();
    if (!text || chatLoading) return;

    const nextMessages: ChatMessage[] = [...chatMessages, { role: "user", content: text }];
    setChatMessages(nextMessages);
    setChatInput("");
    setChatLoading(true);

    try {
      const res = await sendChat(
        {
          messages: nextMessages,
          question_id: chatQuestion?.id,
          subtopic_id: chatQuestion ? undefined : selectedSubtopic?.id,
          topic_id: chatQuestion ? undefined : selectedTopic?.id,
        },
        auth.token,
        llm
      );
      setChatMessages([...nextMessages, { role: "assistant", content: res.reply }]);
    } catch (err) {
      setChatMessages([
        ...nextMessages,
        { role: "assistant", content: err instanceof Error ? err.message : "Chat failed" },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  const totalAllQuestions = summary.reduce((acc, r) => acc + r.total_questions, 0);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-title">UPSC Prep</span>
          <nav className="nav-tabs">
            <button
              className={`nav-btn ${view === "dashboard" ? "active" : ""}`}
              onClick={() => {
                setView("dashboard");
                setSelectedTopic(null);
              }}
            >
              Dashboard
            </button>
            <button
              className={`nav-btn ${view === "pyqs" ? "active" : ""}`}
              onClick={() => setView("pyqs")}
            >
              Browse PYQs
            </button>
          </nav>
        </div>

        <div className="topbar-right">
          {auth ? (
            <>
              <button className="ghost-btn" onClick={() => setShowLLMModal(true)}>
                AI Settings {llm.apiKey ? "✓" : ""}
              </button>
              <span className="user-badge">{auth.username}</span>
              <button className="ghost-btn" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <button className="primary-btn" onClick={() => setShowAuthModal(true)}>
              Login / Register
            </button>
          )}
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <button
            className={`topic-btn ${selectedTopic === null ? "active" : ""}`}
            onClick={() => setSelectedTopic(null)}
          >
            <span>All Topics</span>
            <span className="count">{totalAllQuestions}</span>
          </button>

          <div className="topic-tree">
            {topics.map((root) => (
              <div key={root.id} className="topic-group">
                <button
                  className={`topic-btn root ${selectedTopic?.id === root.id ? "active" : ""}`}
                  onClick={() => {
                    setSelectedTopic(root);
                    setView("pyqs");
                  }}
                >
                  <span>{root.name}</span>
                  <span className="count">{root.question_count}</span>
                </button>
              </div>
            ))}
          </div>
        </aside>

        <main className="main">
          {error && <div className="error-banner">{error}</div>}

          {view === "dashboard" && !selectedTopic && (
            <>
              <section className="stats-grid">
                <div className="stat-card">
                  <span className="stat-label">Prelims GS Questions</span>
                  <strong className="stat-value">{totalAllQuestions.toLocaleString()}</strong>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Years Covered</span>
                  <strong className="stat-value">1995 – 2026</strong>
                </div>
                <div className="stat-card">
                  <span className="stat-label">Core Subjects</span>
                  <strong className="stat-value">{summary.length}</strong>
                </div>
              </section>

              <section className="summary-card">
                <div className="summary-head">
                  <h3>Prelims GS Summary Table</h3>
                  <span className="muted">Click any topic to view subtopics &amp; practice PYQs</span>
                </div>
                <table className="summary-table">
                  <thead>
                    <tr>
                      <th>Topic</th>
                      <th>Since 2011</th>
                      <th>3Y</th>
                      <th>Total (1995–2026)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          const match = topics.find((t) => t.id === row.id);
                          if (match) {
                            setSelectedTopic(match);
                            setView("pyqs");
                          }
                        }}
                      >
                        <td className="topic-name">{row.name}</td>
                        <td className="avg-blue">
                          {row.since_2011_avg} Q/yr ({row.since_2011_pct}%)
                        </td>
                        <td className="avg-amber">
                          {row.last_3y_avg} Q/yr ({row.last_3y_pct}%)
                        </td>
                        <td>
                          {row.total_questions} ({row.overall_pct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}

          {(view === "pyqs" || selectedTopic) && (
            <>
              <header className="toolbar">
                <div className="filters">
                  <input
                    type="search"
                    placeholder="Search questions (e.g. monetary policy, Gandhi, GST)..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />

                  <select value={paper} onChange={(e) => setPaper(e.target.value)}>
                    <option value="">All Prelims Papers</option>
                    <option value="prelims_gs">Prelims GS</option>
                    <option value="csat">CSAT</option>
                  </select>

                  <div className="year-range">
                    <select value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} aria-label="Year from">
                      {[...years].reverse().map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <span>to</span>
                    <select value={yearTo} onChange={(e) => setYearTo(e.target.value)} aria-label="Year to">
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>

                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Questions per page"
                  >
                    <option value={50}>50 / page</option>
                    <option value={100}>100 / page</option>
                    <option value={500}>All (up to 500)</option>
                  </select>
                </div>

                <div className="toolbar-meta">
                  <span>
                    {selectedTopic ? (
                      <>
                        <strong>{selectedTopic.name}</strong>
                        {selectedSubtopic && <> › <strong>{selectedSubtopic.name}</strong></>} ({total} questions)
                      </>
                    ) : (
                      `${total} questions`
                    )}
                  </span>
                </div>
              </header>

              {selectedTopic && subtopics.length > 0 && (
                <section className="subtopics-card">
                  <div className="summary-head">
                    <h3>{selectedTopic.name} — Subtopics &amp; Microthemes</h3>
                    {selectedSubtopic && (
                      <button className="ghost-btn" onClick={() => setSelectedSubtopic(null)}>
                        Clear Subtopic
                      </button>
                    )}
                  </div>
                  <div className="subtopic-groups">
                    {subtopics.map((grp) => (
                      <div key={grp.id} className="subtopic-group">
                        <div className="subtopic-header">
                          <button
                            className={`subtopic-title ${selectedSubtopic?.id === grp.id ? "active" : ""}`}
                            onClick={() => setSelectedSubtopic({ id: grp.id, name: grp.name })}
                          >
                            {grp.name}
                          </button>
                          <span className="subtopic-pct">
                            {grp.question_count} Q · {grp.overall_pct}% | {grp.last_3y_pct}% (3Y)
                          </span>
                        </div>
                        <div className="micro-pills">
                          {grp.children.map((m) => (
                            <button
                              key={m.id}
                              className={`micro-pill ${selectedSubtopic?.id === m.id ? "active" : ""}`}
                              onClick={() => setSelectedSubtopic({ id: m.id, name: m.name })}
                            >
                              <span>{m.name}</span>
                              <span className="micro-count">
                                {m.question_count} ({m.overall_pct}%)
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {loadingList ? (
                <div className="empty">Loading questions...</div>
              ) : questions.length === 0 ? (
                <div className="empty">No questions match these filters.</div>
              ) : (
                <div className="question-list">
                  {questions.map((q) => {
                    const picked = selectedOptions[q.id];
                    return (
                      <article key={q.id} className="question-card">
                        <div className="card-head">
                          <div className="badges">
                            <span className="badge year">{q.year}</span>
                            <span className={`badge ${q.exam_type}`}>{q.paper_label}</span>
                          </div>
                          <button className="ghost-btn" onClick={() => openQuestionChat(q)}>
                            Discuss
                          </button>
                        </div>

                        <p className="question-text">{q.question_text}</p>

                        {q.options && (
                          <div className="options">
                            {Object.entries(q.options).map(([key, label]) => {
                              const isPicked = picked === key;
                              const isCorrect = q.official_answer === key;
                              let stateClass = "";
                              if (picked) {
                                if (isCorrect) stateClass = "correct";
                                else if (isPicked) stateClass = "wrong";
                              }
                              return (
                                <button
                                  key={key}
                                  className={`option-btn ${stateClass}`}
                                  onClick={() => setSelectedOptions((prev) => ({ ...prev, [q.id]: key }))}
                                >
                                  <strong>{key}.</strong> {label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="tag-row">
                          {q.topics.map((t) => (
                            <span key={t.id} className="topic-pill">
                              {t.name}
                            </span>
                          ))}
                          {q.subtopics.map((s) => (
                            <span key={`sub-${s.id}`} className="topic-pill sub">
                              {s.name}
                            </span>
                          ))}
                        </div>
                      </article>
                    );
                  })}

                  {total > pageSize && (
                    <div className="pagination">
                      <button
                        className="ghost-btn"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <span className="muted">
                        Page {page} of {Math.ceil(total / pageSize)} ({total} total)
                      </span>
                      <button
                        className="ghost-btn"
                        disabled={page >= Math.ceil(total / pageSize)}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>

        <aside className="right-panel">
          {!auth ? (
            <div className="locked-panel">
              <h3>Notes &amp; AI Discussion</h3>
              <p className="muted">
                Questions and trend percentages are public. Log in to view topic-wise revision notes and discuss any
                topic or question in chat.
              </p>
              <button className="primary-btn" onClick={() => setShowAuthModal(true)}>
                Login to Unlock
              </button>
            </div>
          ) : (
            <>
              <div className="panel-tabs">
                <button
                  className={`panel-tab ${sideTab === "notes" ? "active" : ""}`}
                  onClick={() => setSideTab("notes")}
                >
                  Notes
                </button>
                <button
                  className={`panel-tab ${sideTab === "chat" ? "active" : ""}`}
                  onClick={() => setSideTab("chat")}
                >
                  Chat
                </button>
              </div>

              {sideTab === "notes" ? (
                <div className="panel-body">
                  {!selectedTopic && !selectedSubtopic ? (
                    <p className="muted">
                      Select any Topic, Subtopic, or Microtheme on the left to view or generate revision notes.
                    </p>
                  ) : (
                    <>
                      <div className="panel-head">
                        <strong>{selectedSubtopic ? selectedSubtopic.name : selectedTopic?.name}</strong>
                        <button className="ghost-btn" onClick={() => loadNotes(true)} disabled={noteLoading}>
                          {noteLoading ? "Generating..." : "Regenerate"}
                        </button>
                      </div>
                      {noteLoading ? (
                        <p className="muted">Generating notes from PYQs...</p>
                      ) : noteData ? (
                        <>
                          <MarkdownView content={noteData.content_markdown} />
                          <p className="model-meta">Model: {noteData.model_name}</p>
                        </>
                      ) : (
                        <button className="primary-btn" onClick={() => loadNotes(false)}>
                          Generate Notes
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="chat-panel">
                  <div className="chat-context">
                    {chatQuestion ? (
                      <>
                        <span>
                          Discussing: <strong>{chatQuestion.year} Q{chatQuestion.question_number ?? chatQuestion.id}</strong>
                        </span>
                        <button className="ghost-btn" onClick={() => setChatQuestion(null)}>
                          Clear
                        </button>
                      </>
                    ) : (
                      <span>
                        Context:{" "}
                        <strong>
                          {selectedSubtopic?.name ?? selectedTopic?.name ?? "General UPSC Prelims"}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="chat-messages">
                    {chatMessages.length === 0 && (
                      <p className="muted">
                        Ask anything about this {chatQuestion ? "question" : "topic"}—e.g. elimination logic, key
                        concepts, or repeated traps.
                      </p>
                    )}
                    {chatMessages.map((m, idx) => (
                      <div key={idx} className={`chat-msg ${m.role}`}>
                        <MarkdownView content={m.content} />
                      </div>
                    ))}
                    {chatLoading && <p className="muted">Thinking...</p>}
                  </div>

                  <form className="chat-form" onSubmit={handleSendChat}>
                    <input
                      type="text"
                      placeholder="Ask a question..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button className="primary-btn" type="submit" disabled={chatLoading}>
                      Send
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {showAuthModal && (
        <div className="modal-backdrop" onClick={() => setShowAuthModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{authMode === "login" ? "Login" : "Create Account"}</h3>
            {authError && <div className="error-banner">{authError}</div>}
            <form onSubmit={handleAuthSubmit} className="modal-form">
              <label>
                Username
                <input
                  required
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
                >
                  {authMode === "login" ? "Need an account?" : "Have an account?"}
                </button>
                <button type="submit" className="primary-btn">
                  {authMode === "login" ? "Login" : "Register"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLLMModal && (
        <div className="modal-backdrop" onClick={() => setShowLLMModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>AI Settings (Bring Your Own Key)</h3>
            <form onSubmit={handleSaveLLM} className="modal-form">
              <label>
                Provider Preset
                <select
                  value={
                    [
                      "https://api.openai.com/v1",
                      "https://generativelanguage.googleapis.com/v1beta/openai",
                      "http://localhost:11434/v1",
                    ].includes(llm.baseUrl)
                      ? llm.baseUrl
                      : "custom"
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "custom") return;
                    const defaultModel = val.includes("generativelanguage")
                      ? "gemini-2.0-flash"
                      : val.includes("localhost")
                        ? "llama3.2"
                        : "gpt-4o-mini";
                    setLlm({ ...llm, baseUrl: val, model: defaultModel });
                  }}
                >
                  <option value="https://api.openai.com/v1">OpenAI</option>
                  <option value="https://generativelanguage.googleapis.com/v1beta/openai">Gemini (OpenAI-compatible)</option>
                  <option value="http://localhost:11434/v1">Local Ollama</option>
                  <option value="custom">Custom (OpenAI-compatible)</option>
                </select>
              </label>
              <label>
                Base URL
                <input
                  value={llm.baseUrl}
                  onChange={(e) => setLlm({ ...llm, baseUrl: e.target.value })}
                />
              </label>
              <label>
                Model
                <input
                  value={llm.model}
                  onChange={(e) => setLlm({ ...llm, model: e.target.value })}
                />
              </label>
              <label>
                API Key (stored only in your browser)
                <input
                  type="password"
                  placeholder="sk-... or AIza..."
                  value={llm.apiKey}
                  onChange={(e) => setLlm({ ...llm, apiKey: e.target.value })}
                />
              </label>
              {llmTestStatus && (
                <div className={llmTestStatus.ok ? "success-banner" : "error-banner"}>
                  {llmTestStatus.msg}
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={handleTestLLM}
                  disabled={llmTesting}
                >
                  {llmTesting ? "Testing..." : "Test Connection"}
                </button>
                <button type="button" className="ghost-btn" onClick={() => setShowLLMModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
