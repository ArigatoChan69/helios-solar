import { expect, it } from "vitest";
import { defaultEquipment } from "../electric/catalogue";
import type { Project, Layout } from "../model";
import { days, parseCSV, headers } from "./inputs";
import {
  sun,
  integrate,
  simulate,
  settingsSchema,
  finance,
  quote,
} from "./core";
import { poa, pvwatts, shading } from "./solar";
import { dispatch, irr, npv } from "./finance";
import pvlib from "../../validation/pvlib.json";

const site = { lat: 6.1254, lon: 102.2381 };
const rect = (x: number, y: number, w = 1, h = 2) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const face = {
  id: "a",
  name: "A",
  tilt: 0,
  azimuth: 180,
  plane: false,
  setback: 0.1,
  points: rect(0, 0, 10, 10),
};
const project = () =>
  ({
    equipment: structuredClone(defaultEquipment),
    site,
    settings: settingsSchema.parse({}),
    design: { faces: [face], rackTilt: 0, obstacles: [] },
  }) as unknown as Project;
const layout = {
  panels: Array.from({ length: 8 }, (_, i) => ({
    points: rect(1 + i, 1),
    faceId: "a",
    locked: false,
  })),
} as Layout;
it("compares each solar stage against pvlib 0.16.2", () => {
  const errors = pvlib.map((c) => {
    const s = sun(site.lat, site.lon, c.day, c.hour, days(c.year));
    const matched = poa(
      { altitude: c.altitude, azimuth: c.solarAz },
      c,
      c.tilt,
      c.azimuth,
      0.2,
    ).total;
    const test = poa(s, c, c.tilt, c.azimuth, 0.2).total;
    const dc = (g: number) =>
      pvwatts(g, c.temp + (25 * g) / 800, 4.96, -0.0034);
    return [
      s.altitude - c.altitude,
      s.azimuth - c.solarAz,
      matched - c.poa,
      dc(matched) - c.dc,
      test - c.poa,
      dc(test) - c.dc,
    ];
  });
  const maxima = errors[0].map((_, i) =>
    Math.max(...errors.map((e) => Math.abs(e[i]))),
  );
  console.info(
    "pvlib max abs ∆ [alt°, az°, matched POA, matched DC, joint POA, joint DC]",
    maxima,
  );
  [1, 10, 1e-9, 1e-9, 15, 0.1].forEach((bound, i) =>
    expect(maxima[i]).toBeLessThan(bound),
  );
});
it("integrates AC over intervals, gives zero at night and closes the loss ledger", () => {
  expect(integrate([2], 1)).toBe(2);
  expect(integrate([2, 2, 2, 2], 0.25)).toBe(2);
  expect(
    poa(
      { altitude: -2, azimuth: 185 },
      { ghi: 25, dhi: 20, dni: 30, temp: 23 },
      1,
      180,
      0.1,
    ).total,
  ).toBe(0);
  const p = project(),
    s = simulate(p, layout);
  expect(s.annual).toBeGreaterThan(3000);
  expect(s.ac[0]).toBe(0);
  expect(s.stc).toBeCloseTo(4.96);
  expect(s.annual).toBeCloseTo(integrate(s.ac, s.dt), 8);
  expect(s.annual).toBeCloseTo(integrate(s.monthly, 1), 8);
  expect(s.pr).toBeCloseTo(s.annual / 4.96 / s.poa, 10);
  expect(simulate(p, { ...layout, panels: [] }).pr).toBeNull();
  p.settings.yield.mode = "quick";
  p.settings.yield.year = 2024;
  const quick = simulate(p, layout);
  expect(quick.ac).toHaveLength(8784);
  expect(integrate(quick.ac, 1)).toBeCloseTo(quick.annual, 8);
});
it("separates clipping, tracker limits, mismatch and direct beam shadows", () => {
  const p = project();
  p.equipment.inverter.kw = 1;
  p.equipment.inverter.mpptImp = 7;
  const s = simulate(p, layout);
  expect(s.clipping).toBeGreaterThan(0);
  expect(s.stages[6]).toBeLessThan(s.stages[5]);
  expect(s.stages[4]).toBeLessThan(s.stages[3]);
  const tree = {
    kind: "tree",
    id: "tree",
    name: "Tree",
    height: 10,
    buffer: 0,
    points: rect(0, 4, 10, 0.3),
  };
  const shade = shading(face, layout.panels, [tree, tree], 0);
  expect(shade({ altitude: 30, azimuth: 180 })).toBe(1);
  expect(shade({ altitude: 30, azimuth: 0 })).toBe(0);
  const cached = shading(face, layout.panels, Array(20).fill(tree), 0);
  expect(cached({ altitude: 30, azimuth: 180 })).toBe(1);
  expect(cached({ altitude: 30, azimuth: 0 })).toBe(0);
  const rows = shading(
    face,
    [layout.panels[0], { ...layout.panels[0], points: rect(1, 3.2) }],
    [],
    25,
  );
  expect(rows({ altitude: 8, azimuth: 180 })).toBeGreaterThan(0);
});
it("requires continuous, bounded CSV series and models a leap year at 15 min", () => {
  const header = headers.weather + "\n";
  const row = "2024-01-01T00:00,0,0,0,24,0\n";
  for (const text of [
    "x",
    header + row,
    header + row + row,
    header + row.replace("24,0\n", "=3,0\n"),
    header + row.replace("24,0\n", "70.5,0\n"),
  ]) {
    expect(() => parseCSV(text, "fixture", "weather")).toThrow();
  }
  const data = Array.from(
    { length: 35136 },
    (_, i) =>
      new Date(Date.UTC(2024, 0, 1, 0, i * 15)).toISOString().slice(0, 16) +
      ",600,500,120,27,1",
  ).join("\n");
  const p = project();
  p.settings.yield.weather = parseCSV(header + data, "fixture", "weather");
  p.settings.yield.mode = "import";
  const sim = simulate(p, layout);
  expect(sim.ac.length).toBe(35136);
  expect(sim.ac[0]).toBe(0);
  expect(sim.annual).toBeCloseTo(integrate(sim.ac, 0.25), 7);
});
it("closes battery, grid, exports, curtailment and consumption every interval", () => {
  const battery = { ...settingsSchema.parse({}).battery, enabled: true };
  let soc = battery.reserve * battery.capacity;
  for (let i = 0; i < 500; i++) {
    const pv = i % 8 < 5 ? 3 : 0,
      demand = 1.5;
    const r = dispatch(pv, demand, 0.25, soc, battery, 2);
    expect(r.charge * r.discharge).toBe(0);
    expect(r.soc).toBeLessThanOrEqual(battery.capacity);
    expect(r.soc).toBeGreaterThanOrEqual(
      battery.reserve * battery.capacity - 1e-12,
    );
    expect(pv + r.grid + soc).toBeCloseTo(
      demand + r.soc + r.loss + r.sent + r.curtailed,
      10,
    );
    expect(r.sent).toBeLessThanOrEqual(0.5);
    soc = r.soc;
  }
});
it("tracks battery cost and dispatch, gaps, replacement and non-positive returns", () => {
  const p = project(),
    s = simulate(p, layout),
    base = quote(p, 8);
  p.settings.battery.enabled = true;
  const f = finance(p, layout, s);
  expect(f.cost - base.cost).toBe(6500);
  expect(f.discharge).toBeGreaterThan(0);
  expect(f.bought + s.annual).toBeCloseTo(
    f.demand + f.stored + f.loss + f.exported + f.curtailed,
    7,
  );
  expect(f.cashflows[13]).toBeLessThan(f.cashflows[12] - 2000);
  p.settings.cash.maintenance = 1e8;
  expect(finance(p, layout, s).payback).toBeNull();
  expect(irr([-1, 3, -2])).toBeNull();
  expect(irr([-100, 110])).toBeCloseTo(0.1);
  expect(npv([-100, 110], 0.1)).toBeCloseTo(0);
  p.equipment.inverter.hybrid = false;
  expect(quote(p, 8).complete).toBe(false);
});
it("prices interval loads by time, handles credits, taxes and demand separately", () => {
  const p = project();
  const s = simulate(p, layout);
  const csv = Array.from(
    { length: 8760 },
    (_, i) =>
      new Date(Date.UTC(2025, 0, 1, i)).toISOString().slice(0, 16) + ",2",
  ).join("\n");
  p.settings.load.series = parseCSV(
    headers.load + "\n" + csv,
    "synthetic",
    "load",
  );
  Object.assign(p.settings.tariff, {
    peak: 1,
    offPeak: 0.5,
    tax: 0.05,
    demand: 6,
    fixed: 13,
    exportRule: "none",
  });
  const f = finance(p, layout, s);
  // Eight peak hours a day, 16 off-peak, 2 kW constant demand.
  expect(f.interval).toBe(true);
  expect(f.before).toBeCloseTo(
    (365 * (8 + 16 * 0.5) * 2 + 12 * (2 * 6 + 13)) * 1.05,
    6,
  );
  expect(f.exported).toBe(0);
  expect(f.curtailed).toBeGreaterThan(0);
  p.settings.load.series.rows.fill(0);
  Object.assign(p.settings.tariff, {
    tax: 0,
    demand: 0,
    fixed: 0,
    exportRule: "monthly",
    exportRate: 0.1,
  });
  expect(finance(p, layout, s).after).toBe(0);
  p.settings.tariff.exportRule = "sell";
  expect(finance(p, layout, s).after).toBeCloseTo(-s.annual * 0.1, 7);
  p.settings.load.series.year = 2026;
  expect(finance(p, layout, s).interval).toBe(false);
});
it("rejects invalid schemes, weather modes and unsafe metadata", () => {
  for (const invalid of [
    { yield: { mode: "import" } },
    { tariff: { start: 8, end: 7 } },
    { battery: { chargeEff: 0 } },
    { load: { bills: [-1] } },
    { tariff: { scheme: "=HYPERLINK()" } },
    { cash: { discount: 1.1 } },
  ])
    expect(settingsSchema.safeParse(invalid).success).toBe(false);
});

import { usageCandidates, imageDimensions } from "./bill";
it("proposes consumption from OCR without interpreting totals, pricing or active text", () => {
  expect(
    usageCandidates(
      "RM 120\nUsage (kWh) 1,074.25\nRM 0.38/kWh\n=1 kWh\n427 kWh\nTotal RM 214",
    ),
  ).toEqual([1074.25, 427]);
  expect(usageCandidates("RM 1,200.58")).toEqual([]);
  expect(() =>
    imageDimensions(new TextEncoder().encode("<svg>"), "image/png"),
  ).toThrow();
});
it("distinguishes a unique IRR with replacement costs from multiple internal rates", () => {
  const normal = [-1000, 600, 600, -5, 600];
  const rate = irr(normal);
  expect(rate).not.toBeNull();
  expect(npv(normal, rate!)).toBeCloseTo(0, 8);
  expect(irr([-100, 230, -132])).toBeNull();
  expect(irr([-100, 200, -100])).toBeCloseTo(0, 6);
  expect(irr([-150, 130])).toBeCloseTo(-2 / 15, 8);
});

it("prevents template data and demo tariffs from being labelled verified on project import", () => {
  const meta = {
    year: 2025,
    dt: 1,
    source: "review",
    timezone: "Asia/Kuala_Lumpur",
    importedAt: "2025-01-01T00:00:00.000Z",
    verified: true,
  };
  const weather = {
    ...meta,
    rows: Array.from({ length: 8760 }, (_, i) => [
      0,
      0,
      0,
      Number(
        (27 + 4 * Math.cos((((i % 24) + 0.5 - 15) * Math.PI) / 12)).toFixed(3),
      ),
      1,
    ]),
  };
  const series = {
    ...meta,
    rows: Array.from({ length: 8760 }, (_, i): number =>
      i % 24 >= 8 && i % 24 < 18 ? 1.2 : 0.8,
    ),
  };
  const parsed = settingsSchema.parse({
    yield: { weather },
    load: { series },
    tariff: { verified: true },
  });
  expect(parsed.yield.weather?.verified).toBe(false);
  expect(parsed.load.series?.verified).toBe(false);
  expect(parsed.tariff.verified).toBe(false);
  series.rows[1] = 1.373;
  const review = settingsSchema.parse({
    load: { series },
    tariff: { source: "Signed example", scheme: "Custom", verified: true },
  });
  expect(review.load.series?.verified).toBe(true);
  expect(review.tariff.verified).toBe(true);
});
it("blocks a quote for an empty layout or unusable battery and avoids storage savings", () => {
  const p = project(),
    s = simulate(p, layout);
  expect(quote(p, 0).complete).toBe(false);
  const normal = finance(p, layout, s);
  for (const spec of [
    { reserve: 1 },
    { capacity: 0 },
    { charge: 0 },
    { discharge: 0 },
    { model: "unlisted" },
  ]) {
    p.settings.battery = {
      ...settingsSchema.parse({}).battery,
      enabled: true,
      ...spec,
    };
    const impossible = finance(p, layout, s);
    expect(impossible.complete).toBe(false);
    expect(impossible.payback).toBeNull();
    expect(impossible.charge + impossible.discharge).toBe(0);
    expect(impossible.after).toBeCloseTo(normal.after, 7);
  }
});
it("uses imported year over the synthetic calendar, with aligned intervals only", () => {
  const p = project();
  const meta = {
    year: 2024,
    dt: 1,
    source: "fixture",
    timezone: "Asia/Kuala_Lumpur",
    importedAt: "2025-01-01T00:00:00.000Z",
    verified: false,
  } as const;
  p.settings.yield = {
    ...p.settings.yield,
    year: 2025,
    mode: "import",
    weather: { ...meta, rows: Array(8784).fill([600, 500, 120, 27, 0]) },
  };
  p.settings.load.series = { ...meta, rows: Array(8784).fill(1) };
  p.settings.cash.degradation = 0;
  const s = simulate(p, layout),
    f = finance(p, layout, s);
  expect(s.year).toBe(2024);
  expect(f.interval).toBe(true);
  expect(f.demand).toBe(8784);
  expect(f.cashflows[25]).toBeCloseTo(f.savings, 8);
  p.settings.load.series.dt = 0.25;
  p.settings.load.series.rows = Array(35136).fill(1);
  expect(finance(p, layout, s).interval).toBe(false);
});
