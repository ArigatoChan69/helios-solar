import type { Layout, LayoutInput, Point } from "./model";
import init, { solve } from "./wasm/helios.js";

let ready: Promise<void> | undefined;
export function initialize(): Promise<void> {
  return (ready ??= init()
    .then(() => undefined)
    .catch((error) => {
      ready = undefined;
      throw error;
    }));
}

/** Run after initialize() in a Worker. Rust returns full-precision coordinates. */
export function layout(input: LayoutInput): Layout {
  const start = performance.now();
  const result: Layout = JSON.parse(solve(JSON.stringify(input)));
  result.elapsed = performance.now() - start;
  return result;
}

const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function touches(a: Point, b: Point, c: Point, d: Point) {
  function overlap(x: number, y: number, u: number, v: number) {
    return Math.min(x, y) <= Math.max(u, v) && Math.min(u, v) <= Math.max(x, y);
  }
  return (
    overlap(a.x, b.x, c.x, d.x) &&
    overlap(a.y, b.y, c.y, d.y) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0
  );
}

/** Synchronous guard for in-progress sketches. Rust repeats validation at solve time. */
export function validatePolygon(points: Point[]): boolean {
  const n = points.length;
  if (
    n < 3 ||
    n > 1024 ||
    points.some((p) => !(Math.abs(p.x) <= 1e6 && Math.abs(p.y) <= 1e6))
  )
    return false;
  let twiceArea = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[(i + 1) % n],
      c = points[(i + 2) % n];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-4) return false;
    if (
      cross(a, b, c) === 0 &&
      (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y) > 0
    )
      return false;
    twiceArea += cross(points[0], a, b);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (touches(a, b, points[j], points[(j + 1) % n])) return false;
    }
  }
  return Math.abs(twiceArea) >= 2e-4;
}
