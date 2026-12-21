import { z } from "zod";
const value = z
  .string()
  .trim()
  .max(192)
  .regex(/^(?![=+@-])[^\p{Cc}<>]*$/u);
const title = value.min(1);
const positive = z.number().min(0.000001).max(1e7);
const amp = positive.max(1e4).nullable();
const coefficient = z.number().min(-0.02).max(0.02).nullable();
const voltage = positive.max(10000).nullable();
const price = z.number().min(0).max(1e9).nullable();
export const referenceSchema = z.strictObject({
  page: z.int().min(1).max(10000).nullable(),
  column: z.int().min(1).max(100).nullable(),
  unit: value,
  source: title,
  model: title,
  region: title,
  revision: title,
});
const record = {
  name: title,
  supplier: title,
  region: title,
  revision: title,
  source: title,
  price,
  verified: z.boolean(),
  demo: z.boolean(),
  recorded: z.iso.datetime(),
  guidance: value,
  references: z
    .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,24}$/), referenceSchema)
    .refine((r) => Object.keys(r).length <= 64),
};
function referencesMatch(record: {
  name: string;
  revision: string;
  region: string;
  references: Record<string, z.infer<typeof referenceSchema>>;
}) {
  return Object.entries(record.references).every(
    ([field, ref]) =>
      Object.hasOwn(record, field) &&
      ref.model === record.name &&
      ref.revision === record.revision &&
      ref.region === record.region,
  );
}
export const moduleSchema = z
  .strictObject({
    ...record,
    wp: positive.max(5000),
    width: positive.min(0.1).max(10),
    length: positive.min(0.1).max(10),
    voc: voltage,
    vmp: voltage,
    imp: amp,
    isc: amp,
    betaVoc: z.number().min(-3).max(3).nullable(),
    vocUnit: z.enum(["relative", "V/C"]),
    betaVmp: coefficient,
    alphaIsc: coefficient,
    gamma: coefficient,
    noct: z.number().min(10).max(100).nullable(),
    weight: positive.max(1000).nullable(),
    bifaciality: z.number().min(0).max(1).nullable(),
    systemV: voltage,
    maxFuse: amp,
  })
  .refine(
    (m) =>
      m.vocUnit !== "relative" ||
      m.betaVoc == null ||
      Math.abs(m.betaVoc) <= 0.02,
    "Check relative βVoc",
  )
  .refine(
    (m) =>
      (!m.isc || !m.imp || m.isc >= m.imp) &&
      (!m.voc || !m.vmp || m.voc >= m.vmp),
    "Check Isc/Imp and Voc/Vmp",
  )
  .refine(
    referencesMatch,
    "Source references must match the model, region and revision",
  )
  .refine(
    (m) =>
      !m.references.betaVoc ||
      m.references.betaVoc.unit ===
        (m.vocUnit === "relative" ? "1/°C" : "V/°C"),
    "Check βVoc source unit",
  );

export const inverterSchema = z
  .strictObject({
    ...record,
    kw: positive.max(5000),
    phase: z.union([z.literal(1), z.literal(3)]).nullable(),
    dcLimit: voltage,
    start: voltage,
    minV: voltage,
    maxV: voltage,
    fullMin: voltage,
    fullMax: voltage,
    trackers: z.int().min(1).max(64).nullable(),
    inputs: z.int().min(1).max(32).nullable(),
    inputImp: amp,
    inputIsc: amp,
    mpptImp: amp,
    mpptIsc: amp,
    maxKw: positive.nullable(),
    efficiency: positive.max(1).nullable(),
    curve: z
      .array(
        z.strictObject({ load: positive.max(3), efficiency: positive.max(1) }),
      )
      .max(64)
      .refine(
        (arr) => arr.every((row, i) => i === 0 || row.load > arr[i - 1].load),
        "Sort curve by increasing load",
      ),
    hybrid: z.boolean().nullable(),
    batteries: value,
  })
  .refine(
    (i) =>
      (!i.minV || !i.maxV || i.minV <= i.maxV) &&
      (!i.fullMin || !i.fullMax || i.fullMin <= i.fullMax) &&
      (!i.minV || !i.fullMin || i.minV <= i.fullMin) &&
      (!i.maxV || !i.fullMax || i.fullMax <= i.maxV) &&
      (!i.start || !i.dcLimit || i.start <= i.dcLimit) &&
      [i.minV, i.maxV, i.fullMin, i.fullMax].every(
        (v) => v === null || i.dcLimit === null || v <= i.dcLimit,
      ),
    "Check MPPT and DC voltage windows",
  )
  .refine(
    referencesMatch,
    "Source references must match the model, region and revision",
  );

export type Module = z.infer<typeof moduleSchema>;
export type Inverter = z.infer<typeof inverterSchema>;
export function matchesBattery(inverter: Inverter, model: string) {
  const target = model.trim().toLowerCase();
  return (
    !!target &&
    inverter.hybrid === true &&
    inverter.batteries.split(",").some((s) => s.trim().toLowerCase() === target)
  );
}
function uniqueRevisions(rows: (Inverter | Module)[]) {
  return (
    new Set(
      rows.map((r) =>
        JSON.stringify([r.supplier, r.name, r.region, r.revision]),
      ),
    ).size === rows.length
  );
}
const temperature = z.number().min(-80).max(130).nullable();
const factor = z.number().min(1).max(4).nullable();
const derating = positive.max(1).nullable();
export const equipmentSchema = z
  .strictObject({
    module: moduleSchema,
    inverter: inverterSchema,
    modules: z.array(moduleSchema).max(100),
    inverters: z.array(inverterSchema).max(100),
    count: z.int().min(1).max(500),
    supplierOnly: title.nullable(),
    series: z.int().min(1).max(100).nullable(),
    parallel: z.int().min(1).max(32).nullable(),
    cold: temperature,
    hot: temperature,
    tolerance: z.number().min(0).max(0.5).nullable(),
    voltageFactor: factor,
    currentFactor: factor,
    irradiance: positive.max(3000).nullable(),
    rear: z.number().min(0).max(1).nullable(),
    designSource: title,
    dcLength: positive.max(50000),
    acLength: positive.max(50000),
    dcSize: positive.max(2000),
    acSize: positive.max(2000),
    wireTemp: temperature,
    gridV: voltage,
    grouping: derating,
    thermal: derating,
    method: value,
    dcAmpacity: amp,
    acAmpacity: amp,
    fuse: amp,
  })
  .refine(
    (v) => v.cold === null || v.hot === null || v.hot > v.cold,
    "Check design temperature order",
  )
  .refine(
    (v) =>
      !v.supplierOnly ||
      (v.supplierOnly === v.module.supplier &&
        v.supplierOnly === v.inverter.supplier),
    "Supplier mismatch",
  )
  .refine(
    (v) =>
      uniqueRevisions([v.module, ...v.modules]) &&
      uniqueRevisions([v.inverter, ...v.inverters]),
    "Duplicate model revision",
  );
export type Equipment = z.infer<typeof equipmentSchema>;
const demo = {
  supplier: "HELIOS Lab",
  revision: "DEMO-01",
  verified: false,
  region: "MY",
  source: "Fictional fixture",
  demo: true,
  recorded: "2026-12-21T00:00:00.000Z",
  references: {},
  guidance: "",
};
const sampleModule: Module = {
  ...demo,
  name: "Solara 620",
  wp: 620,
  width: 1.134,
  length: 2.382,
  voc: 50,
  vmp: 41,
  isc: 16,
  imp: 15.12,
  betaVoc: -0.0025,
  vocUnit: "relative",
  betaVmp: -0.0031,
  alphaIsc: 0.0005,
  gamma: -0.0034,
  noct: 45,
  weight: 32.5,
  bifaciality: 0,
  systemV: 1500,
  maxFuse: 30,
  price: 480,
};
const sampleInverter: Inverter = {
  ...demo,
  name: "Arc H5",
  kw: 5,
  phase: 1,
  dcLimit: 600,
  start: 160,
  minV: 150,
  maxV: 550,
  fullMin: 240,
  fullMax: 500,
  trackers: 2,
  inputs: 1,
  inputImp: 18,
  mpptImp: 18,
  inputIsc: 25,
  mpptIsc: 25,
  maxKw: 7.5,
  efficiency: 0.975,
  curve: [],
  hybrid: true,
  batteries: "demo battery",
  price: 3100,
};
export const defaultEquipment: Equipment = {
  module: sampleModule,
  inverter: sampleInverter,
  modules: [
    {
      ...sampleModule,
      name: "Solara 450",
      wp: 450,
      length: 1.762,
      voc: 40,
      vmp: 33.5,
      isc: 14,
      imp: 13.43,
      weight: 21,
      price: 350,
    },
  ],
  inverters: [
    {
      ...sampleInverter,
      name: "Arc G3",
      kw: 3,
      maxKw: 4.5,
      hybrid: false,
      batteries: "",
      price: 1650,
    },
    {
      ...sampleInverter,
      name: "Arc C100",
      kw: 100,
      phase: 3,
      dcLimit: 1100,
      start: 220,
      minV: 200,
      maxV: 1000,
      fullMin: 500,
      fullMax: 900,
      trackers: 10,
      inputs: 2,
      inputImp: 18,
      mpptImp: 36,
      inputIsc: 25,
      mpptIsc: 50,
      maxKw: 145,
      hybrid: false,
      batteries: "",
      price: 19000,
    },
  ],
  count: 1,
  supplierOnly: null,
  series: null,
  parallel: null,
  cold: 5,
  hot: 75,
  tolerance: 0,
  voltageFactor: 1,
  currentFactor: 1.25,
  irradiance: 1000,
  rear: 0,
  designSource: "Illustration · HELIOS",
  dcLength: 15,
  acLength: 10,
  dcSize: 4,
  acSize: 6,
  wireTemp: 70,
  gridV: 230,
  grouping: 1,
  thermal: 1,
  method: "",
  dcAmpacity: null,
  acAmpacity: null,
  fuse: null,
};
