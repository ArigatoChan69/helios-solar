import { initialize, layout } from "./geometry";
import { simulate, finance, quote } from "./sim/core";
import { electrical } from "./electric/core";
import type { Layout, Project } from "./model";
import type { Job, Result } from "./calculation";
function solve(p: Project) {
  const start = performance.now();
  const { design, objective } = p;
  if (objective === "fixed" || objective === "capacity")
    return layout({
      ...design,
      target: objective === "fixed" ? design.target : 0,
    });
  if (objective === "budget") {
    let lo = 0,
      hi = 10001;
    while (hi > lo + 1) {
      const mid = Math.floor((hi + lo) / 2),
        q = quote(p, mid);
      if (q.complete && q.price <= p.budget) lo = mid;
      else hi = mid;
    }
    const l = layout({ ...design, target: Math.max(1, lo) });
    if (!lo || l.panels.length > lo) {
      l.panels = [];
      l.issues.push("No in-budget array. Check costs and locks.");
    }
    return l;
  }
  let best: Layout | undefined,
    score = -Infinity;
  for (const orientation of [
    ...new Set([design.orientation, "portrait", "landscape", "auto"] as const),
  ]) {
    const full = layout({ ...design, orientation, target: 0 });
    for (const fraction of objective === "energy"
      ? [1]
      : [1, 0.75, 0.5, 0.25]) {
      const n = Math.round(full.panels.length * fraction);
      if (n < design.locked.length) continue;
      const l =
        fraction === 1
          ? full
          : layout({ ...design, orientation, target: Math.max(1, n) });
      const simulation = simulate(p, l);
      const value =
        objective === "energy"
          ? simulation.annual
          : electrical(p, l).status === "FAIL"
            ? -Infinity
            : -(finance(p, l, simulation).payback ?? Infinity);
      if (!best || value > score) {
        score = value;
        best = l;
      }
    }
  }
  best ??= layout({ ...design, target: 0 });
  if (!Number.isFinite(score))
    best.issues.push("No viable payback found. Showing a capacity candidate.");
  best.elapsed = performance.now() - start;
  return best;
}
self.onmessage = async ({ data: job }: { data: Job }) => {
  if (job.v !== 1) return;
  const { id, project } = job;
  try {
    if (!job.cached) await initialize();
    const l = job.cached ?? solve(project);
    self.postMessage({
      v: 1,
      id,
      layout: l,
      sim: simulate(project, l),
    } satisfies Result);
  } catch (e) {
    self.postMessage({
      v: 1,
      id,
      error: e instanceof Error ? e.message : "Calculation unavailable",
    } satisfies Result);
  }
};
