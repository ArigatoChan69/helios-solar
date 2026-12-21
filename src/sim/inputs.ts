import { z } from "zod";

const rate = z.number().min(0).max(1);
const money = z.number().min(0).max(1e9);
const text = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^(?![=+@-])[^<>\p{Cc}]+$/u);
const year = z.int().min(1980).max(2100);
const interval = z.union([z.literal(1), z.literal(0.25)]);
export const days = (y: number) =>
  new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
const weatherRow = z.tuple([
  z.number().min(0).max(1600),
  z.number().min(0).max(1800),
  z.number().min(0).max(1600),
  z.number().min(-70).max(70),
  z.int().min(0).max(1),
]);
const metadata = {
  year,
  dt: interval,
  source: text,
  timezone: z.literal("Asia/Kuala_Lumpur"),
  importedAt: z.iso.datetime(),
  verified: z.boolean().default(false),
};
function complete(s: { year: number; dt: number; rows: unknown[] }) {
  return s.rows.length === (days(s.year) * 24) / s.dt;
}
// A local CSV roundtrip must not turn the example files into verified measurements.
// The generated weather temperature and load profiles repeat the exact same day.
const templates = [1, 0.25].map((dt) =>
  Array.from({ length: 24 / dt }, (_, i) => {
    const h = (i + 0.5) * dt;
    return {
      load: h < 8 || h >= 18 ? 0.8 : 1.2,
      temp: Number((27 + 4 * Math.cos(((h - 15) * Math.PI) / 12)).toFixed(3)),
    };
  }),
);
export function isExampleSeries(series: {
  dt: number;
  rows: (number | number[])[];
}) {
  const sample = templates[series.dt === 1 ? 0 : 1];
  return (
    series.rows.length > 0 &&
    series.rows.every((row, i) => {
      const v = sample[i % sample.length];
      return typeof row === "number"
        ? row === v.load
        : row[3] === v.temp && row[4] === 1;
    })
  );
}
function guardExample<
  T extends { dt: number; rows: (number | number[])[]; verified: boolean },
>(series: T): T {
  return series.verified && isExampleSeries(series)
    ? { ...series, verified: false }
    : series;
}
const weatherSchema = z
  .strictObject({ ...metadata, rows: z.array(weatherRow).max(35136) })
  .refine(complete, "Expected a complete year")
  .transform(guardExample);
const loadSchema = z
  .strictObject({ ...metadata, rows: z.array(money).max(35136) })
  .refine(complete, "Expected a complete year")
  .transform(guardExample);
export type WeatherSeries = z.infer<typeof weatherSchema>;
export type LoadSeries = z.infer<typeof loadSchema>;

const yieldSettings = z
  .strictObject({
    mode: z.enum(["quick", "hourly", "import"]).default("hourly"),
    year: year.default(2025),
    weather: weatherSchema.nullable().default(null),
    albedo: rate.default(0.2),
    soiling: rate.default(0.02),
    mismatch: rate.default(0.015),
    dcWire: rate.default(0.015),
    acWire: rate.default(0.01),
    availability: rate.default(0.99),
  })
  .refine((s) => s.mode !== "import" || s.weather !== null, "Weather required");
const battery = z.strictObject({
  enabled: z.boolean().default(false),
  model: text.default("demo battery"),
  capacity: money.default(5),
  reserve: rate.default(0.15),
  charge: money.default(2.5),
  discharge: money.default(2.5),
  chargeEff: rate.min(0.01).default(0.95),
  dischargeEff: rate.min(0.01).default(0.95),
  cost: money.default(6500),
});
const tariff = z
  .strictObject({
    scheme: text.default("Example TOU"),
    revision: text.default("1"),
    source: text.default("HELIOS demo"),
    effective: z.iso.date().default("2025-01-01"),
    verified: z.boolean().default(false),
    peak: money.default(0.48),
    offPeak: money.default(0.39),
    start: z.int().min(0).max(23).default(14),
    end: z.int().min(1).max(24).default(22),
    fixed: money.default(0),
    tax: rate.default(0),
    demand: money.default(0),
    exportRate: money.default(0.18),
    exportCap: money.default(5),
    exportRule: z.enum(["none", "monthly", "sell"]).default("monthly"),
  })
  .refine((t) => t.start < t.end, "Peak start must precede end")
  .transform((t) =>
    t.verified && (t.source === "HELIOS demo" || t.scheme === "Example TOU")
      ? { ...t, verified: false }
      : t,
  );
const cash = z.strictObject({
  mounting: money.default(125),
  wiring: money.default(450),
  labour: money.default(1200),
  logistics: money.default(300),
  overhead: money.default(450),
  markup: money.default(0.17),
  discount: rate.default(0),
  maintenance: money.default(120),
  replacement: money.default(3000),
  replaceYear: z.int().min(1).max(60).default(13),
  years: z.int().min(1).max(60).default(25),
  degradation: rate.default(0.005),
  interest: rate.default(0.06),
});
const load = z.strictObject({
  bills: z.array(money).length(12).default(Array(12).fill(650)),
  months: z.union([z.literal(6), z.literal(12)]).default(12),
  daytime: rate.default(0.45),
  series: loadSchema.nullable().default(null),
});
export const settingsSchema = z.strictObject({
  yield: yieldSettings.prefault({}),
  battery: battery.prefault({}),
  tariff: tariff.prefault({}),
  cash: cash.prefault({}),
  load: load.prefault({}),
});
export type Settings = z.infer<typeof settingsSchema>;
export type Battery = Settings["battery"];
export type Tariff = Settings["tariff"];

export const headers = {
  weather: "local_time,ghi_Wm2,dni_Wm2,dhi_Wm2,temp_C,estimated",
  load: "local_time,load_kW",
};
function invalid(line: number): never {
  throw Error(String(line));
}

export function parseCSV(
  csv: string,
  source: string,
  kind: "weather",
): WeatherSeries;
export function parseCSV(csv: string, source: string, kind: "load"): LoadSeries;
export function parseCSV(
  csv: string,
  source: string,
  kind: "weather" | "load",
) {
  if (csv.length > 4000000 || !text.safeParse(source).success) invalid(1);
  const lines = csv
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  if (lines.shift() !== headers[kind]) invalid(1);
  if (lines.length > 35136) invalid(35138);
  const y = Number(lines[0]?.slice(0, 4));
  if (!year.safeParse(y).success) invalid(2);
  const dt = lines[1]?.slice(11, 16) === "00:15" ? 0.25 : 1;
  const start = Date.UTC(y, 0, 1);
  const base = {
    year: y,
    dt,
    source,
    timezone: "Asia/Kuala_Lumpur",
    importedAt: new Date().toISOString(),
  };
  const weather: WeatherSeries["rows"] = [];
  const load: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length > 512) invalid(i + 2);
    const [stamp, ...fields] = lines[i].split(",");
    if (
      stamp !== new Date(start + i * dt * 3600000).toISOString().slice(0, 16) ||
      fields.some((s) => !/^-?\d+(?:\.\d+)?$/.test(s))
    )
      invalid(i + 2);
    if (kind === "weather") {
      const row = weatherRow.safeParse(fields.map(Number));
      if (!row.success) invalid(i + 2);
      weather.push(row.data);
    } else {
      const value = Number(fields[0]);
      if (fields.length !== 1 || !money.safeParse(value).success)
        invalid(i + 2);
      load.push(value);
    }
  }
  if (lines.length !== (days(y) * 24) / dt) invalid(lines.length + 2);
  return kind === "weather"
    ? weatherSchema.parse({ ...base, rows: weather })
    : loadSchema.parse({ ...base, rows: load });
}
