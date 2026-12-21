import { z } from "zod";
import { topic } from "../gateway/contract";
import { candidates, electrical } from "./electric/core";
import { finance } from "./sim/finance";
import { parseProject } from "./project";
import { tr } from "./ui";
import type { Simulation } from "./sim/core";
import type { Layout, Project } from "./model";

export type Topic = z.infer<typeof topic>;
export const labels: Record<Topic, [string, string]> = {
  geometry: ["Roof geometry", "Geometri bumbung"],
  layout: ["Panel layout", "Susun atur panel"],
  catalogue: ["Catalogue search", "Cari katalog"],
  inverter: ["Inverter matching", "Padanan penyongsang"],
  validation: ["Electrical checks", "Semakan elektrik"],
  simulation: ["Energy yield", "Hasil tenaga"],
  roi: ["Return on investment", "Pulangan pelaburan"],
  reports: ["Report readiness", "Kesediaan laporan"],
};
const n = z.number().nonnegative();
const query = z.strictObject({
  topic,
  bm: z.boolean(),
  filter: z
    .string()
    .trim()
    .max(80)
    .regex(/^[^<>\p{Cc}]*$/u)
    .default(""),
});
const count = z.int().min(0).max(20000);
const point = z.strictObject({ x: z.number(), y: z.number() });
const layoutInput = z.object({
  panels: z
    .array(
      z.strictObject({
        points: z.array(point).length(4),
        faceId: z.string().max(64),
        locked: z.boolean(),
      }),
    )
    .max(20000),
  horizontal: n,
  surface: n,
  usable: n,
  elapsed: n,
  issues: z.array(z.string().max(500)).max(500),
});
const simInput = z
  .object({
    annual: n,
    stc: n,
    year: z.int().min(1980).max(2100),
    dt: z.union([z.literal(0.25), z.literal(1)]),
    clipping: n,
    ac: z
      .custom<Float64Array | number[]>(
        (v) => v instanceof Float64Array || Array.isArray(v),
      )
      .refine(
        (a) =>
          a.length <= 35136 && a.every((x) => Number.isFinite(x) && x >= 0),
      ),
  })
  .refine(
    (s) =>
      s.ac.length * s.dt ===
      (new Date(Date.UTC(s.year, 1, 29)).getUTCMonth() === 1 ? 366 : 365) * 24,
  );
const action = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("auto") }),
  z.strictObject({
    kind: z.literal("quantity"),
    count: count.min(1).max(10000),
  }),
  z.strictObject({ kind: z.literal("hourly") }),
  z.strictObject({
    kind: z.literal("inverters"),
    count: count.min(1).max(500),
  }),
]);
const description = z.string().min(1).max(1200);
const advice = z.strictObject({
  summary: description,
  details: z.array(description).max(15),
  tab: z.int().min(1).max(6),
  change: z
    .strictObject({
      action,
      revision: z.int().nonnegative(),
      id: z.string().max(64),
      preview: description,
    })
    .optional(),
});
type Advice = z.infer<typeof advice>;
type Context = { project: Project; layout: Layout; sim?: Simulation };
/** Pure read tools use validated local snapshots, never network or model output. */
export function review(raw: z.input<typeof query>, context: Context): Advice {
  const { topic: tool, bm, filter } = query.parse(raw);
  const p = parseProject(context.project),
    l = layoutInput.parse(context.layout);
  if (l.panels.some((a) => !p.design.faces.some((f) => f.id === a.faceId)))
    throw Error("Stale layout");
  const e = p.equipment,
    d = p.design,
    s = p.settings,
    t = tr(bm);
  const k = l.panels.length,
    dc = (k * e.module.wp) / 1000;
  const ready = !!context.sim;
  const change = (proposal: z.input<typeof action>, preview: string) => ({
    id: p.id,
    revision: p.revision,
    action: proposal,
    preview,
  });
  const finish = (result: Advice) => advice.parse(result);
  if (tool === "catalogue") {
    const needle = filter.toLowerCase();
    const matches = [e.module, ...e.modules, e.inverter, ...e.inverters].filter(
      (x) =>
        (!e.supplierOnly || e.supplierOnly === x.supplier) &&
        [x.name, x.region, x.revision, x.supplier]
          .join(" ")
          .toLowerCase()
          .includes(needle),
    );
    return finish({
      tab: 6,
      summary: t(
        matches.length + " matching catalogue entries",
        matches.length + " rekod katalog sepadan",
      ),
      details: [
        e.supplierOnly
          ? t("Supplier lock", "Pembekal dikunci") + " · " + e.supplierOnly
          : t("All local suppliers", "Semua pembekal tempatan"),
        ...matches
          .slice(0, 10)
          .map((m) =>
            [
              m.name,
              "wp" in m ? m.wp + " Wp" : m.kw + " kW",
              m.revision,
              m.region,
              m.demo
                ? "Demo"
                : m.verified
                  ? t("Reviewed", "Disemak")
                  : t("Unverified", "Belum disahkan"),
            ].join(" · "),
          ),
      ],
    });
  }
  if (!d.faces.length)
    return finish({
      tab: 1,
      summary: t("Start with a roof face", "Mulakan dengan permukaan bumbung"),
      details: [
        t(
          "Check the scale of your plan, then trace a closed polygon.",
          "Semak skala pelan, kemudian lukis poligon tertutup.",
        ),
      ],
    });
  if (!ready)
    return finish({
      tab: 1,
      summary: t("Calculation pending", "Pengiraan belum selesai"),
      details: [
        t(
          "Wait for current results or check the design inputs.",
          "Tunggu hasil terkini atau semak input reka bentuk.",
        ),
      ],
    });
  if (tool === "geometry")
    return finish({
      tab: 1,
      summary:
        t("Usable roof", "Bumbung boleh guna") +
        " · " +
        l.usable.toFixed(2) +
        " m²",
      details: [
        t("Horizontal", "Mendatar") +
          " " +
          l.horizontal.toFixed(2) +
          " m² · " +
          t("Roof plane", "Satah bumbung") +
          " " +
          l.surface.toFixed(2) +
          " m²",
        t(
          "Setbacks and merged exclusions",
          "Jarak tepi dan gabungan halangan",
        ) +
          " · " +
          Math.max(0, l.surface - l.usable).toFixed(2) +
          " m²",
        t("Measurement uncertainty", "Ketidakpastian ukuran") +
          " ±" +
          p.site.uncertainty +
          " m",
        p.site.verify
          ? t(
              "Confirm dimensions and access on site before relying on this trace.",
              "Sahkan ukuran dan laluan di tapak sebelum menggunakan lakaran.",
            )
          : t(
              "Recheck the scale if your source plan changes.",
              "Semak skala semula jika pelan berubah.",
            ),
      ],
    });
  if (tool === "layout") {
    const fixed = p.objective === "fixed";
    const current =
      d.orientation === "portrait"
        ? t("Portrait", "Potret")
        : t("Landscape", "Landskap");
    return finish({
      tab: 1,
      summary:
        k +
        (fixed ? " / " + d.target : "") +
        " × " +
        e.module.wp +
        " Wp = " +
        dc.toFixed(2) +
        " kWp",
      details: [
        t(
          "Keep setbacks and service paths fixed. Optimisation preserves valid locks.",
          "Kekalkan jarak tepi dan laluan servis. Pengoptimuman mengekalkan kunci yang sah.",
        ),
        l.issues.length
          ? t(
              "Review layout conflicts before proceeding.",
              "Semak konflik susun atur dahulu.",
            )
          : t(
              "This is a feasible placement. Recheck strings after changes.",
              "Susun atur ini muat. Semak rentetan selepas perubahan.",
            ),
      ],
      change:
        d.orientation !== "auto"
          ? change(
              { kind: "auto" },
              current +
                " → Auto. " +
                t(
                  "Test portrait, landscape and mixed grids.",
                  "Uji grid potret, landskap dan campuran.",
                ),
            )
          : fixed && k > 0 && k < d.target
            ? change(
                { kind: "quantity", count: k },
                t("Requested modules", "Jumlah diminta") +
                  " " +
                  d.target +
                  " → " +
                  k,
              )
            : undefined,
    });
  }
  if (!k)
    return finish({
      tab: 1,
      summary: t("No panels placed", "Tiada panel dipasang"),
      details: [
        t(
          "Check clearances, dimensions and the selected objective.",
          "Semak ruang, ukuran dan objektif pilihan.",
        ),
      ],
    });
  if (tool === "simulation" || tool === "roi") {
    const energy = simInput.parse(context.sim);
    if (Math.abs(energy.stc - dc) > 1e-6) throw Error("Stale simulation");
    if (tool === "simulation")
      return finish({
        tab: 3,
        summary: energy.annual.toFixed(0) + " kWh / " + t("year", "tahun"),
        details: [
          s.yield.mode === "import"
            ? t(
                "Imported weather. Check the source and flagged intervals.",
                "Cuaca diimport. Semak sumber dan selang bertanda.",
              )
            : t(
                "Synthetic weather. Import site weather before relying on estimates.",
                "Cuaca sintetik. Import cuaca tapak sebelum menggunakan anggaran.",
              ),
          t("Clipping", "Pemotongan") +
            " · " +
            energy.clipping.toFixed(1) +
            " kWh",
        ],
        change:
          s.yield.mode === "quick"
            ? change(
                { kind: "hourly" },
                t(
                  "Quick → hourly synthetic weather",
                  "Cuaca sintetik ringkas → setiap jam",
                ),
              )
            : undefined,
      });
    const f = finance(p, l, context.sim!);
    return finish({
      tab: 4,
      summary:
        t("Illustrative payback", "Anggaran tempoh pulangan") +
        " · " +
        (f.payback == null
          ? "—"
          : f.payback.toFixed(1) + " " + t("years", "tahun")),
      details: [
        !f.complete
          ? t(
              "Complete equipment costs and check battery compatibility.",
              "Lengkapkan kos peralatan dan semak keserasian bateri.",
            )
          : f.savings <= 0
            ? t(
                "Net savings are not positive.",
                "Penjimatan bersih tidak positif.",
              )
            : t("First-year net savings", "Penjimatan bersih tahun pertama") +
              " · RM " +
              f.savings.toFixed(0),
        f.interval
          ? t(
              "Confirm the load source and effective tariff.",
              "Sahkan sumber beban dan tarikh tarif.",
            )
          : t(
              "Monthly totals do not determine daytime demand. Review sensitivity or import interval loads.",
              "Jumlah bulanan tidak menentukan permintaan siang. Semak kepekaan atau import beban selang masa.",
            ),
      ],
    });
  }
  const check = electrical(p, l, bm),
    issues = check.checks.filter((c) => c.status !== "PASS");
  if (tool === "inverter") {
    const best = candidates(
      { ...p, equipment: { ...e, inverters: [] } },
      l,
      bm,
    ).find((c) => c.inverter === e.inverter && c.result.status !== "FAIL");
    return finish({
      tab: 2,
      summary:
        e.count +
        " × " +
        e.inverter.name +
        " · DC/AC " +
        check.ratio.toFixed(3),
      details: [
        best
          ? t(
              "First non-failing count tested for this exact model",
              "Bilangan tanpa kegagalan pertama bagi model ini",
            ) +
            " · " +
            best.count +
            " (" +
            best.result.status +
            ")"
          : t(
              "No count tested for this model avoids a failed check.",
              "Semua bilangan diuji bagi model ini gagal semakan.",
            ),
        t(
          "Review tracker assignments, temperature limits and input currents. Unverified inputs still need evidence.",
          "Semak agihan MPPT, had suhu dan arus input. Input yang belum disahkan masih memerlukan bukti.",
        ),
      ],
      change:
        best && check.status === "FAIL" && best.count !== e.count
          ? change(
              { kind: "inverters", count: best.count },
              e.inverter.name + " · " + e.count + " → " + best.count,
            )
          : undefined,
    });
  }
  if (tool === "validation")
    return finish({
      tab: 2,
      summary:
        check.status +
        " · " +
        issues.length +
        " " +
        t("checks to review", "semakan diperlukan"),
      details: issues
        .slice(0, 5)
        .map((c) => c.status + " · " + c.name + " · " + c.action),
    });
  return finish({
    tab: 5,
    summary: t("Preliminary review", "Semakan awal"),
    details: [
      t("Electrical checks to review", "Semakan elektrik") +
        " · " +
        issues.length,
      t("Layout issues", "Isu susun atur") + " · " + l.issues.length,
      t(
        "Confirm source data and obtain professional review. Keep private project files separate from customer reports.",
        "Sahkan sumber dan dapatkan semakan profesional. Asingkan fail projek peribadi daripada laporan pelanggan.",
      ),
    ],
  });
}

/** Only the current local recommendation can be applied. No model text reaches this path. */
export function accept(
  raw: z.input<typeof query>,
  context: Context,
  offered: NonNullable<Advice["change"]>,
): Partial<Project> {
  const current = review(raw, context).change;
  if (!advice.shape.change.unwrap().safeParse(offered).success)
    throw Error("Invalid proposal");
  if (
    !current ||
    current.id !== offered.id ||
    current.revision !== offered.revision ||
    current.preview !== offered.preview ||
    JSON.stringify(current.action) !== JSON.stringify(offered.action)
  )
    throw Error("Stale proposal");
  const a = current.action,
    p = context.project;
  switch (a.kind) {
    case "auto":
      return { design: { ...p.design, orientation: "auto" } };
    case "quantity":
      return { design: { ...p.design, target: a.count } };
    case "hourly":
      return {
        settings: {
          ...p.settings,
          yield: { ...p.settings.yield, mode: "hourly" },
        },
      };
    case "inverters":
      return { equipment: { ...p.equipment, count: a.count } };
  }
}
