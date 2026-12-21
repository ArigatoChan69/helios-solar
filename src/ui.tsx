import { useState, type ReactNode } from "react";
import type { Layout, Project, Point } from "./model";
import type { Simulation } from "./sim/core";
export type Edit = (patch: Partial<Project>) => void;
export type Props = {
  project: Project;
  layout: Layout;
  sim?: Simulation;
  update: Edit;
  bm: boolean;
};
export type Editor = Props & {
  selected: string;
  select: (id: string) => void;
  go: (tab: number) => void;
  notify: (s: string) => void;
};
export const tr = (bm: boolean) => (en: string, ms: string) => (bm ? ms : en);
export const centre = (pts: Point[]) =>
  pts.reduce(
    (a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }),
    { x: 0, y: 0 },
  );
export function bounds(pts: Point[]) {
  if (!pts.length)
    pts = [
      { x: 0, y: 0 },
      { x: 10, y: 7 },
    ];
  const xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y),
    x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(0.1, Math.max(...xs) - x),
    h = Math.max(0.1, Math.max(...ys) - y);
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}
export function NumberField({
  label,
  value,
  unit = "",
  onChange,
  min = 0,
  max = 5000,
  step = 0.01,
}: {
  label: string;
  value: number;
  unit?: string;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const [draft, set] = useState<string>();
  return (
    <label>
      {label}
      <span className="number">
        <input
          type="number"
          aria-label={label}
          value={draft ?? +value.toFixed(5)}
          min={min}
          max={max}
          step={step}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n) && n >= min && n <= max && n !== value)
              onChange(step === 1 ? Math.round(n) : n);
            set(undefined);
          }}
        />
        {unit && <span>{unit}</span>}
      </span>
    </label>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <dialog
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onCancel={close}
    >
      <div className="row">
        <h2>{title}</h2>
        <button onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}
