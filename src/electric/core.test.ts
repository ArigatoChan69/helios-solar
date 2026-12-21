import { describe, expect, it } from "vitest";
import type { Layout, Project } from "../model";
import {
  adjusted,
  candidates,
  defaultEquipment,
  electrical,
  equipmentSchema,
} from "./core";
import { editDraft, extract, parseRecords, stage } from "./imports";

const project = () =>
  ({ equipment: structuredClone(defaultEquipment) }) as Project;
function layout(...faces: number[]): Layout {
  return {
    panels: faces.flatMap((n, index) =>
      Array.from({ length: n }, () => ({
        faceId: "roof" + index,
        points: [],
        locked: false,
      })),
    ),
    elapsed: 0,
    horizontal: 0,
    surface: 0,
    usable: 0,
    issues: [],
  };
}
describe("Electrical envelope", () => {
  it("matches the eight module fixture and rejects an underspecified DC rating", () => {
    const p = project();
    expect(equipmentSchema.parse(p.equipment)).toEqual(p.equipment);
    expect(adjusted(50, -0.0025, 5)).toBe(52.5);
    expect(adjusted(50, -0.125, 5, true)).toBe(52.5);
    const r = electrical(p, layout(8));
    expect(r.dc).toBe(4.96);
    expect(r.ratio).toBe(0.992);
    expect(r.peakVoc).toBe(420);
    expect(
      r.checks.find((x) => x.name.includes("Inverter · maximum Voc"))?.status,
    ).toBe("PASS");
    expect(r.status).toBe("UNVERIFIED");
    p.equipment.inverter.dcLimit = 410;
    p.equipment.inverter.maxV = 400;
    const lower = electrical(p, layout(8));
    expect(lower.status).toBe("FAIL");
    expect(lower.peakVoc).toBe(420);
    expect(
      lower.checks.find((x) => x.name.includes("Inverter · maximum Voc"))
        ?.status,
    ).toBe("FAIL");
  });
  it("never uses gamma for missing Vmp and reports unknown current, temperature, wiring", () => {
    const p = project(),
      e = p.equipment;
    e.module.betaVmp = null;
    e.module.imp = null;
    e.cold = null;
    e.inverter.inputIsc = null;
    const r = electrical(p, layout(8));
    for (const label of [
      "Hot Vmp · MPPT min",
      "Cold Vmp · MPPT max",
      "Imp · MPPT",
      "Isc · input",
      "Module · system Voc",
    ])
      expect(r.checks.find((c) => c.name === label)?.status, label).toBe(
        "UNVERIFIED",
      );
    expect(r.dcWire.loss).toBe(null);
    expect(r.peakVoc).toBe(null);
  });
  it("applies voltage tolerance, design factors and bifacial rear gain once", () => {
    const p = project(),
      e = p.equipment;
    e.tolerance = 0.02;
    e.voltageFactor = 1.1;
    e.irradiance = 1100;
    e.rear = 0.2;
    e.module.bifaciality = 0.8;
    e.inverter.inputIsc = 25;
    const r = electrical(p, layout(8));
    expect(r.peakVoc).toBeCloseTo(420 * 1.02 * 1.1);
    expect(r.checks.find((c) => c.name === "Imp · input")?.status).toBe(
      "WARNING",
    );
    expect(r.checks.find((c) => c.name === "Isc · input")?.status).toBe("FAIL");
  });
  it("never mixes exposure groups and uses one input per string", () => {
    const p = project(),
      e = p.equipment;
    Object.assign(e.inverter, {
      inputs: 2,
      trackers: 2,
      mpptImp: 35,
      mpptIsc: 50,
      maxKw: 30,
    });
    e.series = 8;
    const r = electrical(p, layout(16, 7));
    expect(r.allocation.map((a) => [a.faceId, a.parallel, a.series])).toEqual([
      ["roof0", 2, 8],
      ["roof1", 1, 7],
    ]);
    expect(r.strings).toHaveLength(3);
    expect(r.checks.find((c) => c.name === "Isc · MPPT")?.status).toBe("PASS");
    e.inverter.mpptIsc = 38;
    const overload = electrical(p, layout(16, 7));
    expect(overload.checks.find((c) => c.name === "Isc · MPPT")?.status).toBe(
      "FAIL",
    );
    expect(overload.checks.find((c) => c.name === "Isc · input")?.status).toBe(
      "PASS",
    );
    e.inverter.inputs = 1;
    const tooFew = electrical(p, layout(16, 7));
    expect(
      tooFew.checks.find((c) => c.name === "String allocation")?.status,
    ).toBe("FAIL");
    expect(
      tooFew.checks.find((c) => c.name === "String allocation")?.detail,
    ).toContain("16 / 23");
  });
  it("treats user string and parallel maxima as upper bounds", () => {
    const p = project(),
      e = p.equipment;
    Object.assign(e.inverter, { inputs: 2, trackers: 2, maxKw: 15 });
    e.parallel = 2;
    e.series = 16;
    const r = electrical(p, layout(16));
    expect(r.status).toBe("UNVERIFIED");
    expect(r.allocation.map((x) => [x.series, x.parallel])).toEqual([
      [8, 1],
      [8, 1],
    ]);
    expect(r.peakVoc).toBe(420);
  });
  it("tries topology-driven inverter counts across independent exposures", () => {
    const p = project(),
      e = p.equipment;
    e.inverter.trackers = 1;
    e.inverter.kw = 30;
    e.inverter.maxKw = 40;
    const list = candidates(p, layout(8, 8, 8, 8));
    const fit = list.find((x) => x.inverter === e.inverter && x.count === 4);
    expect(fit?.result.status).toBe("UNVERIFIED");
    expect(fit?.result.strings).toHaveLength(4);
    const oneFace = candidates(p, layout(32)).find(
      (x) => x.inverter === e.inverter && x.count === 3,
    );
    expect(oneFace?.result.status).toBe("UNVERIFIED");
    expect(oneFace?.result.strings).toHaveLength(3);
  });
  it("rejects contradictory inverter windows and impossible thermal operating points", () => {
    const p = project(),
      e = p.equipment;
    for (const patch of [{ start: 650 }, { fullMin: 120 }, { fullMax: 570 }])
      expect(
        equipmentSchema.safeParse({
          ...e,
          inverter: { ...e.inverter, ...patch },
        }).success,
      ).toBe(false);
    e.module.betaVmp = 0.005;
    expect(
      electrical(p, layout(8)).checks.find(
        (c) => c.name === "Temperature model",
      )?.status,
    ).toBe("FAIL");
  });
  it("wires every panel once across six inverter units", () => {
    const p = project(),
      e = p.equipment;
    e.inverter = e.inverters[1];
    e.count = 6;
    e.gridV = 400;
    const r = electrical(p, layout(1000));
    expect(new Set(r.allocation.map((a) => a.unit)).size).toBe(6);
    expect(r.allocation.flatMap((a) => a.panels).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 1000 }, (_, i) => i),
    );
    expect(r.status).toBe("UNVERIFIED");
    expect(r.acWire.amps).toBeCloseTo(100000 / 400 / Math.sqrt(3));
    expect(r.acWire.loss).toBeCloseTo(
      3 * r.acWire.amps! ** 2 * r.acWire.resistance!,
    );
  });
  it("honours supplier lock and leaves the pinned models unchanged", () => {
    const p = project(),
      e = p.equipment;
    e.supplierOnly = e.module.supplier;
    e.inverters[0].supplier = "Different";
    const before = structuredClone(p);
    const list = candidates(p, layout(8));
    expect(list.every((x) => x.inverter.supplier === e.supplierOnly)).toBe(
      true,
    );
    expect(list.some((x) => x.count === 1 && x.inverter === e.inverter)).toBe(
      true,
    );
    expect(p).toEqual(before);
  });
  it("screens the battery by exact model and flags grid-only candidates", () => {
    const p = project();
    p.settings = {
      battery: { enabled: true, model: "Demo Battery" },
    } as Project["settings"];
    const check = (r: ReturnType<typeof electrical>) =>
      r.checks.find((c) => c.name === "Battery compatibility")?.status;
    expect(check(electrical(p, layout(8)))).toBe("PASS");
    p.settings.battery.model = "Demo Battery V2";
    expect(check(electrical(p, layout(8)))).toBe("UNVERIFIED");
    const gridOnly = candidates(p, layout(8)).find(
      (c) => c.inverter.hybrid === false,
    );
    expect(check(gridOnly!.result)).toBe("FAIL");
  });
  it("rejects conflicting catalogue snapshots within portable projects", () => {
    const e = project().equipment;
    e.modules.push({ ...e.module, wp: 700 });
    expect(equipmentSchema.safeParse(e).success).toBe(false);
  });
  it("avoids a recommendation without an array", () => {
    expect(electrical(project(), layout()).status).toBe("UNVERIFIED");
    expect(candidates(project(), layout())).toEqual([]);
  });
});
describe("Equipment review", () => {
  const valid = {
    name: "Variant-S",
    supplier: "Lab",
    revision: "A",
    source: "Sample",
    region: "MY",
    width: 1.134,
    length: 2.382,
    wp: 620,
    betaVoc: "-0.25%",
  };
  const read = (x: unknown) =>
    parseRecords(JSON.stringify(x), "module", "json");
  it("keeps missing fields unknown and converts percentages only once", () => {
    const [row] = read(valid);
    expect(row.betaVoc).toBe(-0.0025);
    expect(row.betaVmp).toBe(null);
    expect(row.price).toBe(null);
    expect(row.verified).toBe(false);
    const csv =
      'name,supplier,revision,source,region,width,length,wp,betaVoc\n"S, R",Lab,A,Sample,MY,1.134,2.382,620,-0.0025';
    expect(parseRecords(csv, "module", "csv")[0]).toMatchObject({
      name: "S, R",
      betaVoc: -0.0025,
    });
  });
  it("rejects formula injection, invalid variants, unknown units and revision conflicts", () => {
    for (const patch of [
      { name: " =A1" },
      { supplier: "@x" },
      { source: "<svg>" },
      { length: null },
      { wp: "620 Wp" },
      { betaVoc: -0.25 },
      { verified: true },
      { vocUnit: "V/C" },
    ])
      expect(() => read({ ...valid, ...patch })).toThrow();
    const draft = read(valid);
    const e = stage(defaultEquipment, "module", draft);
    expect(() => stage(e, "module", draft)).toThrow();
    expect(
      stage(e, "module", read({ ...valid, revision: "B" })).modules.at(-1)
        ?.revision,
    ).toBe("B");
  });
  it("clears verification and stale PDF data when a reviewed value changes", () => {
    const draft = extract(
      [
        { page: 2, line: "Pmax (W) 600" },
        { page: 2, line: "Voc 50" },
      ],
      "module",
      2,
      1,
      "demo.pdf",
    );
    const attested = editDraft(draft, { verified: true });
    expect(attested.verified).toBe(true);
    const edited = editDraft(attested, { wp: 620 });
    expect(edited.verified).toBe(false);
    expect(edited.references).not.toHaveProperty("wp");
    expect(edited.references).toHaveProperty("voc.page", 2);
  });
  it("keeps ambiguous AC power units unknown and converts only explicit watt labels", () => {
    const power = (s: string) =>
      extract(
        [{ page: 1, line: "Rated AC output power " + s }],
        "inverter",
        1,
        1,
        "demo.pdf",
      ).kw;
    expect(power("(W) 5000")).toBe(5);
    expect(power("5 kW")).toBe(5);
    expect(power("5000")).toBe(null);
    expect(power("(MW) 5")).toBe(null);
  });
  it("decodes decimal and absolute temperature coefficients from labelled PDF rows", () => {
    const read = (value: string) =>
      extract(
        [{ page: 1, line: "Temperature coefficient of Voc " + value }],
        "module",
        1,
        1,
        "demo.pdf",
      );
    expect(read("(1/°C) -.0025")).toMatchObject({
      betaVoc: -0.0025,
      vocUnit: "relative",
    });
    expect(read("(mV/°C) -125")).toMatchObject({
      betaVoc: -0.125,
      vocUnit: "V/C",
    });
    expect(read("-.25")).toMatchObject({ betaVoc: null });
    expect(
      extract([{ page: 1, line: "Pmax 0.62 kWp" }], "module", 1, 1, "demo.pdf")
        .wp,
    ).toBe(620);
  });
  it("rejects mismatched variant or temperature unit provenance in a saved project", () => {
    const [record] = read(valid);
    expect(
      equipmentSchema.safeParse({ ...defaultEquipment, module: record })
        .success,
    ).toBe(true);
    for (const patch of [
      { region: "EU" },
      { revision: "B" },
      { name: "Variant-L" },
      { vocUnit: "V/C" },
    ])
      expect(
        equipmentSchema.safeParse({
          ...defaultEquipment,
          module: { ...record, ...patch },
        }).success,
      ).toBe(false);
  });
  it("isolates PDF model columns and pages and drops conflicting values", () => {
    const rows = [
      "Pmax (W) 600 620",
      "Voc 49 50",
      "Temperature coefficient of Voc (%/°C) -0.26 -0.25",
      "Imp 12 13",
      "Imp 12 14",
      "Weight 30",
    ].map((line) => ({ page: 1, line }));
    const draft = extract(
      [...rows, { page: 2, line: "Voc 98 99" }],
      "module",
      1,
      2,
      "local.pdf",
    );
    expect(draft).toMatchObject({
      wp: 620,
      voc: 50,
      betaVoc: -0.0025,
      imp: null,
      weight: null,
      references: { voc: { page: 1, column: 2, unit: "V" } },
    });
  });
});
