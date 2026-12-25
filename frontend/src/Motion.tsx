import {
  createContext,
  ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const Frames = createContext<Map<string, number[]>>(new Map());

export function MotionSession({
  user,
  children,
}: {
  user?: string;
  children: ReactNode;
}) {
  const frames = useMemo(() => new Map<string, number[]>(), [user]);
  return <Frames.Provider value={frames}>{children}</Frames.Provider>;
}

// A commit's counters and geometry share a timestamp, including after interruption.
type Tick = (time: number) => void;
const pending = new Set<Tick>();
let frame = 0;
function draw(time: number) {
  frame = 0;
  pending.forEach((tick) => tick(time));
  if (pending.size) frame = requestAnimationFrame(draw);
}
function schedule(tick: Tick) {
  pending.add(tick);
  if (!frame) frame = requestAnimationFrame(draw);
  return () => {
    pending.delete(tick);
    if (!pending.size) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

/** Interpolate only the displayed values. React state always holds exact data. */
export function useTween(
  id: string,
  target: number[],
  paint: (values: number[]) => void,
  ms = 550,
  initial?: number[],
  formatKey = "",
) {
  const frames = useContext(Frames);
  const painter = useRef(paint);
  const signature = target.join(",");
  useLayoutEffect(() => {
    painter.current = paint;
  });
  useLayoutEffect(() => {
    const from = frames.get(id) ?? initial ?? [];
    const render = (values: number[]) => {
      frames.set(id, values);
      painter.current(values);
    };
    const start = target.map((_, i) => from[i] ?? initial?.[i] ?? 0);
    if (reduced.matches || !ms || target.every((v, i) => v === start[i])) {
      render(target);
      return;
    }
    render(start);
    let began: number | undefined;
    const stop = schedule((now) => {
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      if (t === 1 || reduced.matches || document.hidden) {
        render(target);
        stop();
        return;
      }
      const ease = t * t * (3 - 2 * t);
      render(target.map((end, i) => start[i] + (end - start[i]) * ease));
    });
    return stop;
  }, [frames, id, signature, ms, formatKey]);
}

const countFormat = new Intl.NumberFormat("en-IN");
export function Figure({
  id,
  value,
  digits = 0,
  suffix = "",
  format,
  ms,
}: {
  id: string;
  value: number;
  digits?: number;
  suffix?: string;
  format?: (n: number) => string;
  ms?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const label = (n: number) =>
    (format
      ? format(n)
      : digits
        ? n.toFixed(digits)
        : countFormat.format(Math.round(n))) + suffix;
  useTween(
    id,
    [value],
    ([n]) => {
      const el = ref.current!;
      const text = label(n);
      if (el.textContent !== text) el.textContent = text;
    },
    ms,
    undefined,
    digits + suffix,
  );
  return (
    <span className="motion-number" data-size={label(value)}>
      <span ref={ref} />
    </span>
  );
}

export function Bar({
  id,
  value,
  color,
  vertical = false,
  ms,
}: {
  id: string;
  value: number;
  color?: string;
  vertical?: boolean;
  ms?: number;
}) {
  const ref = useRef<HTMLElement>(null);
  useTween(
    id,
    [Math.min(100, Math.max(0, value || 0))],
    ([n]) => {
      ref.current!.style.transform =
        (vertical ? "scaleY(" : "scaleX(") + n / 100 + ")";
    },
    ms,
  );
  return (
    <i
      ref={ref}
      className={vertical ? "motion-column" : "motion-bar"}
      style={{ background: color }}
    />
  );
}

export function Progress({
  id,
  value,
  max,
}: {
  id: string;
  value: number;
  max: number;
}) {
  const ref = useRef<HTMLProgressElement>(null);
  useTween(
    id,
    [max ? value / max : 0],
    ([v]) => {
      ref.current!.value = v * max;
    },
    550,
    undefined,
    String(max),
  );
  return (
    <progress
      ref={ref}
      max={max}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    />
  );
}

// Keep disappearing chart positions alive until they have shrunk to zero.
export function useChartSlots<T>(items: T[]) {
  const previous = useRef(items);
  const [size, setSize] = useState(items.length);
  const rows = items.concat(previous.current.slice(items.length, size));
  useLayoutEffect(() => {
    previous.current = rows;
  });
  useLayoutEffect(() => {
    if (size === items.length) return;
    if (size < items.length || reduced.matches) {
      setSize(items.length);
      return;
    }
    const timer = setTimeout(() => setSize(items.length), 600);
    return () => clearTimeout(timer);
  }, [size, items.length]);
  return rows;
}

type Slice = { share: number; color: string };
export function Ring({
  id,
  slices,
  active,
  highlight,
  choose,
}: {
  id: string;
  slices: Slice[];
  active?: number;
  highlight?: (index?: number) => void;
  choose?: (index: number) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const slots = useChartSlots(slices);
  // Compute offsets from the same intermediate shares as the arc lengths.
  useTween(
    id,
    slots.map((s, i) => (i < slices.length ? s.share : 0)),
    (shares) => {
      let offset = 0;
      Array.from(ref.current!.children).forEach((circle, i) => {
        const size = shares[i];
        const gap = slices.length === 1 ? 0 : Math.min(0.32, size / 6);
        circle.setAttribute("stroke-dasharray", size - gap + " 100");
        circle.setAttribute("stroke-dashoffset", String(-offset));
        offset += size;
      });
    },
  );
  return (
    <svg ref={ref} viewBox="0 0 240 240" aria-hidden="true">
      {slots.map((s, i) => (
        <circle
          key={i}
          pointerEvents={i >= slices.length ? "none" : undefined}
          cx="120"
          cy="120"
          r="94"
          fill="none"
          transform="rotate(-90 120 120)"
          pathLength="100"
          stroke={s.color}
          strokeWidth={active === i ? 43 : 36}
          opacity={active == null || active === i ? 1 : 0.48}
          onMouseEnter={() => highlight?.(i)}
          onMouseLeave={() => highlight?.()}
          onClick={() => choose?.(i)}
        />
      ))}
    </svg>
  );
}
