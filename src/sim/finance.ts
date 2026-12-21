import { matchesBattery } from "../electric/catalogue";
import type { Layout, Project } from "../model";
import type { Simulation } from "./core";
import type { Battery, Settings, Tariff } from "./inputs";
const { min, max } = Math;

export function compatible(project: Project) {
  return matchesBattery(
    project.equipment.inverter,
    project.settings.battery.model,
  );
}
export function usableBattery(project: Project) {
  const b = project.settings.battery;
  return (
    compatible(project) &&
    b.capacity > 0 &&
    b.reserve < 1 &&
    b.charge > 0 &&
    b.discharge > 0
  );
}
export function quote(project: Project, panelCount: number) {
  const { module, inverter, count } = project.equipment;
  const { battery, cash } = project.settings;
  const equipment =
    (module.price ?? 0) * panelCount + (inverter.price ?? 0) * count;
  const cost =
    equipment +
    panelCount * cash.mounting +
    cash.wiring +
    cash.labour +
    cash.logistics +
    cash.overhead +
    (battery.enabled ? battery.cost : 0);
  const price = cost * (1 + cash.markup) * (1 - cash.discount);
  const complete =
    panelCount > 0 &&
    module.price !== null &&
    inverter.price !== null &&
    (!battery.enabled || usableBattery(project));
  return {
    price,
    cost,
    margin: price ? (price - cost) / price : null,
    complete,
  };
}

// AC-coupled dispatch. Inputs and flows are interval kWh. Stored energy includes reserve.
export function dispatch(
  pv: number,
  demand: number,
  dt: number,
  energy: number,
  b: Battery,
  exportKw: number,
) {
  const surplus = max(0, pv - demand),
    deficit = max(0, demand - pv);
  const charge = b.enabled
    ? min(surplus, b.charge * dt, max(0, b.capacity - energy) / b.chargeEff)
    : 0;
  const discharge = b.enabled
    ? min(
        deficit,
        b.discharge * dt,
        max(0, energy - b.reserve * b.capacity) * b.dischargeEff,
      )
    : 0;
  const soc = energy + charge * b.chargeEff - discharge / b.dischargeEff;
  const sent = min(exportKw * dt, surplus - charge);
  const loss =
    charge * (1 - b.chargeEff) + discharge * (1 / b.dischargeEff - 1);
  return {
    charge,
    discharge,
    soc,
    sent,
    loss,
    grid: deficit - discharge,
    curtailed: surplus - charge - sent,
  };
}

function profiles(sim: Simulation, load: Settings["load"], daytime: number) {
  const valid =
    load.series?.year === sim.year &&
    load.series.dt === sim.dt &&
    load.series.rows.length === sim.ac.length;
  const n = sim.ac.length,
    dt = sim.dt;
  const kw = new Float64Array(n),
    rateHour = new Float64Array(n),
    months = new Uint8Array(n);
  let i = 0;
  for (let month = 0; month < 12; month++) {
    const days = new Date(Date.UTC(sim.year, month + 1, 0)).getUTCDate();
    const kWh = load.bills[month % load.months] / days;
    for (let j = 0; j < (days * 24) / dt; j++, i++) {
      const h = (i * dt) % 24;
      months[i] = month;
      rateHour[i] = h;
      kw[i] =
        valid && load.series
          ? load.series.rows[i]
          : kWh * (h >= 8 && h < 18 ? daytime / 10 : (1 - daytime) / 14);
    }
  }
  return { valid, kw, rateHour, months };
}

function bills(
  sim: Simulation,
  p: ReturnType<typeof profiles>,
  b: Battery,
  t: Tariff,
  scale: number,
) {
  const limit = t.exportRule === "none" ? 0 : t.exportCap;
  const dt = sim.dt;
  let charge = 0,
    discharge = 0,
    loss = 0,
    bought = 0,
    exported = 0,
    curtailed = 0,
    demand = 0;
  const opening = b.enabled ? b.capacity * b.reserve : 0;
  let soc = opening;
  const monthly = Array.from({ length: 12 }, () => ({
    base: 0,
    net: 0,
    peak: 0,
    peakGrid: 0,
    credit: 0,
  }));
  for (let i = 0; i < sim.ac.length; i++) {
    const usage = p.kw[i] * dt;
    const flow = dispatch(sim.ac[i] * scale * dt, usage, dt, soc, b, limit);
    soc = flow.soc;
    charge += flow.charge;
    discharge += flow.discharge;
    loss += flow.loss;
    bought += flow.grid;
    exported += flow.sent;
    curtailed += flow.curtailed;
    demand += usage;
    const m = monthly[p.months[i]];
    const h = p.rateHour[i];
    const rate = h >= t.start && h < t.end ? t.peak : t.offPeak;
    m.base += usage * rate;
    m.net += flow.grid * rate;
    m.peak = max(m.peak, p.kw[i]);
    m.peakGrid = max(m.peakGrid, flow.grid / dt);
    m.credit += flow.sent * t.exportRate;
  }
  let before = 0,
    after = 0;
  const rows = monthly.map((m) => {
    const credit = t.exportRule === "monthly" ? min(m.credit, m.net) : m.credit;
    const full = (m.base + t.demand * m.peak + t.fixed) * (1 + t.tax);
    const net =
      (m.net + t.demand * m.peakGrid + t.fixed) * (1 + t.tax) - credit;
    before += full;
    after += net;
    return { before: full, after: net, credit };
  });
  return {
    before,
    after,
    rows,
    charge,
    discharge,
    loss,
    bought,
    exported,
    curtailed,
    demand,
    stored: soc - opening,
  };
}

export const npv = (cashflows: number[], rate: number) =>
  cashflows.reduce((n, c, i) => n + c / (1 + rate) ** i, 0);
// Evaluate NPV as a polynomial in x = 1/(1+r). Roots of the derivative split
// the supported rate range into monotone intervals. Check the extrema too,
// so a double root does not disappear in an ordinary sign-change scan.
function roots(coeff: number[]): number[] {
  const signs = coeff.filter(Boolean).map(Math.sign);
  const variations = signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length;
  if (!variations) return [];
  const minimum = 1 / 1000001,
    maximum = 1000;
  const extrema =
    variations === 1 ? [] : roots(coeff.slice(1).map((v, i) => v * (i + 1)));
  const limits = [minimum, ...extrema, maximum];
  const evaluate = (x: number) => {
    let v = 0,
      norm = 0;
    for (let i = coeff.length - 1; i >= 0; i--) {
      v = v * x + coeff[i];
      norm = norm * x + Math.abs(coeff[i]);
    }
    return Math.abs(v) <= 1e-13 * norm ? 0 : Math.sign(v);
  };
  const results: number[] = [];
  for (let i = 0; i < limits.length; i++) {
    let lo = limits[i],
      hi = limits[i + 1];
    const sign = evaluate(lo);
    if (!sign) results.push(lo);
    if (!hi || !sign || sign * evaluate(hi) >= 0) continue;
    for (let j = 0; j < 80; j++) {
      const mid = (lo + hi) / 2;
      const next = evaluate(mid);
      if (next === 0) {
        lo = mid;
        hi = mid;
        break;
      }
      if (sign === next) lo = mid;
      else hi = mid;
    }
    results.push((lo + hi) / 2);
  }
  return results;
}
export function irr(cashflows: number[]) {
  if (cashflows[0] >= 0) return null;
  const values = roots(cashflows);
  return values.length === 1 ? 1 / values[0] - 1 : null;
}
export function finance(project: Project, layout: Layout, sim: Simulation) {
  const { cash, load, battery, tariff } = project.settings;
  const q = quote(project, layout.panels.length);
  const b = { ...battery, enabled: battery.enabled && usableBattery(project) };
  const p = profiles(sim, load, load.daytime);
  const yearOne = bills(sim, p, b, tariff, 1);
  const cashflows = [-q.price];
  for (let y = 1; y <= cash.years; y++) {
    const bill =
      y === 1 || cash.degradation === 0
        ? yearOne
        : bills(sim, p, b, tariff, (1 - cash.degradation) ** (y - 1));
    cashflows.push(
      bill.before -
        bill.after -
        cash.maintenance -
        (y === cash.replaceYear ? cash.replacement : 0),
    );
  }
  const savings = cashflows[1];
  const sensitivity = (scale: number, fraction: number) => {
    const bill = bills(
      sim,
      fraction === load.daytime ? p : profiles(sim, load, fraction),
      b,
      tariff,
      scale,
    );
    return (
      bill.before -
      bill.after -
      cash.maintenance -
      (cash.replaceYear === 1 ? cash.replacement : 0)
    );
  };
  const overlap = p.valid ? [] : [0.25, 0.7].map((f) => sensitivity(1, f));
  return {
    ...yearOne,
    ...q,
    savings,
    payback: savings > 0 && q.complete ? q.price / savings : null,
    irr: q.complete ? irr(cashflows) : null,
    npv: npv(cashflows, cash.interest),
    cashflows,
    overlap,
    range: [sensitivity(0.9, load.daytime), sensitivity(1.1, load.daytime)],
    interval: p.valid,
  };
}
export type Finance = ReturnType<typeof finance>;
