import { useEffect } from "react";
import type { AuthSession } from "./api";

const pending = new Set<Promise<void>>();
export function pendingActivity() {
  return Promise.all([...pending]);
}

export function useActivity(
  auth: AuthSession | null,
  topic?: number | null,
  sub?: number | null,
  enabled = true,
) {
  useEffect(() => {
    if (!auth || !enabled) return;
    let start = document.hidden ? 0 : Date.now();
    let lastInput = start;
    function flush() {
      if (!start) return;
      const end = Math.min(Date.now(), lastInput + 120000);
      const seconds = Math.min(30, Math.floor((end - start) / 1000));
      if (seconds < 1) return;
      start = end - ((end - start) % 1000);
      const task = fetch("/api/study/activity", {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + auth!.token,
        },
        body: JSON.stringify({ seconds, topic_id: topic, subtopic_id: sub }),
      })
        .then((response) => {
          if (!response.ok)
            console.warn("Study time could not be saved", response.status);
        })
        .catch(() => console.warn("Could not sync study time"));
      pending.add(task);
      void task.finally(() => pending.delete(task));
    }
    function interact() {
      if (document.hidden) return;
      const now = Date.now();
      if (!start || now - lastInput >= 120000) {
        flush();
        start = now;
      }
      lastInput = now;
    }
    function pause() {
      flush();
      start = 0;
    }
    function visibility() {
      if (document.hidden) pause();
      else interact();
    }
    const inputs = ["pointerdown", "keydown", "wheel", "touchmove", "scroll"];
    inputs.forEach((name) =>
      window.addEventListener(name, interact, { capture: true, passive: true }),
    );
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", visibility);
    const interval = setInterval(flush, 15000);
    return () => {
      clearInterval(interval);
      pause();
      inputs.forEach((name) =>
        window.removeEventListener(name, interact, true),
      );
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [auth, topic, sub, enabled]);
}
