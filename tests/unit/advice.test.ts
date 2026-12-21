import { describe, expect, test } from "vitest";
import { initSync } from "../../src/wasm/helios.js";
import { readFileSync } from "node:fs";
import { sample } from "../../src/project";
import { layout as calculate } from "../../src/geometry";
import { simulate } from "../../src/sim/core";
import { review, accept, labels, type Topic } from "../../src/advice";
import { answer, request } from "../../gateway/contract";

initSync({ module: new Uint8Array(readFileSync("src/wasm/helios_bg.wasm")) });
const project = sample(),
  layout = calculate(project.design),
  sim = simulate(project, layout);
const context = { project, layout, sim };
describe("deterministic tools", () => {
  test("local results for all topics and both languages", () => {
    for (const topic of Object.keys(labels) as Topic[])
      for (const bm of [true, false]) {
        const r = review({ topic, bm }, context);
        expect(r.summary.length).toBeGreaterThan(0);
        expect(r.tab).toBeGreaterThan(0);
      }
    expect(review({ topic: "layout", bm: false }, context).summary).toContain(
      "4.96 kWp",
    );
  });
  test("preview is pure, explicitly accepting yields a minimal patch", () => {
    const q = { topic: "layout", bm: false } as const;
    const snapshot = structuredClone(context);
    const offer = review(q, context).change!;
    expect(context).toEqual(snapshot);
    expect(accept(q, context, offer)).toEqual({
      design: { ...project.design, orientation: "auto" },
    });
    expect(() =>
      accept(q, context, { ...offer, revision: offer.revision + 1 }),
    ).toThrow();
    expect(() =>
      accept(q, context, { ...offer, action: { kind: "quantity", count: 15 } }),
    ).toThrow();
    expect(review(q, { project, layout }).change).toBeUndefined();
  });
  test("supplier-only search, stale data and unsafe filter", () => {
    const p = structuredClone(project);
    p.equipment.supplierOnly = p.equipment.module.supplier;
    p.equipment.modules[0].supplier = "Different";
    const q = { topic: "catalogue", bm: false } as const;
    expect(
      review({ ...q, filter: "Different" }, { ...context, project: p }).summary,
    ).toMatch(/^0 /);
    expect(() => review({ ...q, filter: "<script>" }, context)).toThrow();
    expect(() =>
      review(
        { topic: "roi", bm: false },
        { ...context, sim: { ...sim, stc: 50 } },
      ),
    ).toThrow();
    expect(() =>
      review(q, { ...context, layout: { ...layout, surface: Infinity } }),
    ).toThrow();
  });
  test("no project data, instructions or executable model output in gateway protocol", () => {
    const valid = {
      op: "explain",
      topic: "layout",
      language: "ms",
      consent: true,
      provider: "deepseek",
    };
    expect(request.parse(valid)).toEqual(valid);
    expect(() => request.parse({ ...valid, project })).toThrow();
    expect(() => request.parse({ ...valid, consent: false })).toThrow();
    expect(() =>
      request.parse({ ...valid, topic: "draft report for address" }),
    ).toThrow();
    expect(() =>
      answer.parse({ text: "ok", action: { kind: "auto" } }),
    ).toThrow();
    expect(() => answer.parse({ text: "<img>" })).toThrow();
  });
});
