import { readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";
import { initSync } from "../../src/wasm/helios.js";
import { initialize, layout, validatePolygon } from "../../src/geometry";
import type { LayoutInput } from "../../src/model";

function fixture(id: "house" | "factory"): LayoutInput {
  return JSON.parse(readFileSync("engine/fixtures/" + id + ".json", "utf8"));
}

beforeAll(async () => {
  initSync({ module: new Uint8Array(readFileSync("src/wasm/helios_bg.wasm")) });
  await initialize();
});

test("full wasm layout for house and factory with typed coordinates", () => {
  for (const id of ["house", "factory"] as const) {
    const input = fixture(id);
    const result = layout(input);
    expect(result.panels.length).toEqual(input.target);
    expect(result.regions?.[0]?.faceId).toEqual(input.faces[0].id);
    expect(result.issues).toEqual([]);
    expect(result.elapsed).toBeGreaterThanOrEqual(0);
    for (const panel of result.panels) {
      expect(validatePolygon(panel.points)).toBe(true);
    }
  }
});
test("move tank over a locked panel, recalculate then restore", () => {
  const house = fixture("house");
  const first = layout(house);
  const design = structuredClone(house);
  design.locked = [{ ...first.panels[0], locked: true }];
  expect(layout(design).panels[0].locked).toBe(true);
  design.obstacles[0].points = first.panels[0].points;
  const blocked = layout(design);
  expect(blocked.issues.some((i) => i.includes("conflicting"))).toBe(true);
  expect(blocked.rejected?.obstruction).toBeGreaterThan(0);
  expect(blocked.panels.some((p) => p.locked)).toBe(false);
  expect(layout(house).panels).toEqual(first.panels);
});
test("interactive polygon guard rejects crossings, duplicates, reversals and non-finite points", () => {
  const [a, b, c, d] = fixture("house").faces[0].points;
  expect(validatePolygon([a, b, c, d])).toBe(true);
  for (const invalid of [
    [a, b, d, c],
    [a, b, c, c, d],
    [a, b, a, c, d],
    [a, b, d, a],
    [a, b, { x: Infinity, y: 32 }],
    [a, b],
  ]) {
    expect(validatePolygon(invalid)).toBe(false);
  }
});
test("Wasm rejects malformed arrays and unphysical inputs independently of UI", () => {
  const house = fixture("house");
  expect(() => layout({ ...house, width: 0 })).toThrow();
  expect(() =>
    layout({ ...house, faces: [{ ...house.faces[0], points: [] }] }),
  ).toThrow();
});
