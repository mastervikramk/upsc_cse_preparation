import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AuthSession,
  ChatMessage,
  fetchFullTree,
  fetchProgress,
  fetchQuestions,
  fetchSubtopicNotes,
  fetchTopicNotes,
  fetchTopics,
  fetchTopicSubtopics,
  fetchTopicSummary,
  FullTopicTree,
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
  toggleProgress,
  TopicNode,
  TopicNoteResponse,
  TopicSummaryRow,
} from "./api";
import { MarkdownView } from "./MarkdownView";

export default function App() {
  const [view, setView] = useState<"dashboard" | "pyqs">("dashboard");
  const [topics, setTopics] = useState<TopicNode[]>([]);
  const [summary, setSummary] = useState<TopicSummaryRow[]>([]);
  const [fullTree, setFullTree] = useState<FullTopicTree[]>([]);
  const [expandedTopics, setExpandedTopics] = useState<Record<number, boolean>>({});
  const [completedIds, setCompletedIds] = useState<Set<number>>(new Set());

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
  const [sideExpanded, setSideExpanded] = useState(false);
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
    fetchFullTree()
      .then((tree) => {
        setFullTree(tree);
        if (tree.length > 0) setExpandedTopics({ [tree[0].id]: true });
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!auth) {
      setCompletedIds(new Set());
      return;
    }
    fetchProgress(auth.token)
      .then((res) => setCompletedIds(new Set(res.completed_subtopic_ids)))
      .catch(() => {});
  }, [auth]);

  useEffect(() => {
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

  useEffect(() => {
    if (!auth || sideTab !== "notes" || (!selectedTopic && !selectedSubtopic)) return;
    loadNotes(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, sideTab, selectedTopic?.id, selectedSubtopic?.id]);

  const progressStats = useMemo(() => {
    let totalMicro = 0;
    let doneMicro = 0;
    for (const t of fullTree) {
      for (const s of t.subtopics) {
        for (const m of s.children) {
          totalMicro += 1;
          if (completedIds.has(m.id)) doneMicro += 1;
        }
      }
    }
    const pct = totalMicro > 0 ? Math.round((doneMicro / totalMicro) * 100) : 0;
    return { totalMicro, doneMicro, pct };
  }, [fullTree, completedIds]);

  async function handleToggleProgress(subtopicId: number, completed?: boolean) {
    if (!auth) {
      setShowAuthModal(true);
      return;
    }
    try {
      const res = await toggleProgress(auth.token, subtopicId, completed);
      setCompletedIds(new Set(res.completed_subtopic_ids));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update progress");
    }
  }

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

  function jumpToPractice(topicId: number, subtopic?: { id: number; name: string }) {
    const t = topics.find((item) => item.id === topicId) || null;
    setSelectedTopic(t);
    setSelectedSubtopic(subtopic ?? null);
    setView("pyqs");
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
                setSelectedSubtopic(null);
              }}
            >
              Dashboard
            </button>
            <button
              className={`nav-btn ${view === "pyqs" ? "active" : ""}`}
              onClick={() => setView("pyqs")}
            >
              PYQ Explorer
            </button>
          </nav>
        </div>

        <div className="topbar-right">
          {auth ? (
            <>
              <button className="ghost-btn" onClick={() => setShowLLMModal(true)}>
                AI Settings {llm.apiKey ? "· Connected" : ""}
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
          <div className="sidebar-label">Subjects</div>
          <button
            className={`topic-btn ${selectedTopic === null ? "active" : ""}`}
            onClick={() => {
              setSelectedTopic(null);
              setSelectedSubtopic(null);
            }}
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
                    setSelectedSubtopic(null);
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
            <div className="dashboard">
              <section className="hero-card">
                <div className="hero-top">
                  <div>
                    <span className="eyebrow">PRELIMS GS · 1995–2026</span>
                    <h2>Preparation Overview</h2>
                    <p className="muted">
                      {auth
                        ? `Tracking ${progressStats.doneMicro} of ${progressStats.totalMicro} microthemes completed.`
                        : "Check off subtopics and microthemes as you complete them to track your readiness."}
                    </p>
                  </div>
                  <div className="hero-pct">
                    <span className="pct-number">{progressStats.pct}%</span>
                    <span className="pct-label">Prepared</span>
                  </div>
                </div>
                <div className="progress-track lg">
                  <div className="progress-fill" style={{ width: `${progressStats.pct}%` }} />
                </div>
                <div className="hero-stats">
                  <div>
                    <span className="stat-label">Questions</span>
                    <strong className="stat-value">{totalAllQuestions.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Subjects</span>
                    <strong className="stat-value">{summary.length}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Microthemes</span>
                    <strong className="stat-value">{progressStats.totalMicro}</strong>
                  </div>
                </div>
              </section>

              <section className="tracker-section">
                <div className="section-head">
                  <div>
                    <h3>Syllabus Preparation Tracker</h3>
                    <p className="muted">
                      Expand any subject to check off subtopics &amp; microthemes, or jump straight to PYQs.
                    </p>
                  </div>
                  {!auth && (
                    <button className="ghost-btn" onClick={() => setShowAuthModal(true)}>
                      Login to Save Progress
                    </button>
                  )}
                </div>

                <div className="tracker-list">
                  {fullTree.map((topic) => {
                    const topicMicroIds: number[] = [];
                    for (const s of topic.subtopics) {
                      for (const m of s.children) topicMicroIds.push(m.id);
                    }
                    const topicDone = topicMicroIds.filter((id) => completedIds.has(id)).length;
                    const topicPct =
                      topicMicroIds.length > 0 ? Math.round((topicDone / topicMicroIds.length) * 100) : 0;
                    const isOpen = !!expandedTopics[topic.id];

                    return (
                      <div key={topic.id} className="tracker-card">
                        <div
                          className="tracker-header"
                          onClick={() =>
                            setExpandedTopics((prev) => ({ ...prev, [topic.id]: !prev[topic.id] }))
                          }
                        >
                          <div className="tracker-title-row">
                            <span className="chevron">{isOpen ? "▾" : "▸"}</span>
                            <strong>{topic.name}</strong>
                            <span className="muted-pill">{topic.question_count} PYQs</span>
                          </div>

                          <div className="tracker-meta">
                            <span className="tabular">
                              {topicDone}/{topicMicroIds.length} ({topicPct}%)
                            </span>
                            <div className="progress-track sm">
                              <div className="progress-fill" style={{ width: `${topicPct}%` }} />
                            </div>
                            <button
                              className="ghost-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                jumpToPractice(topic.id);
                              }}
                            >
                              Practice
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="tracker-body">
                            {topic.subtopics.map((sub) => {
                              const subIds = sub.children.map((c) => c.id);
                              const subDone = subIds.filter((id) => completedIds.has(id)).length;
                              const allSubDone = subIds.length > 0 && subDone === subIds.length;
                              const subPct = subIds.length > 0 ? Math.round((subDone / subIds.length) * 100) : 0;

                              return (
                                <div key={sub.id} className="tracker-sub">
                                  <div className="tracker-sub-head">
                                    <label className="check-label">
                                      <input
                                        type="checkbox"
                                        checked={allSubDone}
                                        onChange={() => handleToggleProgress(sub.id, !allSubDone)}
                                      />
                                      <span className="sub-name">{sub.name}</span>
                                    </label>
                                    <div className="tracker-sub-actions">
                                      <span className="tabular muted">
                                        {subDone}/{subIds.length} · {subPct}%
                                      </span>
                                      <button
                                        className="link-btn"
                                        onClick={() => jumpToPractice(topic.id, { id: sub.id, name: sub.name })}
                                      >
                                        {sub.question_count} Q ›
                                      </button>
                                    </div>
                                  </div>

                                  <div className="micro-check-grid">
                                    {sub.children.map((m) => {
                                      const checked = completedIds.has(m.id);
                                      return (
                                        <div key={m.id} className={`micro-check-item ${checked ? "done" : ""}`}>
                                          <label className="check-label">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() => handleToggleProgress(m.id)}
                                            />
                                            <span>{m.name}</span>
                                          </label>
                                          <button
                                            className="link-btn"
                                            onClick={() => jumpToPractice(topic.id, { id: m.id, name: m.name })}
                                          >
                                            {m.question_count} Q ›
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="summary-card">
                <div className="summary-head">
                  <h3>Prelims GS Weightage Summary</h3>
                  <span className="muted">Click any row to filter PYQs</span>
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
                      <tr key={row.id} onClick={() => jumpToPractice(row.id)}>
                        <td className="topic-name">{row.name}</td>
                        <td className="avg-blue tabular">
                          {row.since_2011_avg} Q/yr ({row.since_2011_pct}%)
                        </td>
                        <td className="avg-amber tabular">
                          {row.last_3y_avg} Q/yr ({row.last_3y_pct}%)
                        </td>
                        <td className="tabular">
                          {row.total_questions} ({row.overall_pct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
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
                          <span className="subtopic-pct tabular">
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
                              <span>{completedIds.has(m.id) ? "✓ " : ""}{m.name}</span>
                              <span className="micro-count tabular">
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
                      <span className="muted tabular">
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

        <aside className={`right-panel ${sideExpanded ? "expanded" : ""}`}>
          {!auth ? (
            <div className="locked-panel">
              <h3>Notes &amp; AI Discussion</h3>
              <p className="muted">
                Questions, trend percentages, and syllabus overview are public. Log in to track your preparation,
                view topic notes, and discuss in chat.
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
                <button
                  className="panel-expand-btn"
                  onClick={() => setSideExpanded((v) => !v)}
                  title={sideExpanded ? "Collapse panel" : "Expand panel"}
                >
                  {sideExpanded ? "→←" : "←→"}
                </button>
              </div>

              {sideTab === "notes" ? (
                <div className="panel-body">
                  {!selectedTopic && !selectedSubtopic ? (
                    <p className="muted">
                      Select any Topic, Subtopic, or Microtheme to view or generate revision notes.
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
                          <p className="model-meta">
                            Model: {noteData.model_name} · {noteData.pyq_summary?.total_questions ?? 0} PYQs analyzed ·
                            Updated {new Date(noteData.updated_at).toLocaleString()}
                          </p>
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
