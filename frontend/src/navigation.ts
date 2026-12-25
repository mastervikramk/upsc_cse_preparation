import { useLayoutEffect, useRef } from "react";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const easing = "cubic-bezier(.22,.75,.2,1)";

// Measure the real button so variable widths and wrapped tabs stay aligned.
export function useIndicator<T extends HTMLElement>(
  selection: string | number | boolean,
) {
  const group = useRef<T>(null);
  useLayoutEffect(() => {
    const el = group.current;
    const button = el?.querySelector<HTMLElement>(
      ':scope > :is([aria-pressed="true"],[aria-current="page"],.active)',
    );
    if (!el || !button) return;
    const moving = el.classList.contains("sliding");
    el.classList.add("sliding");
    el.classList.toggle("moving", moving);
    const place = () => {
      const style = el.style;
      style.setProperty("--pill-x", button.offsetLeft + "px");
      style.setProperty("--pill-y", button.offsetTop + "px");
      style.setProperty("--pill-width", button.offsetWidth + "px");
      style.setProperty("--pill-height", button.offsetHeight + "px");
    };
    place();
    const observer = new ResizeObserver(() => {
      const style = el.style;
      if (
        style.getPropertyValue("--pill-x") === button.offsetLeft + "px" &&
        style.getPropertyValue("--pill-y") === button.offsetTop + "px" &&
        style.getPropertyValue("--pill-width") === button.offsetWidth + "px" &&
        style.getPropertyValue("--pill-height") === button.offsetHeight + "px"
      )
        return;
      el.classList.remove("moving");
      place();
    });
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [selection]);
  return group;
}

// Animate the difference between the last and the new layout, without
// stretching text or intercepting input during the movement.
export function useReorder<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  type Position = { x: number; y: number };
  const last = useRef(new Map<HTMLElement, Position>());
  const moves = useRef(new WeakMap<HTMLElement, Animation>());
  useLayoutEffect(() => {
    const next = new Map<HTMLElement, Position>();
    for (const child of ref.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue;
      const x = child.offsetLeft;
      const y = child.offsetTop;
      const before = last.current.get(child);
      next.set(child, { x, y });
      if (!before || (before.x === x && before.y === y) || reduced.matches)
        continue;
      const [dx, dy] = getComputedStyle(child)
        .translate.split(" ")
        .map(parseFloat);
      moves.current.get(child)?.cancel();
      moves.current.set(
        child,
        child.animate(
          [
            {
              translate:
                before.x -
                x +
                (dx || 0) +
                "px " +
                (before.y - y + (dy || 0)) +
                "px",
            },
            { translate: "0 0" },
          ],
          { duration: 350, easing },
        ),
      );
    }
    last.current = next;
  }, [order]);
  return ref;
}

// The workspace stays in place. Move matching panels from their last measured
// position and give new sections a small lift, with no screenshot or opacity layer.
export function usePageMotion(route: string) {
  const main = usePanel<HTMLElement>(route);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = main.current!;
    const previous = positions.current;
    const next = new Map<string, number>();
    const panels = el.querySelectorAll<HTMLElement>("[data-panel]");
    for (const panel of panels) {
      const key = panel.dataset.panel!;
      const top = panel.offsetTop;
      next.set(key, top);
      if (!previous.size || reduced.matches) continue;
      const delta = (previous.get(key) ?? top + 10) - top;
      if (delta)
        panel.animate(
          [
            { translate: "0 " + Math.min(40, Math.max(-40, delta)) + "px" },
            { translate: "0 0" },
          ],
          { duration: 350, easing },
        );
    }
    positions.current = next;
  }, [main, route]);
  return main;
}

// Keep the container mounted while its content changes. The natural height
// remains auto once the animation finishes, including after responsive reflow.
export function usePanel<T extends HTMLElement>(identity: string | boolean) {
  const ref = useRef<T>(null);
  const previous = useRef<number>(undefined);
  const running = useRef<Animation>(undefined);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const height =
      running.current?.playState === "running"
        ? el.getBoundingClientRect().height
        : previous.current;
    running.current?.cancel();
    const next = el.getBoundingClientRect().height;
    previous.current = next;
    if (height != null && Math.abs(height - next) > 1 && !reduced.matches) {
      running.current = el.animate(
        [
          { height: height + "px", overflow: "clip" },
          { height: next + "px", overflow: "clip" },
        ],
        { duration: 350, easing },
      );
    }
    const observer = new ResizeObserver(() => {
      if (running.current?.playState !== "running")
        previous.current = el.getBoundingClientRect().height;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [identity]);
  return ref;
}
