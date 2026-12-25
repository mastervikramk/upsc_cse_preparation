import { PageTitle } from "./study";
import { useId, useEffect, useState, useRef } from "react";
import { useTween } from "./Motion";
import { request } from "./api";

export function useResource<T>(path: string, version?: string) {
  const [result, set] = useState<{ path: string; value: T }>();
  const [error, fail] = useState("");
  const [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fail("");
    const timer = setTimeout(
      () =>
        request<T>(path, { signal: controller.signal })
          .then((value) => {
            if (!controller.signal.aborted) set({ path, value });
          })
          .catch((e) => {
            if (!controller.signal.aborted) fail(String(e));
          }),
      0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, revision, version]);
  return {
    value: result?.value,
    pending: result?.path !== path,
    error,
    retry: () => reload((v) => v + 1),
  };
}

export function Dial({
  id,
  percent,
  size = 52,
  ms = 550,
}: {
  id: string;
  percent: number;
  size?: number;
  ms?: number;
}) {
  const arc = useRef<SVGCircleElement>(null);
  useTween(
    id,
    [Math.min(100, Math.max(0, percent))],
    ([n]) => {
      arc.current!.setAttribute("stroke-dasharray", n + " 100");
    },
    ms,
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      className="dial-svg"
      fill="none"
      strokeWidth="4"
    >
      <circle cx="24" cy="24" r="20" stroke="currentColor" opacity=".16" />
      <circle
        ref={arc}
        cx="24"
        cy="24"
        r="20"
        pathLength="100"
        stroke="currentColor"
        strokeLinecap="round"
        transform="rotate(-90 24 24)"
      />
    </svg>
  );
}

export function Greeting({ name }: { name: string }) {
  const hour = () =>
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        hourCycle: "h23",
      }).format(new Date()),
    );
  const [h, set] = useState(hour);
  useEffect(() => {
    const timer = setInterval(() => set(hour()), 60000);
    return () => clearInterval(timer);
  }, []);
  const night = h >= 21 || h < 5,
    morning = h >= 5 && h < 12,
    noon = h >= 12 && h < 17;
  return (
    <PageTitle>
      <h1 className="salute">
        <svg
          key={night ? "moon" : noon ? "day" : morning ? "rise" : "set"}
          viewBox="0 0 48 48"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          {night ? (
            <>
              <path
                d="M22 5A19 19 0 1 0 43 28Q20 32 22 5"
                fill="#ffc870"
                stroke="none"
              />
              <path d="M34 6v12m-6-6h12M41 19v4m-2-2h4" />
            </>
          ) : (
            <>
              <g
                className="sun-icon"
                transform={noon ? "translate(24 24)" : "translate(24 30)"}
              >
                <path
                  d={
                    noon
                      ? "M-12 0a12 12 0 1 0 24 0a12 12 0 1 0 -24 0"
                      : "M-13 0a13 13 0 0 1 26 0Z"
                  }
                  stroke="none"
                  fill="currentColor"
                />
                {Array.from({ length: noon ? 12 : 7 }, (_, i) => (
                  <path
                    d="M-17 0h-4"
                    key={i}
                    transform={"rotate(" + i * 30 + ")"}
                  />
                ))}
              </g>
              {!noon && <path d="M5 35h38M13 41h22" stroke="var(--forest)" />}
            </>
          )}
        </svg>
        <span>
          Good {morning ? "morning" : noon ? "afternoon" : "evening"}, {name}
        </span>
      </h1>
    </PageTitle>
  );
}

// A small engraved cityscape, rendered at the card's native resolution.
export function Skyline() {
  const uid = useId().replace(/:/g, "");
  const hatch = "h" + uid,
    tree = "t" + uid;
  return (
    <svg
      className="skyline"
      viewBox="0 0 510 220"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M1 0v4" stroke="#805f3e" strokeWidth=".8" opacity=".55" />
        </pattern>
        <g id={tree}>
          <path
            d="M0 0c-27 0-28-26-15-32Q-9-65 9-47q14 8 11 23C37-6 16 1 0 0"
            fill="currentColor"
          />
          <path
            d="M1 13v-45M0-13l-12-10M1-19l10-11"
            stroke="#93ad93"
            strokeWidth="1.6"
          />
        </g>
      </defs>
      <circle cx="319" cy="112" r="87" fill="#ff803a" />
      <g stroke="#ffc187" strokeWidth=".85" opacity=".72">
        {Array.from({ length: 13 }, (_, i) => (
          <path
            key={i}
            d={"M" + (237 + i * 2) + " " + (114 + i * 5) + "h" + (164 - i * 4)}
          />
        ))}
      </g>
      <path
        d="M108 74h88m-59-7h39m220 23h96m-77-6h27M51 119h72"
        stroke="#c5cead"
        opacity=".6"
      />
      <path
        d="M143 42q9 0 13 7 6-10 17-10m6 14q6 0 10 6 5-8 12-8m227-13q6 0 11 6 3-9 12-10"
        stroke="#ffebbf"
        strokeWidth="2"
      />
      <path d="M0 204q80-67 145-51t128 3q108-85 237-12v75H0Z" fill="#486851" />
      <path
        d="M0 200q73-33 112-29 71 5 134 0 145-48 264-11v60H0"
        fill="#81987a"
      />
      <g fill="#d9bf8f" stroke="#364838" strokeWidth="1.6">
        {[136, 366].map((x) => (
          <g key={x} transform={"translate(" + x + " 108)"}>
            <path d="M0 76V27h15V11h6Q31-8 41 11h6v16h15v49Z" />
            <path d="M10 28h41M13 14h36M31 3v-9M18 21h26" />
            {Array.from({ length: 7 }, (_, i) => (
              <path key={i} d={"M" + (7 + i * 8) + " 35v26"} strokeWidth="3" />
            ))}
          </g>
        ))}
      </g>
      <g
        transform="translate(207 18)"
        stroke="#4b4936"
        strokeWidth="1.8"
        fill="#ffdb9e"
      >
        <path d="M-16 173v-8h8v-8h6V77h-4V65H0V53h8V33h14v-5h57v5h14v20h8v12h6v12h-4v80h6v8h7v8Z" />
        <path d="M73 32h20v21h8v12h6v12h-4v80h6v8H76V81H73Z" fill="#bd865c" />
        <path d="M0 78h102M-6 72h113M-3 64h108M5 53h92M12 39h75M-6 158h112M-12 165h125" />
        <path d="M26 157v-37a24 32 0 0 1 48 0v37" fill="#365644" />
        <path
          d="M26 157v-37a24 32 0 0 1 48 0Q69 96 58 96q-19 0-19 30v31"
          fill="#a47250"
        />
        <path
          d="M18 150v-35a32 36 0 0 1 64 0v35"
          stroke="#9d6b4e"
          fill="none"
        />
        <path
          d="M4 80h17v77H4zM81 81h19v75H81zM80 41h11v10H80z"
          fill={"url(#" + hatch + ")"}
          stroke="none"
        />
        <path d="M23 28h56l-8-7H30Z" />
        <path d="M50 20V-5" />
        <path d="M51-4q9-5 22 0v11q-11-5-22 0Z" stroke="none" fill="#ff9352" />
        <path d="M51 0q9-5 22 0v4q-11-5-22 0Z" fill="#fff" stroke="none" />
        <path d="M51 4q9-5 22 0v4q-11-5-22 0Z" fill="#429759" stroke="none" />
        <circle
          cx="62"
          cy="-.5"
          r="1.4"
          stroke="#273b82"
          strokeWidth=".7"
          fill="none"
        />
        <g fill="#926545" stroke="none">
          <circle cx="16" cy="60" r="4" />
          <circle cx="84" cy="60" r="4" />
          <text fontSize="8" letterSpacing="2" x="33" y="50">
            INDIA
          </text>
        </g>
      </g>
      <path d="M60 196h415v9H60Z" fill="#ad8a61" />
      <path
        d="M147 191h232m-221 5h222m-211 6h212"
        stroke="#ffe1a3"
        strokeWidth="3"
      />
      {[59, 105, 118, 159, 367, 410, 449, 480].map((x, i) => (
        <use
          key={x}
          href={"#" + tree}
          transform={
            "translate(" +
            x +
            " " +
            (188 + (i % 3) * 6) +
            ") scale(" +
            ((i % 3) * 0.4 + 0.75) +
            ")"
          }
          color={i % 2 ? "#274d3f" : "#527459"}
        />
      ))}
      <path
        d="M0 211q53-32 150-13 104 19 237-2 74-11 123-4v28H0Z"
        fill="#173a32"
      />
      <path d="M0 214q88-30 181-9m133 9q101-28 184-8" stroke="#739577" />
    </svg>
  );
}
