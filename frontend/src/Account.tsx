import { StudentSignIn } from "./StudentSignIn";
import { useState, FormEvent } from "react";
import {
  AuthSession,
  loadLLMSettings,
  saveLLMSettings,
  testLLMConnection,
  LLMSettings,
} from "./api";
import { Modal, useStudy } from "./study";
import { GoalSettings } from "./Review";
import { ChevronRight, Timer } from "lucide-react";
export function Account({
  auth,
  notice,
  success,
  close,
}: {
  auth: AuthSession | null;
  notice: string;
  success: (a: AuthSession) => void;
  close: () => void;
}) {
  const [goals, showGoals] = useState(false);
  const { data } = useStudy();
  const [llm, setLlm] = useState<LLMSettings>(() => loadLLMSettings());
  const [llmTestStatus, setLlmTestStatus] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);
  const [llmTesting, setLlmTesting] = useState(false);

  function handleSaveLLM(e: FormEvent) {
    e.preventDefault();
    saveLLMSettings(llm);
    close();
  }

  async function handleTestLLM() {
    if (!auth) return;
    setLlmTesting(true);
    setLlmTestStatus(null);
    try {
      const res = await testLLMConnection(llm);
      setLlmTestStatus({
        ok: res.ok,
        msg: res.ok ? `Connected (${res.model}): ${res.reply}` : res.reply,
      });
    } catch (err) {
      setLlmTestStatus({
        ok: false,
        msg: err instanceof Error ? err.message : "Test failed",
      });
    } finally {
      setLlmTesting(false);
    }
  }

  if (auth && goals) return <GoalSettings close={() => showGoals(false)} />;
  return (
    <Modal close={close}>
      {!auth ? (
        <StudentSignIn
          notice={notice}
          onSuccess={(session) => {
            success(session);
            close();
          }}
        />
      ) : (
        <>
          <h2>Settings</h2>
          <button
            className="goal-link"
            onClick={() => showGoals(true)}
            disabled={!data.server_time}
          >
            <Timer />
            <span>
              Study preferences
              <small>
                {data.profile.goal} min daily goal · {data.profile.focus} min
                focus
              </small>
            </span>
            <ChevronRight />
          </button>
          <div className="settings-intro">
            <h3>AI Settings</h3>
            <small>Use the server defaults or connect your own provider.</small>
          </div>
          <form onSubmit={handleSaveLLM} className="modal-form">
            <label>
              Provider
              <select
                value={
                  !llm.baseUrl && !llm.model && !llm.apiKey
                    ? "server"
                    : [
                          "https://api.openai.com/v1",
                          "https://generativelanguage.googleapis.com/v1beta/openai",
                          "http://localhost:11434/v1",
                        ].includes(llm.baseUrl)
                      ? llm.baseUrl
                      : "custom"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "server") {
                    setLlm({ apiKey: "", baseUrl: "", model: "" });
                    return;
                  }
                  if (val === "custom") {
                    setLlm({
                      apiKey: "",
                      model: llm.model || "gpt-4o-mini",
                      baseUrl: "",
                    });
                    return;
                  }
                  const defaultModel = val.includes("generativelanguage")
                    ? "gemini-2.0-flash"
                    : val.includes("localhost")
                      ? "llama3.2"
                      : "gpt-4o-mini";
                  setLlm({ apiKey: "", baseUrl: val, model: defaultModel });
                }}
              >
                <option value="server">Django server settings</option>
                <option value="https://api.openai.com/v1">OpenAI</option>
                <option value="https://generativelanguage.googleapis.com/v1beta/openai">
                  Gemini (OpenAI-compatible)
                </option>
                <option value="http://localhost:11434/v1">Local Ollama</option>
                <option value="custom">Custom (OpenAI-compatible)</option>
              </select>
            </label>
            <label>
              Base URL
              <input
                value={llm.baseUrl}
                onChange={(e) =>
                  setLlm({ ...llm, apiKey: "", baseUrl: e.target.value })
                }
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
              API key (leave blank for server settings)
              <input
                type="password"
                placeholder="sk-... or AIza..."
                value={llm.apiKey}
                onChange={(e) => setLlm({ ...llm, apiKey: e.target.value })}
              />
            </label>
            {llmTestStatus && (
              <div
                className={llmTestStatus.ok ? "success-banner" : "error-banner"}
              >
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
              <button
                type="button"
                className="ghost-btn"
                onClick={() => close()}
              >
                Cancel
              </button>
              <button type="submit" className="primary-btn">
                Save
              </button>
            </div>
          </form>
        </>
      )}
    </Modal>
  );
}
