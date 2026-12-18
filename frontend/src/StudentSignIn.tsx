import { useState, useEffect, FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
} from "lucide-react";
import { AuthSession, authRequest } from "./api";
import { Companion } from "./Companion";

type Step = "login" | "signup" | "verify" | "forgot" | "reset";
const headings = {
  login: "Welcome back",
  signup: "Create your study profile",
  verify: "Verify your email",
  forgot: "Forgot your password?",
  reset: "Set a new password",
};
const actions = {
  login: "Sign in",
  signup: "Send verification code",
  verify: "Create account",
  forgot: "Send reset code",
  reset: "Reset password",
};

export function StudentSignIn({
  onSuccess,
}: {
  onSuccess: (session: AuthSession) => void;
}) {
  const [step, setStep] = useState<Step>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [consoleMail, setConsoleMail] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const verifying = step === "verify" || step === "reset";
  const recovering = step === "forgot" || step === "reset";
  const login = step === "login";

  useEffect(() => {
    if (!seconds) return;
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  function go(next: Step) {
    setError("");
    setMessage("");
    setVisible(false);
    setStep(next);
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    const delivery = await authRequest<{ console?: boolean }>("code", {
      email,
      purpose: recovering ? "reset" : "signup",
    });
    setConsoleMail(Boolean(delivery.console));
    go(recovering ? "reset" : "verify");
    setSeconds(60);
    if (verifying)
      setMessage("Request sent. Use the latest code you received.");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") || "");
    const code = String(fields.get("code") || "").trim();
    void perform(async () => {
      if (!verifying && !login) return sendCode();
      if (step === "reset") {
        if (password !== fields.get("confirm"))
          throw new Error("The passwords don’t match.");
        await authRequest("password/reset", { email, password, code });
        go("login");
        setMessage("Password updated. Sign in with your new password.");
        return;
      }
      const session = login
        ? await authRequest<AuthSession>("login", { email, password })
        : await authRequest<AuthSession>("register", {
            email,
            password,
            code,
            name,
          });
      onSuccess(session);
    });
  }

  return (
    <>
      <div className="account-art" aria-hidden="true">
        <Companion />
      </div>
      <form
        className="student-signin"
        key={step}
        onSubmit={submit}
        aria-labelledby="auth-title"
      >
        <h2 id="auth-title">{headings[step]}</h2>
        {verifying ? (
          <>
            <p>
              {recovering
                ? "If you have an account, check "
                : "If you’re new here, check "}
              {consoleMail ? "the Django terminal" : <b>{email}</b>} for a six-digit code. It expires in 10 minutes.
              {!recovering && " Already registered? Sign in instead."}
            </p>
            <input type="hidden" autoComplete="username" value={email} />
            <label>
              One-time code
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
                required
              />
            </label>
            <div className="code-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => go(recovering ? "forgot" : "signup")}
              >
                Change email
              </button>
              <button
                type="button"
                disabled={busy || seconds > 0}
                onClick={() => perform(sendCode)}
              >
                Resend{seconds > 0 ? " in " + seconds + "s" : " code"}
              </button>
            </div>
          </>
        ) : (
          <>
            {step === "signup" && (
              <label>
                First name
                <input
                  autoComplete="given-name"
                  placeholder="Your name"
                  maxLength={60}
                  value={name}
                  readOnly={busy}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
            )}
            {step === "forgot" && (
              <p>
                Enter your registered email address to request a
                one-time reset code.
              </p>
            )}
            <label>
              Email address
              <span className="auth-input">
                <Mail />
                <input
                  type="email"
                  name="email"
                  autoComplete="username"
                  value={email}
                  readOnly={busy}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="you@example.com"
                  maxLength={254}
                />
              </span>
            </label>
          </>
        )}
        {(login || verifying) && (
          <>
            <div>
              <label htmlFor="student-password">
                {login ? "UPSC Prep password" : "New UPSC Prep password"}
              </label>
              <div className="auth-input">
                <LockKeyhole />
                <input
                  id="student-password"
                  type={visible ? "text" : "password"}
                  name="password"
                  required
                  minLength={login ? 1 : 8}
                  maxLength={128}
                  autoComplete={login ? "current-password" : "new-password"}
                  placeholder={
                    login ? "Enter your app password" : "At least 8 characters"
                  }
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>
            {step === "reset" && (
              <label>
                Confirm new password
                <input
                  type={visible ? "text" : "password"}
                  name="confirm"
                  autoComplete="new-password"
                  required
                  maxLength={128}
                />
              </label>
            )}
            {login ? (
              <button
                type="button"
                className="forgot-link"
                disabled={busy}
                onClick={() => go("forgot")}
              >
                Forgot password?
              </button>
            ) : (
              <small>
                Choose a unique password for UPSC Prep. Never enter your email account
                password here.
              </small>
            )}
          </>
        )}
        {error && <div role="alert">{error}</div>}
        {message && <div role="status">{message}</div>}
        <button className="primary" disabled={busy}>
          {busy ? "Please wait…" : actions[step]} <ArrowRight />
        </button>
        <div className="auth-switch">
          {login ? (
            <>
              New to UPSC Prep?{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => go("signup")}
              >
                Sign up
              </button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => go("login")}>
              <ArrowLeft /> Back to sign in
            </button>
          )}
        </div>
      </form>
    </>
  );
}
