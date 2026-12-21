import { z } from "zod";
import { openDB } from "idb";
import { equipmentSchema, defaultEquipment } from "./electric/catalogue";
import { settingsSchema } from "./sim/inputs";
import { validatePolygon } from "./geometry";
import type { Project, Point, Layout } from "./model";

const num = z.number().min(-5000).max(5000);
const point = z.strictObject({ x: num, y: num });
const poly = z.array(point).min(3).max(256).refine(validatePolygon);
const title = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^(?![=+@-])[^<>\p{Cc}]+$/u);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const length = z.number().min(0).max(100);
const shape = { id, name: title, points: poly };
const plan = z.strictObject({
  image: z
    .string()
    .max(6e6)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
  x: num,
  y: num,
  w: num.positive(),
  h: num.positive(),
  angle: z.number().min(-360).max(360),
  calibration: z
    .strictObject({
      measured: num.positive(),
      pixels: z.number().positive().max(4000),
      checked: num.nullable(),
      residual: z.number().min(-10000).max(10000).nullable(),
      at: z.iso.datetime(),
    })
    .optional(),
});
export const lineKinds = ["cable", "ridge", "path"];
export const projectSchema = z.strictObject({
  version: z.literal(2),
  id,
  name: title,
  scenario: title,
  family: id,
  revision: z.int().nonnegative(),
  modified: z.iso.datetime(),
  site: z.strictObject({
    name: title,
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    source: title,
    uncertainty: length,
    verify: z.boolean(),
    plan: plan.optional(),
  }),
  design: z
    .strictObject({
      faces: z
        .array(
          z.strictObject({
            ...shape,
            tilt: length.max(80),
            azimuth: z.number().min(0).max(360),
            setback: length,
            plane: z.boolean(),
          }),
        )
        .max(50),
      obstacles: z
        .array(
          z
            .strictObject({
              ...shape,
              points: z.array(point).min(2).max(256),
              kind: z.enum([
                "tank",
                "tree",
                "building",
                "parapet",
                "exclusion",
                "hole",
                "ridge",
                "path",
                "cable",
              ]),
              height: length,
              buffer: length,
            })
            .refine((o) =>
              lineKinds.includes(o.kind)
                ? o.points.every(
                    (p, i) => !i || dist(p, o.points[i - 1]) > 0.001,
                  )
                : validatePolygon(o.points),
            ),
        )
        .max(150),
      locked: z
        .array(
          z.strictObject({
            faceId: id,
            points: z.array(point).length(4).refine(validatePolygon),
            locked: z.literal(true),
          }),
        )
        .max(2500),
      width: length.positive(),
      length: length.positive(),
      gap: length,
      rowGap: length,
      rackTilt: length.max(80),
      orientation: z.enum(["portrait", "landscape", "auto"]),
      target: z.int().min(1).max(10000),
    })
    .refine(
      (d) =>
        new Set([...d.faces, ...d.obstacles].map((o) => o.id)).size ===
        d.faces.length + d.obstacles.length,
    ),
  equipment: equipmentSchema,
  settings: settingsSchema,
  objective: z.enum(["fixed", "capacity", "budget", "energy", "payback"]),
  budget: z.number().min(0).max(1e10),
});
export function parseProject(input: unknown): Project {
  let v = input as Project;
  if ((input as { version: number })?.version === 1)
    v = {
      ...v,
      version: 2,
      design: { ...v.design, target: v.design.target || 1 },
      objective: v.design.target ? "fixed" : "capacity",
      budget: 20000,
      family: v.id,
    };
  const p = projectSchema.parse(v);
  return {
    ...p,
    design: {
      ...p.design,
      width: p.equipment.module.width,
      length: p.equipment.module.length,
    },
  };
}
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export function sample(mode: "house" | "factory" | "blank" = "house"): Project {
  const factory = mode === "factory",
    blank = mode === "blank",
    id = uid();
  const equipment = structuredClone(defaultEquipment);
  if (factory) {
    [equipment.inverter, equipment.inverters[1]] = [
      equipment.inverters[1],
      equipment.inverter,
    ];
    equipment.count = 6;
    equipment.gridV = 400;
  }
  return {
    id,
    version: 2,
    family: id,
    revision: 1,
    name: factory
      ? "Kota Bharu Factory"
      : blank
        ? "New rooftop"
        : "Kota Bharu House",
    scenario: "Base design",
    modified: now(),
    site: {
      name: "Kota Bharu, Kelantan",
      lat: 6.1254,
      lon: 102.2381,
      source: blank
        ? "Metric grid"
        : factory
          ? "Synthetic factory"
          : "Synthetic aerial",
      uncertainty: 0.1,
      verify: true,
    },
    design: {
      faces: blank
        ? []
        : [
            {
              id: "roof",
              name: "Roof 01",
              points: factory ? rect(0, 0, 86, 46) : rect(0, 0, 10, 7),
              plane: false,
              tilt: factory ? 0 : 15,
              azimuth: 180,
              setback: 0.4,
            },
          ],
      obstacles:
        factory || blank
          ? []
          : [
              {
                id: "tank",
                name: "Water tank",
                kind: "tank",
                height: 1.6,
                buffer: 0.25,
                points: rect(7.9, 0.85, 1.25, 1.25),
              },
            ],
      locked: [],
      width: equipment.module.width,
      length: equipment.module.length,
      target: factory ? 1000 : 8,
      orientation: "portrait",
      gap: 0.03,
      rowGap: 0.05,
      rackTilt: 0,
    },
    equipment,
    settings: settingsSchema.parse({}),
    objective: "fixed",
    budget: 20000,
  };
}
export const empty: Layout = {
  panels: [],
  usable: 0,
  horizontal: 0,
  surface: 0,
  issues: [],
  elapsed: 0,
};
export const kwp = (p: Project, l: Layout) =>
  (l.panels.length * p.equipment.module.wp) / 1000;
export const ac = (p: Project) => p.equipment.count * p.equipment.inverter.kw;
export function fork(p: Project, scenario?: string): Project {
  const id = uid();
  return {
    ...p,
    revision: 1,
    id,
    family: scenario ? p.family : id,
    name: scenario ? p.name : p.name.slice(0, 146) + " (copy)",
    scenario: scenario || p.scenario,
    modified: now(),
  };
}
const db = () =>
  openDB("helios-studio", 1, {
    upgrade(d) {
      d.createObjectStore("projects", { keyPath: "id" });
      d.createObjectStore("versions", { keyPath: ["id", "revision"] });
    },
  });
export function readValid(rows: unknown[]) {
  const items: Project[] = [];
  for (const row of rows) {
    try {
      items.push(parseProject(row));
    } catch {
      /* Preserve the original, including unsupported future records. */
    }
  }
  return {
    items: items.sort((a, b) => b.modified.localeCompare(a.modified)),
    skipped: rows.length - items.length,
  };
}
const opened = new Map<string, string>();
const token = (a: Project) => a.revision + "@" + a.modified;
export async function allProjects() {
  const result = readValid(await (await db()).getAll("projects"));
  for (const p of result.items) opened.set(p.id, token(p));
  return result;
}
export async function historyFor(id: string): Promise<Project[]> {
  return readValid(
    await (
      await db()
    ).getAll(
      "versions",
      IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]),
    ),
  ).items;
}
export async function save(p: Project) {
  const d = await db(),
    tx = d.transaction(["projects", "versions"], "readwrite");
  const versions = tx.objectStore("versions");
  const prior = await tx.objectStore("projects").get(p.id);
  if (
    prior &&
    (prior.revision >= p.revision || opened.get(prior.id) !== token(prior))
  ) {
    if (
      prior.revision === p.revision &&
      JSON.stringify(parseProject(prior)) === JSON.stringify(p)
    ) {
      await tx.done;
      localStorage.setItem("helios:last", p.id);
      return;
    }
    throw Error("Conflict");
  }
  await tx.objectStore("projects").put(p);
  await versions.put(p);
  const keys = await versions.getAllKeys(
    IDBKeyRange.bound([p.id, 0], [p.id, Number.MAX_SAFE_INTEGER]),
  );
  for (const key of keys.slice(0, -16)) await versions.delete(key);
  await tx.done;
  opened.set(p.id, token(p));
  localStorage.setItem("helios:last", p.id);
}
export function download(
  name: string,
  data: string | Uint8Array,
  type: string,
) {
  const url = URL.createObjectURL(
    new Blob([typeof data === "string" ? data : new Uint8Array(data)], {
      type,
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
