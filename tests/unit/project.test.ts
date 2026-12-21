import { beforeAll, test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { initSync } from "../../src/wasm/helios";
import { initialize, layout } from "../../src/geometry";
import { coordinate } from "../../src/Site";
import { parseProject, sample, rect, kwp } from "../../src/project";
import { keys, fresh } from "../../src/calculation";
import { makePdf, customerData } from "../../src/pdf";
import { simulate } from "../../src/sim/core";
import { PDFDocument } from "pdf-lib";

beforeAll(async () => {
  initSync({ module: new Uint8Array(readFileSync("src/wasm/helios_bg.wasm")) });
  await initialize();
});
test("strict project round trip, migration and rejection of malformed geometry and private fields", () => {
  const p = sample();
  expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
  expect(
    parseProject({ ...p, version: 1, family: undefined, objective: undefined }),
  ).toEqual(p);
  for (const patch of [
    { name: "=DDE" },
    { version: 3 },
    { id: "../../" },
    { accessKey: "invalid" },
    { site: { ...p.site, lat: 95 } },
    {
      design: {
        ...p.design,
        locked: [{ faceId: "roof", points: [], locked: true }],
      },
    },
    {
      site: {
        ...p.site,
        plan: {
          image: "data:image/svg+xml;blah",
          w: 10,
          h: 8,
          x: 0,
          y: 0,
          angle: 0,
        },
      },
    },
  ])
    expect(() => parseProject({ ...p, ...patch })).toThrow();
});
test("lat lon DMS, hemispheres, malformed ranges", () => {
  expect(coordinate("6° 7′ 31.44″ N", true)).toBeCloseTo(6.1254);
  expect(coordinate("102° 14′ 17.16″ E", false)).toBeCloseTo(102.2381);
  expect(coordinate("1.25 S", true)).toBe(-1.25);
  expect(coordinate("-108.5", false)).toBe(-108.5);
  for (const s of ["30° 61′ 0″", "185", "4W", "0° 2′ 70″ N", "-3N"])
    expect(coordinate(s, true)).toBeNaN();
});
test("standard power follows feasible quantity and cannot overstate 6/8", () => {
  const p = sample();
  p.design.faces[0].points = rect(0, 0, 4.4, 5.8);
  const l = layout(p.design);
  expect(l.panels).toHaveLength(6);
  expect(kwp(p, l)).toBe(3.72);
  expect(p.design.target).toBe(8);
});
test("stale worker output rejected, tariff edit preserves yield, weather edit preserves geometry", () => {
  const p = sample(),
    k = keys(p);
  p.settings.tariff.peak = 1;
  expect(keys(p)).toEqual(k);
  p.settings.yield.albedo = 0.6;
  expect(keys(p).layout).toEqual(k.layout);
  expect(keys(p).sim).not.toEqual(k.sim);
  p.design.gap += 0.01;
  expect(keys(p).layout).not.toEqual(k.layout);
  expect(fresh(5, { v: 1, id: 4, error: "late" })).toBe(false);
});
test("customer reports withhold unverified figures and exclude private records", async () => {
  const p = sample(),
    l = layout(p.design),
    s = simulate(p, l);
  p.site.name = "Private customer site";
  p.equipment.module.supplier = "Private supplier";
  const c = customerData(p, l, s);
  expect(JSON.stringify(c)).not.toMatch(
    /Private|margin|markup|overhead|discount|price/i,
  );
  expect(c.total).toBeGreaterThan(0);
  for (let i = 0; i < 4; i++) {
    const pdf = await makePdf(p, l, s, i, false);
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(0);
    if (process.env.HELIOS_FIXTURES)
      writeFileSync(".local/report" + i + ".pdf", pdf);
  }
  p.equipment.module.demo = false;
  expect(customerData(p, l, s).total).toBeNull();
});

test("inactive supplier data and private cost changes leave fixed-quantity simulation current", () => {
  const p = sample(),
    k = keys(p);
  p.equipment.module.price = 999;
  p.equipment.modules[0].wp = 490;
  expect(keys(p)).toEqual(k);
  p.objective = "budget";
  const b = keys(p);
  p.equipment.module.price = 111;
  expect(keys(p)).not.toEqual(b);
});
