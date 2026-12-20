export function PracticeDivider({
  width,
  resize,
}: {
  width: number;
  resize: (n: number) => void;
}) {
  return (
    <div
      className="practice-divider"
      role="separator"
      aria-label="Resize study panels"
      tabIndex={0}
      aria-orientation="vertical"
      aria-valuemin={35}
      aria-valuemax={65}
      aria-valuenow={width}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        const value = Math.min(
          65,
          Math.max(35, Math.round((100 * (e.clientX - box.left)) / box.width)),
        );
        resize(value);
        localStorage.setItem("practice-width", String(value));
      }}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        const value = Math.min(
          65,
          Math.max(35, width + (e.key === "ArrowLeft" ? -2 : 2)),
        );
        resize(value);
        localStorage.setItem("practice-width", String(value));
      }}
    />
  );
}
