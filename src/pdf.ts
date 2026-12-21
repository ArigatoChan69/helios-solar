import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { electrical } from "./electric/core";
import type { Project, Layout, Point } from "./model";
import { kwp, ac, dist } from "./project";
import { finance, type Simulation } from "./sim/core";
import { tr, bounds } from "./ui";
const blue = rgb(0.09, 0.15, 0.22),
  ink = rgb(0.19, 0.27, 0.35),
  orange = rgb(0.99, 0.48, 0.14),
  light = rgb(0.91, 0.94, 0.96),
  white = rgb(1, 1, 1);
const fixed = (n: number, d = 2) =>
  n.toLocaleString("en-GB", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
const clean = (s: string) =>
  s
    .replaceAll("≤", "<=")
    .replaceAll("≥", ">=")
    .replaceAll("→", "->")
    .replaceAll("−", "-")
    .replaceAll("β", "beta")
    .replaceAll("γ", "gamma")
    .replaceAll("Ω", "ohm")
    .replaceAll("Δ", "delta")
    .replaceAll("√", "sqrt")
    .replaceAll("—", "-")
    .replace(/[^ -~\u00a0-\u00ff]/g, "?");
export function customerData(p: Project, l: Layout, sim: Simulation) {
  const fin = finance(p, l, sim),
    { module: m, inverter: i } = p.equipment;
  const demo = m.demo && i.demo && p.settings.tariff.source === "HELIOS demo";
  const ready =
    !m.demo &&
    !i.demo &&
    p.settings.tariff.source !== "HELIOS demo" &&
    p.settings.tariff.scheme !== "Example TOU" &&
    m.verified &&
    i.verified &&
    p.settings.tariff.verified &&
    p.settings.yield.mode === "import" &&
    p.settings.yield.weather?.verified &&
    !p.site.verify &&
    !["Synthetic aerial", "Synthetic factory"].includes(p.site.source) &&
    !l.issues.length &&
    fin.interval &&
    p.settings.load.series?.verified &&
    electrical(p, l).status === "PASS";
  const enabled = (demo || ready) && fin.complete && l.panels.length > 0;
  return {
    module: m.name,
    inverter: i.name,
    total: enabled ? fin.price : null,
    savings: enabled ? fin.savings : null,
    payback: enabled ? fin.payback : null,
    demo,
  };
}
export async function makePdf(
  p: Project,
  l: Layout,
  sim: Simulation,
  kind: number,
  bm: boolean,
) {
  const t = tr(bm),
    doc = await PDFDocument.create(),
    regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const title = [
    t("Solar proposal", "Cadangan solar"),
    t("System quotation", "Sebut harga sistem"),
    t("Technical calculations", "Pengiraan teknikal"),
    t("Roof layout", "Pelan bumbung"),
  ][kind];
  doc.setTitle("HELIOS | " + title);
  doc.setAuthor("HELIOS by Marzuki");
  const r = electrical(p, l, bm),
    c = customerData(p, l, sim),
    m = p.equipment.module,
    i = p.equipment.inverter;
  let page: PDFPage,
    y = 0;
  const box = (x: number, top: number, w: number, h: number, color = light) =>
    page.drawRectangle({ x, y: 842 - top - h, width: w, height: h, color });
  const line = (
    x: number,
    top: number,
    x1: number,
    top1: number,
    color = light,
    width = 1,
  ) =>
    page.drawLine({
      start: { x, y: 842 - top },
      end: { x: x1, y: 842 - top1 },
      color,
      thickness: width,
    });
  const put = (
    s: string,
    x: number,
    top: number,
    size = 10,
    strong = false,
    color = ink,
  ) =>
    page.drawText(clean(s), {
      x,
      y: 842 - top,
      size,
      font: strong ? bold : regular,
      color,
    });
  function next() {
    page = doc.addPage([595, 842]);
    box(0, 0, 595, 57, blue);
    box(0, 57, 595, 3, orange);
    put("HELIOS", 36, 36, 20, true, white);
    put("BY MARZUKI", 124, 36, 8, true, orange);
    put(
      t("PRELIMINARY", "AWAL") +
        "    /    R" +
        p.revision +
        "    /    " +
        p.modified.slice(0, 10),
      370,
      34,
      10,
      true,
      white,
    );
    put(title, 36, 99, 23, true, blue);
    line(36, 788, 559, 788);
    put(
      t(
        "Design study only. Professional review required before installation.",
        "Kajian reka bentuk sahaja. Semakan profesional diperlukan sebelum pemasangan.",
      ),
      36,
      808,
      9,
    );
    put(String(doc.getPageCount()).padStart(2, "0"), 539, 808, 10, true);
    y = 122;
  }
  const ensure = (n: number) => {
    if (y + n > 774) next();
  };
  function text(s: string, strong = false) {
    const font = strong ? bold : regular;
    let row = "";
    for (const w of clean(s).match(/\S{1,65}/g) ?? []) {
      if (font.widthOfTextAtSize(row + " " + w, 10) > 514) {
        ensure(15);
        put(row, 36, y, 10, strong);
        y += 15;
        row = "";
      }
      row += (row ? " " : "") + w;
    }
    ensure(17);
    put(row, 36, y, 10, strong);
    y += 17;
  }
  function heading(s: string) {
    ensure(54);
    y += 10;
    put(s, 36, y, 13, true, blue);
    y += 20;
  }
  function pair(a: string, b: string) {
    ensure(23);
    put(a, 36, y);
    put(b, 555 - bold.widthOfTextAtSize(clean(b), 10), y, 10, true);
    y += 7;
    line(36, y, 559, y);
    y += 16;
  }
  const warning = () => {
    heading(t("Open checks", "Semakan belum selesai"));
    if (p.site.verify)
      text(
        t(
          "Confirm site dimensions and north on site.",
          "Sahkan dimensi dan utara di tapak.",
        ),
      );
    for (const issue of l.issues) text(issue);
    for (const item of r.checks.filter((x) => x.status !== "PASS"))
      text(item.status + "   /   " + item.name);
    text(
      t(
        "Require competent review for electrical protection, structure, fire access and grid connection. No installation approval is implied.",
        "Perlindungan elektrik, struktur, akses kebakaran dan sambungan grid memerlukan semakan profesional. Bukan kelulusan pemasangan.",
      ),
    );
  };
  function drawing() {
    ensure(336);
    const pts = [...p.design.faces, ...p.design.obstacles].flatMap(
      (o) => o.points,
    );
    const b = bounds(pts),
      s = Math.min(430 / b.w, 222 / b.h);
    const x = (q: Point) => 297 + (q.x - b.cx) * s,
      v = (q: Point) => y + 142 + (q.y - b.cy) * s;
    box(36, y, 523, 287, rgb(0.964, 0.971, 0.98));
    const shape = (pts: Point[], color = blue, fill = false, closed = true) => {
      if (fill) {
        const path =
          pts.map((q, j) => (j ? "L" : "M") + x(q) + " " + v(q)).join(" ") +
          " Z";
        page.drawSvgPath(path, {
          x: 0,
          y: 842,
          color,
          borderColor: white,
          borderWidth: 0.4,
        });
      } else
        pts.forEach((q, j) => {
          const a = pts[(j + 1) % pts.length];
          if (closed || j < pts.length - 1)
            line(x(q), v(q), x(a), v(a), color, 1.3);
        });
    };
    p.design.faces.forEach((f) => shape(f.points));
    for (const panel of l.panels)
      shape(panel.points, rgb(0.13, 0.3, 0.53), true);
    for (const o of p.design.obstacles)
      shape(
        o.points,
        orange,
        false,
        !["ridge", "cable", "path"].includes(o.kind),
      );
    put("N", 535, y + 21, 9, true);
    line(538, y + 27, 538, y + 51, ink);
    line(538, y + 27, 533, y + 36, ink);
    line(538, y + 27, 543, y + 36, ink);
    put(fixed(b.w) + " m", 270, y + 22, 10, true);
    put(fixed(b.h) + " m", 42, y + 144, 8, true);
    const metre = 10 ** Math.floor(Math.log10(85 / s));
    line(52, y + 268, 52 + metre * s, y + 268, blue, 2);
    put(metre + " m", 58 + metre * s, y + 271, 9);
    put(
      t(
        "Blue / PV     Orange / exclusions and routes",
        "Biru / PV     Jingga / halangan dan laluan",
      ),
      325,
      y + 271,
      9,
      true,
    );
    y += 306;
    text(
      t(
        "Drawing extents in metres. Dimensions follow each source plane.",
        "Had lukisan dalam meter. Dimensi mengikut satah sumber.",
      ),
    );
  }
  next();
  const count = l.panels.length;
  box(36, y, 523, 62);
  [
    count + " PV",
    fixed(kwp(p, l)) + " kWp",
    fixed(ac(p)) + " kW",
    fixed(sim.annual, 0) + " kWh",
  ].forEach((s, j) => {
    put(s, 48 + 128 * j, y + 27, s.length > 13 ? 11 : 14, true, blue);
    put(
      [
        t("Modules", "Modul"),
        "DC / STC",
        "AC",
        t("Annual estimate", "Anggaran setahun"),
      ][j],
      48 + 128 * j,
      y + 45,
      9,
    );
  });
  y += 86;
  text(
    count +
      " × " +
      c.module +
      "   /   " +
      m.wp +
      " Wp   /   " +
      m.width +
      " × " +
      m.length +
      " m   /   " +
      m.revision,
    true,
  );
  text(
    p.equipment.count +
      " × " +
      c.inverter +
      "   /   " +
      i.kw +
      " kW AC   /   " +
      i.revision,
    true,
  );
  if (p.settings.battery.enabled)
    text(
      p.settings.battery.model +
        "   /   " +
        p.settings.battery.capacity +
        " kWh",
    );
  if (kind === 0 || kind === 3) drawing();
  if (kind <= 1) {
    heading(
      c.demo
        ? t("Illustrative amounts only", "Amaun contoh sahaja")
        : t("Commercial estimate", "Anggaran komersial"),
    );
    if (c.total === null)
      text(
        t(
          "Prices and savings withheld pending verified equipment, site, interval load, tariff, weather and technical review.",
          "Harga dan penjimatan memerlukan pengesahan peralatan, tapak, beban, tarif, cuaca dan semakan teknikal.",
        ),
      );
    else {
      if (kind === 1)
        text(
          t(
            "Scope includes modules, inverter, mounting, cabling, labour, logistics and battery where specified. Taxes and permitting require separate confirmation.",
            "Skop merangkumi modul, penyongsang, pelekap, kabel, buruh, logistik dan bateri jika dinyatakan. Sahkan cukai dan permit berasingan.",
          ),
        );
      pair(t("System total", "Jumlah sistem"), "RM " + fixed(c.total));
      if (kind === 0 && c.savings !== null) {
        pair(
          t("First-year net savings", "Penjimatan bersih tahun pertama"),
          "RM " + fixed(c.savings),
        );
        pair(
          t("Simple payback", "Tempoh pulangan"),
          c.payback ? fixed(c.payback) + " " + t("years", "tahun") : "-",
        );
      }
    }
    text(
      t("Tariff", "Tarif") +
        " · " +
        p.settings.tariff.scheme +
        " · " +
        p.settings.tariff.revision +
        " · " +
        p.settings.tariff.effective,
    );
  }
  if (kind === 2) {
    heading(t("Design checks", "Semakan reka bentuk"));
    pair(
      "Pdc = " + count + " × " + m.wp + " Wp / 1000",
      fixed(kwp(p, l), 3) + " kWp",
    );
    pair("DC / AC", fixed(r.ratio, 4));
    pair(
      t("Peak string Voc", "Voc maksimum"),
      r.peakVoc == null ? "?" : fixed(r.peakVoc) + " V",
    );
    pair("PR = Yf / Yr", sim.pr == null ? "-" : fixed(sim.pr * 100) + " %");
    pair("Eac = sum(Pac × dt)", fixed(sim.annual) + " kWh");
    text(
      "Pdc = Pstc × Geff/1000 × [1 + gamma × (Tcell - 25)]. NOCT / isotropic POA. Asia/Kuala_Lumpur.",
    );
    text(
      t("Design basis", "Asas reka bentuk") +
        " · " +
        p.equipment.designSource +
        " · " +
        m.source +
        " · " +
        i.source,
    );
    for (const item of r.checks) {
      ensure(60);
      text(item.status + "   /   " + item.name, true);
      text(item.detail);
      text(item.source + " · " + item.action);
      y += 5;
    }
    for (const string of r.strings) text(string);
  }
  if (kind === 3 || kind === 2) {
    heading(t("Geometry and clearances", "Geometri dan kelegaan"));
    pair(
      t("Horizontal / surface / usable", "Mendatar / permukaan / guna"),
      [l.horizontal, l.surface, l.usable].map((x) => fixed(x)).join(" / ") +
        " m²",
    );
    for (const face of p.design.faces) {
      text(
        face.name +
          " · " +
          face.tilt +
          "° / " +
          face.azimuth +
          "° · " +
          t("edge setback", "jarak tepi") +
          " " +
          face.setback +
          " m · " +
          (face.plane
            ? t("roof plane", "satah bumbung")
            : t("horizontal", "mendatar")),
      );
      text(
        t("Edges", "Sisi") +
          " (m) · " +
          face.points
            .map((q, j) =>
              fixed(dist(q, face.points[(j + 1) % face.points.length])),
            )
            .join(" / "),
      );
    }
    for (const o of p.design.obstacles)
      text(
        o.name +
          " · " +
          o.height +
          " m · " +
          t("buffer", "penampan") +
          " " +
          o.buffer +
          " m",
      );
  }
  heading(t("Basis and limitations", "Asas dan had"));
  text(
    (p.settings.yield.mode === "import"
      ? kind < 2
        ? t("Imported weather", "Cuaca diimport")
        : (p.settings.yield.weather?.source ?? "CSV")
      : t("Synthetic weather", "Cuaca sintetik")) +
      " · " +
      sim.year +
      " · " +
      sim.dt +
      " h · " +
      p.site.source +
      " ± " +
      p.site.uncertainty +
      " m",
  );
  if (i.demo || m.demo)
    text(
      t(
        "Fictional equipment. Estimated energy is not a production guarantee.",
        "Peralatan rekaan. Anggaran tenaga bukan jaminan pengeluaran.",
      ),
    );
  warning();
  return doc.save();
}
