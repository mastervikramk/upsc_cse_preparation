import { FormEvent, useEffect, useState } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { authRequest, request } from "./api";
import { Modal } from "./study";
import "./AccountSecurity.css";

type Activity = { last_login: string | null; previous_login: string | null };
type Step = "overview" | "current" | "change" | "revoke";

function date(iso: string | null) {
  return iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      }) + " IST"
    : "No previous sign-in";
}

export function AccountSecurity({
  close,
  signedOut,
}: {
  close: () => void;
  signedOut: (message: string) => void;
}) {
  const [activity, setActivity] = useState<Activity>();
  const [step, setStep] = useState<Step>("overview");
  const [busy, setBusy] = useState(false);
  const [visible, showPassword] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<Activity>("/api/auth/security", { signal: controller.signal })
      .then(setActivity)
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Couldn’t load sign-in activity.");
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  function move(next: Step) {
    setStep(next);
    showPassword(false);
    setError("");
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (step === "current") {
        const response = await authRequest<{ retry_after: number }>(
          "password/change/code",
          {
            current_password: String(fields.get("password") || ""),
          },
        );
        setSeconds(response.retry_after);
        move("change");
      } else if (step === "change") {
        const password = String(fields.get("password") || "");
        if (password !== fields.get("confirm"))
          throw new Error("The passwords don’t match.");
        await authRequest("password/change", {
          code: String(fields.get("code") || "").trim(),
          password,
        });
        signedOut("Password changed. Sign in again on each device.");
      } else if (step === "revoke") {
        await authRequest("logout-all");
        signedOut("You’ve signed out on all devices.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const changing = step === "change";
  return (
    <Modal close={close}>
      <div className="security-heading">
        <ShieldCheck size={28} /> Account Security
      </div>
      {step === "overview" ? (
        <div className="security-overview">
          <div className="security-info">
            <small>Current sign-in</small>
            <strong>{activity ? date(activity.last_login) : "Loading…"}</strong>
            {activity && (
              <small>Previous sign-in · {date(activity.previous_login)}</small>
            )}
          </div>
          <button className="primary" onClick={() => move("current")}>
            <LockKeyhole />
            Change password
          </button>
          <button className="soft" onClick={() => move("revoke")}>
            <LogOut />
            Sign out everywhere
          </button>
          <small>
            Don’t recognize a sign-in? Change your password to sign out all
            devices and protect your account.
          </small>
        </div>
      ) : (
        <form
          className="student-signin security-form"
          key={step}
          onSubmit={submit}
        >
          {step === "revoke" ? (
            <>
              <h2>Sign out on all devices?</h2>
              <p>
                This includes your current browser. Your notes and progress will
                be saved.
              </p>
              <button className="primary" disabled={busy}>
                Confirm sign out
              </button>
            </>
          ) : (
            <>
              <h2>{changing ? "Set a new password" : "Change password"}</h2>
              <p>
                {changing
                  ? "Enter the six-digit code sent to your registered inbox. It expires in 10 minutes."
                  : "Confirm your current UPSC Prep password to receive a verification code."}
              </p>
              {changing && (
                <label>
                  One-time code
                  <input
                    required
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="000000"
                  />
                </label>
              )}
              <div>
                <label htmlFor="change-password">
                  {changing ? "New password" : "Current password"}
                </label>
                <div className="auth-input">
                  <LockKeyhole />
                  <input
                    id="change-password"
                    name="password"
                    required
                    type={visible ? "text" : "password"}
                    autoComplete={
                      changing ? "new-password" : "current-password"
                    }
                    minLength={changing ? 15 : 1}
                    maxLength={128}
                  />
                  <button
                    type="button"
                    onClick={() => showPassword(!visible)}
                    aria-label={visible ? "Hide password" : "Show password"}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </div>
              {changing && (
                <>
                  <label>
                    Confirm new password
                    <input
                      required
                      name="confirm"
                      type={visible ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={15}
                      maxLength={128}
                    />
                  </label>
                  <small>
                    Use 15–128 characters. Changing your password signs you out
                    on all devices.
                  </small>
                </>
              )}
              <button
                className="primary"
                disabled={busy || (!changing && seconds > 0)}
              >
                {busy
                  ? "Please wait…"
                  : changing
                    ? "Save new password"
                    : seconds
                      ? "Send code in " + seconds + "s"
                      : "Send verification code"}
              </button>
              {changing && (
                <button
                  type="button"
                  disabled={busy || seconds > 0}
                  onClick={() => move("current")}
                >
                  {seconds
                    ? "Resend in " + seconds + "s"
                    : "Verify password to resend"}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => move("overview")}
          >
            <ArrowLeft /> Back to security
          </button>
        </form>
      )}
      {error && (
        <div role="alert" className="error-banner">
          {error}
        </div>
      )}
    </Modal>
  );
}
