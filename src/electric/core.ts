import type { Layout, Project } from "../model";
import { matchesBattery, type Equipment, type Inverter } from "./catalogue";
export * from "./catalogue";

type Status = "PASS" | "WARNING" | "FAIL" | "UNVERIFIED";
export type ValidationResult = {
  name: string;
  status: Status;
  detail: string;
  source: string;
  action: string;
};
export type MPPT = {
  unit: number;
  tracker: number;
  faceId: string;
  series: number;
  parallel: number;
  panels: number[];
};
export type Cable = {
  amps: number | null;
  drop: number | null;
  loss: number | null;
  pct: number | null;
  resistance: number | null;
};
export type Electrical = {
  allocation: MPPT[];
  ratio: number;
  checks: ValidationResult[];
  strings: string[];
  dc: number;
  ac: number;
  peakVoc: number | null;
  dcWire: Cable;
  acWire: Cable;
  status: Status;
  yieldIndex: number | null;
  clipping: number | null;
};
type Proposal = { allocation: MPPT[]; unassigned: number; units: number[] };
type Num = number | null;
const f = (n: Num) => (n == null ? "?" : String(Number(n.toFixed(4))));
const mul = (...args: Num[]): Num =>
  args.every((x) => x != null)
    ? (args as number[]).reduce((a, b) => a * b, 1)
    : null;
export function adjusted(stc: Num, beta: Num, t: Num, absolute = false): Num {
  if (stc == null || beta == null || t == null) return null;
  const v = stc + (t - 25) * beta * (absolute ? 1 : stc);
  return v > 0 ? v : null;
}
function grouped(layout: Layout) {
  const result = new Map<string, number[]>();
  layout.panels.forEach((p, index) => {
    if (!result.has(p.faceId)) result.set(p.faceId, []);
    result.get(p.faceId)!.push(index);
  });
  return result;
}
// Balanced integer partitions per face. Never join differently exposed roof faces.
// One input per string, identical string lengths on a shared tracker.
function allocate(
  groups: Map<string, number[]>,
  e: Equipment,
  series: number,
  parallel: number,
): Proposal {
  const units = Array<number>(e.count).fill(0),
    used = units.slice(),
    allocation: MPPT[] = [];
  const trackers = e.inverter.trackers ?? 1,
    inputs = Math.min(parallel, e.inverter.inputs ?? 1);
  let unassigned = 0;
  const jobs: Omit<MPPT, "unit" | "tracker">[] = [];
  for (const [faceId, panels] of groups) {
    const count = Math.ceil(panels.length / series);
    const shorter = Math.floor(panels.length / count),
      extra = panels.length % count;
    let offset = 0;
    for (const [length, n] of [
      [shorter + 1, extra],
      [shorter, count - extra],
    ]) {
      for (let left = n; left > 0; left -= inputs) {
        const parallel = Math.min(inputs, left),
          end = offset + length * parallel;
        jobs.push({
          faceId,
          series: length,
          parallel,
          panels: panels.slice(offset, end),
        });
        offset = end;
      }
    }
  }
  jobs.sort((a, b) => b.panels.length - a.panels.length);
  for (const job of jobs) {
    if (allocation.length >= trackers * e.count) {
      unassigned += job.panels.length;
      continue;
    }
    let u = -1;
    for (let i = 0; i < e.count; i++) {
      if (used[i] < trackers && (u < 0 || units[i] < units[u])) u = i;
    }
    units[u] += job.panels.length;
    allocation.push({ ...job, unit: u + 1, tracker: ++used[u] });
  }
  allocation.sort((a, b) => a.unit - b.unit || a.tracker - b.tracker);
  return { allocation, unassigned, units };
}
function cable(e: Equipment, amps: Num, dc: boolean, volts: Num): Cable {
  const phases = dc ? 1 : e.inverter.phase;
  const resistance =
    e.wireTemp == null
      ? null
      : 0.01724 *
        (1 + 0.00393 * (e.wireTemp - 20)) *
        (dc ? e.dcLength / e.dcSize : e.acLength / e.acSize);
  const drop = mul(
    amps,
    resistance,
    phases === 1 ? 2 : phases === 3 ? Math.sqrt(3) : null,
  );
  const loss = mul(amps, amps, resistance, phases === 1 ? 2 : phases);
  return {
    amps,
    loss,
    drop,
    pct: drop == null || !volts ? null : (100 * drop) / volts,
    resistance,
  };
}
function evaluate(e: Equipment, proposal: Proposal, bm: boolean): Electrical {
  const { module: m, inverter: i } = e;
  const t = (en: string, my: string) => (bm ? my : en);
  const { units, allocation, unassigned } = proposal;
  const count = units.reduce((a, b) => a + b, unassigned);
  const dc = (count * m.wp) / 1000,
    ac = e.count * i.kw;
  const checks: ValidationResult[] = [];
  const src =
    m.source +
    " · " +
    m.revision +
    " / " +
    i.source +
    " · " +
    i.revision +
    " / " +
    e.designSource;
  const add = (
    name: string,
    status: Status,
    detail: string,
    action: string,
    source = src,
  ) => checks.push({ name, status, detail, source, action });
  const verify = t(
    "Confirm the missing values against the exact model and installation.",
    "Sahkan nilai yang tiada mengikut model dan pemasangan.",
  );
  const shorter = t(
    "Use shorter strings or a higher voltage rating.",
    "Pendekkan rentetan atau gunakan kadaran voltan lebih tinggi.",
  );
  const longer = t(
    "Lengthen strings or use a lower voltage window.",
    "Panjangkan rentetan atau gunakan julat voltan lebih rendah.",
  );
  const current = t(
    "Reduce parallel strings or choose higher current limits.",
    "Kurangkan rentetan selari atau pilih had arus lebih tinggi.",
  );
  const limit = (
    label: string,
    formula: string,
    n: Num,
    bound: Num,
    unit: string,
    action: string,
    min = false,
    warn = false,
  ) => {
    const status =
      n == null || bound == null
        ? "UNVERIFIED"
        : (min ? n < bound : n > bound)
          ? warn
            ? "WARNING"
            : "FAIL"
          : "PASS";
    add(
      label,
      status,
      formula +
        " = " +
        f(n) +
        " " +
        unit +
        " " +
        (status === "FAIL" || status === "WARNING"
          ? min
            ? "<"
            : ">"
          : min
            ? "≥"
            : "≤") +
        " " +
        f(bound) +
        " " +
        unit,
      status === "UNVERIFIED" ? verify : action,
    );
  };
  if (!count)
    add(
      t("No array", "Tiada tatasusunan"),
      "UNVERIFIED",
      "0 × " + m.wp + " Wp",
      t("Place modules on the roof.", "Letakkan modul di bumbung."),
    );
  const used = units.filter((x) => x > 0).length;
  const topology = i.trackers != null && i.inputs != null;
  const unused = used < e.count;
  add(
    t("String allocation", "Agihan rentetan"),
    !count || !topology ? "UNVERIFIED" : unassigned || unused ? "FAIL" : "PASS",
    count -
      unassigned +
      " / " +
      count +
      " PV · " +
      used +
      " / " +
      e.count +
      " INV · " +
      f(i.trackers) +
      " MPPT × " +
      f(i.inputs) +
      " " +
      t("inputs", "input"),
    !topology
      ? verify
      : t(
          "Adjust inverter count, string length or tracker count.",
          "Laraskan bilangan penyongsang, panjang rentetan atau bilangan MPPT.",
        ),
  );
  if (
    m.demo ||
    i.demo ||
    !m.verified ||
    !i.verified ||
    !m.guidance ||
    !i.guidance
  )
    add(
      t("Model evidence", "Bukti model"),
      "UNVERIFIED",
      m.name +
        " · " +
        i.name +
        " · " +
        (m.demo || i.demo
          ? t("Fictional equipment", "Peralatan rekaan")
          : t("Review pending", "Semakan belum selesai")),
      verify,
    );
  const missing = [
    m.gamma == null ? "γ Pmax" : null,
    m.noct == null ? "NOCT" : null,
    m.weight == null ? t("mass", "jisim") : null,
    i.efficiency == null && !i.curve.length ? "η" : null,
  ].filter(Boolean);
  if (missing.length)
    add(
      t("Model inputs", "Input model"),
      "UNVERIFIED",
      missing.join(" · "),
      verify,
    );
  if (!m.demo && !i.demo && e.designSource === "Illustration · HELIOS")
    add(
      t("Design assumptions", "Andaian reka bentuk"),
      "UNVERIFIED",
      e.designSource,
      verify,
    );
  const lengths = allocation.map((a) => a.series);
  const a: Num = lengths.length ? Math.min(...lengths) : null,
    b: Num = lengths.length ? Math.max(...lengths) : null;
  const maxP = allocation.length
    ? Math.max(...allocation.map((x) => x.parallel))
    : null;
  const voc0 = adjusted(m.voc, m.betaVoc, e.cold, m.vocUnit === "V/C"),
    voc1 = adjusted(m.voc, m.betaVoc, e.hot, m.vocUnit === "V/C");
  const tolerance = e.tolerance == null ? null : 1 + e.tolerance;
  const peakVoc = mul(
    b,
    voc0 && voc1 ? Math.max(voc0, voc1) : null,
    tolerance,
    e.voltageFactor,
  );
  const vocLabel =
    f(b) +
    " × max(" +
    f(voc0) +
    ", " +
    f(voc1) +
    ") × " +
    f(tolerance) +
    " × " +
    f(e.voltageFactor);
  limit(
    t("Inverter · maximum Voc", "Penyongsang · Voc maksimum"),
    vocLabel,
    peakVoc,
    i.dcLimit,
    "V",
    shorter,
  );
  limit(
    t("Module · system Voc", "Modul · Voc sistem"),
    vocLabel,
    peakVoc,
    m.systemV,
    "V",
    shorter,
  );
  const lowest = voc0 && voc1 ? Math.min(voc0, voc1) : null,
    lowerTol = e.tolerance == null ? null : 1 - e.tolerance;
  limit(
    t("Startup · Voc", "Permulaan · Voc"),
    f(a) + " × " + f(lowest) + " × " + f(lowerTol),
    mul(a, lowest, lowerTol),
    i.start,
    "V",
    longer,
    true,
  );
  const cold = adjusted(m.vmp, m.betaVmp, e.cold),
    hot = adjusted(m.vmp, m.betaVmp, e.hot);
  // A corrected operating point at or above open circuit is inconsistent
  // even when both voltages separately satisfy inverter limits.
  if (
    (cold !== null && voc0 !== null && cold >= voc0) ||
    (hot !== null && voc1 !== null && hot >= voc1)
  )
    add(
      t("Temperature model", "Model suhu"),
      "FAIL",
      "Vmp < Voc · " +
        f(cold) +
        " / " +
        f(voc0) +
        " V · " +
        f(hot) +
        " / " +
        f(voc1) +
        " V",
      t(
        "Check both coefficients, units and cell temperatures.",
        "Semak kedua-dua pekali, unit dan suhu sel.",
      ),
    );
  const uplift =
    m.bifaciality === 0
      ? 1
      : m.bifaciality === null || e.rear === null
        ? null
        : 1 + m.bifaciality * e.rear;
  const light = mul(e.irradiance, 0.001, uplift);
  const imp = mul(m.imp, light);
  const dcWire = cable(e, imp, true, mul(a, hot));
  for (const [temp, v] of [
    [t("Hot", "Panas"), hot],
    [t("Cold", "Sejuk"), cold],
  ] as const) {
    const min = mul(a, v),
      max = mul(b, v),
      net = min == null || dcWire.drop == null ? null : min - dcWire.drop;
    limit(
      temp + " Vmp · MPPT min",
      f(a) + " × " + f(v) + " − " + f(dcWire.drop),
      net,
      i.minV,
      "V",
      longer,
      true,
    );
    limit(
      temp + " Vmp · MPPT max",
      f(b) + " × " + f(v),
      max,
      i.maxV,
      "V",
      shorter,
    );
    limit(
      temp + " Vmp · " + t("full power", "kuasa penuh") + " min",
      f(a) + " × " + f(v) + " − " + f(dcWire.drop),
      net,
      i.fullMin,
      "V",
      longer,
      true,
      true,
    );
    limit(
      temp + " Vmp · " + t("full power", "kuasa penuh") + " max",
      f(b) + " × " + f(v),
      max,
      i.fullMax,
      "V",
      shorter,
      false,
      true,
    );
  }
  const isc0 = adjusted(m.isc, m.alphaIsc, e.cold),
    isc1 = adjusted(m.isc, m.alphaIsc, e.hot);
  const worst = isc0 && isc1 ? Math.max(isc0, isc1) : null;
  const isc = mul(worst, light, e.currentFactor);
  const opFormula = f(m.imp) + " × " + f(light),
    scFormula = f(worst) + " × " + f(light) + " × " + f(e.currentFactor);
  limit(
    "Imp · " + t("input", "input"),
    opFormula,
    imp,
    i.inputImp,
    "A",
    current,
    false,
    true,
  );
  limit(
    "Imp · MPPT",
    f(maxP) + " × " + opFormula,
    mul(imp, maxP),
    i.mpptImp,
    "A",
    current,
    false,
    true,
  );
  limit(
    "Isc · " + t("input", "input"),
    scFormula,
    isc,
    i.inputIsc,
    "A",
    current,
  );
  limit(
    "Isc · MPPT",
    f(maxP) + " × " + scFormula,
    mul(isc, maxP),
    i.mpptIsc,
    "A",
    current,
  );
  const maxUnit = Math.max(...units);
  limit(
    t("Largest DC block", "Blok DC terbesar"),
    maxUnit + " × " + m.wp + " ÷ 1000",
    (maxUnit * m.wp) / 1000,
    i.maxKw,
    "kWp",
    t(
      "Add inverters or reduce the DC load.",
      "Tambah penyongsang atau kurangkan beban DC.",
    ),
  );
  const acWire = cable(
    e,
    i.phase && e.gridV
      ? (i.kw * 1000) / (e.gridV * (i.phase === 3 ? Math.sqrt(3) : 1))
      : null,
    false,
    e.gridV,
  );
  for (const [label, input, rating] of [
    ["DC", isc, e.dcAmpacity],
    ["AC", acWire.amps, e.acAmpacity],
  ] as const) {
    const capacity = mul(rating, e.grouping, e.thermal);
    limit(
      label + " · " + t("derated ampacity", "keupayaan arus terlaras"),
      f(rating) + " × " + f(e.grouping) + " × " + f(e.thermal),
      capacity,
      input,
      "A",
      t(
        "Check installation method, grouping and conductor area.",
        "Semak kaedah pemasangan, kumpulan dan luas konduktor.",
      ),
      true,
    );
  }
  limit(
    t("String fuse ceiling", "Had fius rentetan"),
    "In",
    e.fuse,
    m.maxFuse,
    "A",
    t(
      "Review reverse current and fuse coordination.",
      "Semak arus songsang dan koordinasi fius.",
    ),
  );
  if (e.fuse !== null) {
    limit(
      t("String fuse load", "Beban fius rentetan"),
      "Isc × K",
      isc,
      e.fuse,
      "A",
      t(
        "Review design current and fuse rating.",
        "Semak arus reka bentuk dan kadaran fius.",
      ),
    );
    limit(
      t("DC conductor protection", "Perlindungan konduktor DC"),
      "In",
      e.fuse,
      mul(e.dcAmpacity, e.grouping, e.thermal),
      "A",
      t("Check fuse and cable rating.", "Semak kadaran fius dan kabel."),
    );
  }
  if (!e.method)
    add(
      t("Cable installation", "Pemasangan kabel"),
      "UNVERIFIED",
      t("Method missing", "Kaedah tiada"),
      verify,
    );
  const strings: string[] = [];
  const status: Status = checks.some((c) => c.status === "FAIL")
    ? "FAIL"
    : checks.some((c) => c.status === "UNVERIFIED")
      ? "UNVERIFIED"
      : checks.some((c) => c.status === "WARNING")
        ? "WARNING"
        : "PASS";
  let yieldIndex: Num = null,
    clipping: Num = null;
  if (!unassigned && count && i.efficiency != null) {
    const ideal = dc * i.efficiency * 3;
    yieldIndex = units.reduce(
      (total, n) =>
        total +
        [0.2, 0.4, 0.6, 0.8, 1].reduce(
          (v, g) => v + Math.min((g * n * m.wp * i.efficiency!) / 1000, i.kw),
          0,
        ),
      0,
    );
    clipping = Math.max(0, ideal - yieldIndex);
  }
  return {
    dc,
    ac,
    ratio: dc / ac,
    peakVoc,
    allocation,
    checks,
    strings,
    status,
    dcWire,
    acWire,
    yieldIndex,
    clipping,
  };
}
function score(e: Electrical) {
  const count = (s: Status) => e.checks.filter((c) => c.status === s).length;
  const coverage = e.allocation.reduce((n, r) => n + r.panels.length, 0);
  const used = new Set(e.allocation.map((a) => a.unit)).size;
  return [
    -coverage,
    -used,
    count("FAIL"),
    count("UNVERIFIED"),
    count("WARNING"),
    e.clipping ?? 0,
    e.allocation.reduce((sum, x) => sum + x.parallel, 0),
    e.allocation.length,
  ];
}
function compare(a: number[], b: number[]) {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}
function search(
  groups: Map<string, number[]>,
  e: Equipment,
  bm: boolean,
  battery?: Project["settings"]["battery"],
) {
  const seen = new Set<string>();
  let best: Electrical | undefined;
  const i = e.inverter,
    inputs = Math.min(i.inputs ?? 1, e.parallel ?? 32);
  const max = Math.min(
    100,
    Math.max(1, ...Array.from(groups.values(), (a) => a.length)),
  );
  // User-entered maxima are upper bounds. Keep trying shorter strings
  // and fewer parallel inputs before declaring a configuration infeasible.
  const parallels = [
    ...new Set([1, Math.min(2, inputs), Math.min(3, inputs), inputs]),
  ];
  for (let n = Math.min(e.series ?? max, max); n >= 1; n--) {
    let required = 0;
    const key = Array.from(groups.values(), (a) => {
      const k = Math.ceil(a.length / n);
      required += k;
      return k;
    }).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    if (best && required > e.count * (i.trackers ?? 1) * inputs) break;
    for (const p of parallels) {
      const proposal = allocate(groups, e, n, p);
      const r = evaluate(e, proposal, bm);
      if (!best || compare(score(r), score(best)) < 0) best = r;
    }
  }
  const result = best!;
  result.strings = result.allocation.flatMap((r) =>
    Array.from({ length: r.parallel }, (_, p) => {
      const panelIDs = r.panels.slice(r.series * p, r.series * (p + 1));
      return (
        "INV " +
        r.unit +
        " / MPPT " +
        r.tracker +
        " / IN " +
        (p + 1) +
        " · " +
        r.series +
        "S · " +
        panelIDs.map((id) => "P" + (id + 1)).join(" ")
      );
    }),
  );
  if (battery?.enabled) {
    const ok = matchesBattery(i, battery.model);
    const status = ok ? "PASS" : i.hybrid === false ? "FAIL" : "UNVERIFIED";
    result.checks.push({
      name: bm ? "Keserasian bateri" : "Battery compatibility",
      status,
      detail: i.name + " · " + battery.model,
      source: i.source + " · " + i.revision,
      action: bm
        ? "Sahkan model bateri yang disokong oleh penyongsang hibrid."
        : "Confirm a supported battery model for this hybrid inverter.",
    });
    if (status !== "PASS" && result.status !== "FAIL") result.status = status;
  }
  return result;
}
export function electrical(
  project: Project,
  layout: Layout,
  bm = false,
): Electrical {
  return search(
    grouped(layout),
    project.equipment,
    bm,
    project.settings?.battery,
  );
}
export type Candidate = {
  inverter: Inverter;
  count: number;
  result: Electrical;
  cost: Num;
};
export function candidates(project: Project, layout: Layout, bm = false) {
  const e = project.equipment,
    groups = grouped(layout),
    list: Candidate[] = [];
  if (!layout.panels.length) return list;
  const dc = (layout.panels.length * e.module.wp) / 1000;
  for (const inverter of [e.inverter, ...e.inverters]) {
    if (e.supplierOnly && inverter.supplier !== e.supplierOnly) continue;
    const first = Math.ceil(dc / (inverter.maxKw ?? inverter.kw)),
      near = Math.ceil(dc / inverter.kw);
    // A large kW rating can still leave too few independent trackers
    // for dissimilar exposures. Include that topology-driven lower bound.
    const m = e.module;
    const cold = adjusted(m.voc, m.betaVoc, e.cold, m.vocUnit === "V/C");
    const hot = adjusted(m.voc, m.betaVoc, e.hot, m.vocUnit === "V/C");
    const peak = mul(
      cold && hot ? Math.max(cold, hot) : null,
      e.tolerance == null ? null : 1 + e.tolerance,
      e.voltageFactor,
    );
    const voltageLimit = Math.min(
      inverter.dcLimit ?? Infinity,
      m.systemV ?? Infinity,
    );
    const maxSeries = Math.max(
      1,
      Math.min(e.series ?? 100, peak ? Math.floor(voltageLimit / peak) : 100),
    );
    const maxParallel = Math.min(e.parallel ?? 32, inverter.inputs ?? 1);
    let needed = 0;
    for (const group of groups.values())
      needed += Math.ceil(group.length / (maxSeries * maxParallel));
    const byTopology = Math.ceil(needed / (inverter.trackers ?? 1));
    const counts = new Set([
      1,
      e.count,
      first,
      first + 1,
      near,
      near + 1,
      byTopology,
      byTopology + 1,
    ]);
    for (const count of counts) {
      if (count > 500 || count > layout.panels.length) continue;
      const result = search(
        groups,
        { ...e, count, inverter },
        bm,
        project.settings?.battery,
      );
      list.push({ count, inverter, result, cost: mul(inverter.price, count) });
    }
  }
  const key = (r: Candidate) => {
    const { result } = r;
    return [
      result.status === "FAIL" ? 1 : 0,
      result.status === "UNVERIFIED" ? 1 : 0,
      result.checks.filter((c) => c.status === "WARNING").length,
      r.cost ?? Number.MAX_VALUE,
      -(result.yieldIndex ?? -1),
      result.clipping ?? Number.MAX_VALUE,
    ];
  };
  return list.sort((a, b) => compare(key(a), key(b)));
}
