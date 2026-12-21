import { useMemo, useEffect, useRef, useState } from "react";
import type { Layout, Project } from "./model";
import type { Simulation } from "./sim/core";
export type Job = { v: 1; id: number; project: Project; cached?: Layout };
export type Result =
  | { v: 1; id: number; layout: Layout; sim: Simulation; error?: never }
  | { v: 1; id: number; error: string };
export function keys(p: Project) {
  const { objective, budget, equipment, settings, site, design } = p;
  const {
    module: activeModule,
    inverter: activeInverter,
    modules: catalogueModules,
    inverters: catalogueInverters,
    supplierOnly,
    ...conditions
  } = equipment;
  const { price: mp, references: mr, ...module } = activeModule;
  const { price: ip, references: ir, ...inverter } = activeInverter;
  const prices = [
    mp,
    ip,
    equipment.count,
    inverter.batteries,
    inverter.hybrid,
    settings.cash,
    settings.battery,
  ];
  const weather = [
    settings.yield,
    conditions,
    module,
    inverter,
    site.lat,
    site.lon,
  ];
  const layout = JSON.stringify([
    design,
    objective,
    objective === "budget"
      ? [budget, prices]
      : objective === "energy"
        ? weather
        : objective === "payback"
          ? [settings, weather, prices]
          : null,
  ]);
  return { layout, sim: JSON.stringify([layout, weather]) };
}
export const fresh = (id: number, r: Result) => r.v === 1 && r.id === id;
export function calculate(job: Job, done: (r: Result) => void) {
  const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), {
    type: "module",
  });
  const cancel = () => worker.terminate();
  const fail = () => {
    cancel();
    done({
      v: 1,
      id: job.id,
      error: "Engine stopped. Check geometry and local assets.",
    });
  };
  const timeout = setTimeout(fail, 60000);
  worker.onerror = () => {
    clearTimeout(timeout);
    fail();
  };
  worker.onmessage = ({ data: r }: { data: Result }) => {
    if (fresh(job.id, r)) {
      clearTimeout(timeout);
      cancel();
      done(r);
    }
  };
  const { project: p } = job;
  worker.postMessage({
    ...job,
    project: { ...p, site: { ...p.site, plan: undefined } },
  });
  return () => {
    cancel();
    clearTimeout(timeout);
  };
}
export function useEngine(project: Project) {
  const [latest, set] = useState<{
    key: ReturnType<typeof keys>;
    result: Result;
  }>();
  const seq = useRef(0);
  const key = useMemo(() => keys(project), [project]);
  const same = latest?.key.layout === key.layout;
  const current = latest?.key.sim === key.sim;
  const cached =
    same && latest && "layout" in latest.result
      ? latest.result.layout
      : undefined;
  useEffect(() => {
    if (current) return;
    const id = ++seq.current;
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => {
      cancel = calculate({ v: 1, id, project, cached }, (result) => {
        if (fresh(seq.current, result)) set({ key, result });
      });
    }, 60);
    return () => {
      clearTimeout(timer);
      cancel?.();
    };
  }, [key.sim, current]);
  return {
    retry: () => set(undefined),
    layout: cached,
    sim:
      current && latest && "sim" in latest.result
        ? latest.result.sim
        : undefined,
    error: current ? latest?.result.error : null,
  };
}
