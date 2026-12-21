import { strToU8, zipSync } from "fflate";
import type { Project, Layout, Point } from "../model";
import { electrical, type Electrical } from "./core";

type Cell = number | string;
const xml = (value: string) =>
  value
    .replace(/[\u0000-\u001f\ufffe\uffff]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
const local = (bm: boolean) => (en: string, my: string) => (bm ? my : en);
const fixed = (n: number, d = 3) => String(Number(n.toFixed(d)));
function metadata(p: Project, l: Layout, r: Electrical, bm: boolean) {
  const t = local(bm);
  const { module: m, inverter: i } = p.equipment;
  const warnings = [
    ...l.issues,
    ...r.checks
      .filter((c) => c.status !== "PASS")
      .map((c) => c.status + " · " + c.name),
  ];
  if (p.site.verify)
    warnings.push(
      t("Verify roof dimensions on site", "Sahkan dimensi bumbung di tapak"),
    );
  return {
    title:
      "HELIOS · " +
      t("PRELIMINARY", "AWAL") +
      " · R" +
      p.revision +
      " · " +
      p.modified.slice(0, 10),
    source: [
      m.source + " (" + m.revision + ")",
      i.source + " (" + i.revision + ")",
      p.equipment.designSource,
      p.site.source,
    ].join(" / "),
    warnings,
    review: t(
      "Competent professional review required for structure, fire access, protection and grid connection.",
      "Semakan profesional kompeten diperlukan bagi struktur, akses kebakaran, perlindungan dan sambungan grid.",
    ),
  };
}
function scheduleRows(
  p: Project,
  l: Layout,
  r: Electrical,
  bm: boolean,
): Cell[][] {
  const t = local(bm);
  const { module: m, inverter: i } = p.equipment;
  const header = [
    t("Inverter", "Penyongsang"),
    "MPPT",
    "Input",
    t("Face", "Muka"),
    t("Series", "Siri"),
    t("Panel IDs", "ID panel"),
    "Wp",
    "Voc STC (V)",
    "Vmp STC (V)",
    "Imp STC (A)",
    "PV",
    t("Model", "Model"),
  ];
  const assigned = new Set<number>();
  const rows = r.allocation.flatMap((a) =>
    Array.from({ length: a.parallel }, (_, j) => {
      const face = p.design.faces.find((x) => x.id === a.faceId);
      const ids = a.panels.slice(j * a.series, (j + 1) * a.series);
      ids.forEach((x) => assigned.add(x));
      return [
        a.unit,
        a.tracker,
        j + 1,
        face?.name ?? a.faceId,
        a.series,
        ids.map((x) => "P" + (x + 1)).join(" "),
        a.series * m.wp,
        m.voc == null ? "?" : a.series * m.voc,
        m.vmp == null ? "?" : a.series * m.vmp,
        m.imp ?? "?",
        m.name,
        i.name,
      ];
    }),
  );
  const extra = l.panels.flatMap((_, j) =>
    assigned.has(j) ? [] : ["P" + (j + 1)],
  );
  for (let j = 0; j < extra.length; j += 100)
    rows.push([
      t("UNASSIGNED", "BELUM DIAGIHKAN"),
      "",
      "",
      "",
      "",
      extra.slice(j, j + 100).join(" "),
      "",
      "",
      "",
      "",
      m.name,
      i.name,
    ]);
  if (!rows.length)
    rows.push([
      t("NO ARRAY", "TIADA TATASUSUNAN"),
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      m.name,
      i.name,
    ]);
  return [header, ...rows];
}
function safeCsv(value: Cell) {
  const x = String(value)
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .trim();
  return '"' + (/^[=+@-]/.test(x) ? "'" : "") + x.replace(/"/g, '""') + '"';
}
export function schedule(p: Project, l: Layout, bm: boolean) {
  const t = local(bm),
    r = electrical(p, l, bm),
    meta = metadata(p, l, r, bm);
  const [header, ...rows] = scheduleRows(p, l, r, bm);
  const warnings = meta.warnings.join(" | ");
  const labels = [
    ...header,
    t("Revision", "Semakan"),
    t("Source", "Sumber"),
    t("Review", "Semakan teknikal"),
    t("Warnings", "Amaran"),
  ];
  const body = rows.map((row, j) => [
    ...row,
    meta.title,
    j ? "" : meta.source,
    j ? "" : meta.review,
    j ? "" : warnings,
  ]);
  return (
    "\uFEFF" +
    [labels, ...body].map((row) => row.map(safeCsv).join(",")).join("\r\n") +
    "\r\n"
  );
}

const mainNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationNS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageNS =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const wrap = (x: string) =>
  strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + x);
function worksheet(rows: Cell[][], widths: number[]) {
  const cols = widths
    .map(
      (width, j) =>
        '<col min="' +
        (j + 1) +
        '" max="' +
        (j + 1) +
        '" width="' +
        width +
        '" customWidth="1"/>',
    )
    .join("");
  const data = rows.map((row, r) => {
    const lines = Math.max(
      ...row.map((v, j) => Math.ceil(String(v).length / (widths[j] * 0.85))),
    );
    const cells = row.map((v, j) => {
      const label = String.fromCharCode(65 + j) + (r + 1);
      const base = '<c r="' + label + '" s="' + (r ? 2 : 1);
      return typeof v === "number"
        ? base + '"><v>' + v + "</v></c>"
        : base + '" t="inlineStr"><is><t>' + xml(v) + "</t></is></c>";
    });
    return (
      '<row r="' +
      (r + 1) +
      '" ht="' +
      Math.min(405, Math.max(23, 16 * lines + 6)) +
      '" customHeight="1">' +
      cells.join("") +
      "</row>"
    );
  });
  return wrap(
    '<worksheet xmlns="' +
      mainNS +
      '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
      cols +
      "</cols><sheetData>" +
      data.join("") +
      '</sheetData><autoFilter ref="A1:' +
      String.fromCharCode(64 + widths.length) +
      rows.length +
      '"/></worksheet>',
  );
}
function workbook(
  sheets: { name: string; rows: Cell[][]; widths: number[] }[],
) {
  const files: Record<string, Uint8Array> = {};
  const override = (path: string, type: string) =>
    '<Override PartName="/xl/' +
    path +
    '.xml" ContentType="' +
    mime +
    type +
    '+xml"/>';
  const rel = (id: number, type: string, target: string) =>
    '<Relationship Id="rId' +
    id +
    '" Type="' +
    relationNS +
    "/" +
    type +
    '" Target="' +
    target +
    '.xml"/>';
  const refs = sheets.map(({ name, rows, widths }, i) => {
    const n = i + 1,
      path = "worksheets/sheet" + n;
    files["xl/" + path + ".xml"] = worksheet(rows, widths);
    return {
      override: override(path, "worksheet"),
      link: rel(n, "worksheet", path),
      sheet:
        '<sheet name="' + name + '" sheetId="' + n + '" r:id="rId' + n + '"/>',
    };
  });
  files["[Content_Types].xml"] = wrap(
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      override("workbook", "sheet.main") +
      override("styles", "styles") +
      refs.map((s) => s.override).join("") +
      "</Types>",
  );
  const rels = (s: string) =>
    wrap('<Relationships xmlns="' + packageNS + '">' + s + "</Relationships>");
  files["_rels/.rels"] = rels(rel(1, "officeDocument", "xl/workbook"));
  files["xl/workbook.xml"] = wrap(
    '<workbook xmlns="' +
      mainNS +
      '" xmlns:r="' +
      relationNS +
      '"><sheets>' +
      refs.map((s) => s.sheet).join("") +
      "</sheets></workbook>",
  );
  files["xl/_rels/workbook.xml.rels"] = rels(
    refs.map((s) => s.link).join("") + rel(refs.length + 1, "styles", "styles"),
  );
  files["xl/styles.xml"] = wrap(
    '<styleSheet xmlns="' +
      mainNS +
      '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1C3C5C"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  );
  return zipSync(files, { level: 6 });
}
export function bom(p: Project, l: Layout, bm: boolean): Uint8Array {
  const t = local(bm),
    r = electrical(p, l, bm),
    meta = metadata(p, l, r, bm);
  const e = p.equipment,
    m = e.module,
    i = e.inverter,
    b = p.settings.battery;
  const rows: Cell[][] = [
    [
      meta.title,
      t("Model or specification", "Model atau spesifikasi"),
      t("Quantity", "Kuantiti"),
      t("Unit", "Unit"),
      t("Source / assumption", "Sumber / andaian"),
    ],
    [
      t("PV module", "Modul PV"),
      m.name + " · " + m.wp + " Wp · " + m.width + " × " + m.length + " m",
      l.panels.length,
      "ea",
      m.source + " · " + m.revision,
    ],
    [
      t("Inverter", "Penyongsang"),
      i.name + " · " + i.kw + " kW · " + (i.phase ?? "?") + "φ",
      e.count,
      "ea",
      i.source + " · " + i.revision,
    ],
    [
      t("DC copper conductor", "Konduktor kuprum DC"),
      e.dcSize + " mm²",
      2 * e.dcLength * r.strings.length,
      "m",
      "2 × " +
        e.dcLength +
        " m × " +
        r.strings.length +
        " " +
        t("assigned strings", "rentetan diagih"),
    ],
    [
      t("AC cable run", "Laluan kabel AC"),
      e.acSize + " mm²",
      e.acLength * e.count,
      "m",
      e.acLength +
        " m × " +
        e.count +
        " INV · " +
        t("confirm cores", "sahkan teras"),
    ],
    [
      t("Mounting positions", "Kedudukan pemasangan"),
      t("Subject to structural review", "Tertakluk pada semakan struktur"),
      l.panels.length,
      "ea",
      p.site.source,
    ],
    [
      t("Protection and isolation", "Perlindungan dan pengasingan"),
      t("Pending coordination study", "Menunggu kajian koordinasi"),
      "?",
      t("set", "set"),
      meta.review,
    ],
  ];
  if (b.enabled)
    rows.push([
      t("Battery", "Bateri"),
      b.model + " · " + b.capacity + " kWh",
      1,
      t("bank", "bank"),
      t("Confirm compatibility", "Sahkan keserasian"),
    ]);
  const audit: Cell[][] = [
    [
      t("Review", "Semakan"),
      "Status",
      t("Calculation", "Pengiraan"),
      t("Reference", "Rujukan"),
      t("Action", "Tindakan"),
    ],
    [
      meta.title,
      r.status,
      fixed(r.dc) + " kWp / " + fixed(r.ac) + " kW",
      meta.source,
      meta.review,
    ],
    ...meta.warnings.map((w) => [
      t("Open item", "Perkara terbuka"),
      "!",
      w,
      "",
      "",
    ]),
    ...r.checks.map((c) => [
      c.name,
      c.status,
      c.detail,
      c.source,
      c.status === "PASS" ? "" : c.action,
    ]),
  ];
  return workbook([
    { name: "BOM", rows, widths: [38, 44, 14, 12, 55] },
    {
      name: t("Strings", "Rentetan"),
      rows: scheduleRows(p, l, r, bm),
      widths: [20, 10, 10, 18, 10, 52, 12, 15, 15, 15, 22, 22],
    },
    { name: t("Review", "Semakan"), rows: audit, widths: [36, 16, 54, 48, 50] },
  ]);
}
function wrapText(s: string, width: number) {
  const lines: string[] = [];
  while (s.length > width) {
    const k = s.lastIndexOf(" ", width);
    const cut = k >= Math.floor(width / 2) ? k : width;
    lines.push(s.slice(0, cut));
    s = s.slice(cut).trimStart();
  }
  if (s) lines.push(s);
  return lines;
}
export function singleLine(p: Project, l: Layout, bm: boolean): string {
  const t = local(bm),
    r = electrical(p, l, bm),
    meta = metadata(p, l, r, bm),
    e = p.equipment,
    i = e.inverter,
    b = p.settings.battery;
  const svg: string[] = [];
  const text = (
    x: number,
    y: number,
    s: string,
    size = 15,
    color = "#203c50",
    weight = 400,
  ) => {
    svg.push(
      '<text x="' +
        x +
        '" y="' +
        y +
        '" font-size="' +
        size +
        '" font-weight="' +
        weight +
        '" fill="' +
        color +
        '">' +
        xml(s) +
        "</text>",
    );
  };
  const line = (path: string) =>
    svg.push(
      '<path d="' +
        path +
        '" stroke="#204d74" stroke-width="2.5" fill="none"/>',
    );
  const box = (x: number, y: number, w: number, h: number) =>
    svg.push(
      '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        w +
        '" height="' +
        h +
        '" rx="6" fill="#edf4fb" stroke="#426684"/>',
    );
  text(36, 44, meta.title, 17, "#a84806", 700);
  text(
    36,
    84,
    t("PV single-line diagram", "Rajah satu garis PV"),
    29,
    "#152935",
    700,
  );
  text(
    735,
    82,
    fixed(r.dc) + " kWp / " + fixed(r.ac) + " kW AC",
    18,
    "#173e69",
    700,
  );
  let y = 118;
  function note(s: string, color = "#203c50") {
    for (const row of wrapText(s, 99)) {
      text(36, y, row, 15, color);
      y += 23;
    }
  }
  note(
    "PV · " +
      e.module.name +
      " · " +
      l.panels.length +
      " × " +
      e.module.wp +
      " Wp   /   INV · " +
      e.count +
      " × " +
      i.name +
      " · " +
      i.kw +
      " kW",
  );
  note(
    "DC · " +
      e.dcSize +
      " mm² Cu · 2 × " +
      e.dcLength +
      " m   /   AC · " +
      e.acSize +
      " mm² Cu · " +
      e.acLength +
      " m · " +
      (i.phase ?? "?") +
      "φ · " +
      (e.gridV ?? "?") +
      " V",
  );
  note(
    t(
      "Concept only. DC and AC isolation, protection and earthing require detailed design.",
      "Konsep sahaja. Pengasingan DC dan AC, perlindungan dan pembumian memerlukan reka bentuk terperinci.",
    ),
  );
  if (b.enabled)
    note(
      t(
        "Battery connection pending review",
        "Sambungan bateri menunggu semakan",
      ) +
        " · " +
        b.model +
        " · " +
        b.capacity +
        " kWh",
    );
  y += 42;
  const first = y;
  let last = y;
  const tag = t("Unassigned", "Belum diagihkan");
  for (let k = 1; k <= e.count; k++) {
    const inputs = r.allocation.filter((a) => a.unit === k);
    const lines = wrapText(
      inputs
        .map((a) => "T" + a.tracker + " " + a.series + "S×" + a.parallel + "P")
        .join("   ") || tag,
      28,
    );
    const height = Math.max(76, 46 + lines.length * 19),
      center = y - 38 + height / 2;
    box(36, y - 38, 300, height);
    text(
      52,
      y - 12,
      "PV · " +
        inputs.reduce((v, a) => v + a.panels.length, 0) +
        " × " +
        e.module.wp +
        " Wp",
      15,
      "#173e69",
      700,
    );
    lines.forEach((s, j) => text(52, y + 10 + 19 * j, s, 14));
    line("M336 " + center + "h46m24 0H475 M382 " + center + "l24 -14");
    text(370, center + 23, "DC", 13);
    box(475, center - 38, 160, 76);
    text(491, center - 6, "INV " + k + "  ⎓ / ~", 18, "#173e69", 700);
    text(491, center + 20, i.kw + " kW · " + (i.phase ?? "?") + "φ");
    line("M635 " + center + "h48m24 0H760 M683 " + center + "l24 -14");
    text(674, center + 23, "AC", 13);
    last = center;
    y += height + 22;
  }
  line(
    "M760 " +
      first +
      " V" +
      last +
      " M760 " +
      first +
      "H815 M883 " +
      first +
      "H950 M950 " +
      (first - 24) +
      "v48 M939 " +
      (first - 12) +
      "h22 M939 " +
      (first + 12) +
      "h22",
  );
  box(815, first - 26, 68, 52);
  text(833, first + 6, "kWh");
  text(915, first + 48, t("Grid", "Grid"));
  note(
    t(
      "T = MPPT, S = series modules, P = parallel strings. Refer to the string schedule for panel IDs.",
      "T = MPPT, S = modul bersiri, P = rentetan selari. Rujuk jadual rentetan untuk ID panel.",
    ),
  );
  note(t("Sources", "Sumber") + " · " + meta.source);
  note(meta.review, "#a84806");
  for (const warning of meta.warnings) note("• " + warning, "#a84806");
  const H = y + 22;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="' +
    H +
    '" viewBox="0 0 1050 ' +
    H +
    '" font-family="system-ui, sans-serif" role="img"><title>' +
    xml(meta.title) +
    '</title><rect width="100%" height="100%" fill="white"/>' +
    svg.join("") +
    "</svg>"
  );
}

// AutoCAD 2007 ASCII DXF. Coordinates remain in the original drawing frame.
// Flip only y so that north points up in a CAD viewer.
export function dxf(p: Project, l: Layout, bm: boolean): string {
  const t = local(bm),
    r = electrical(p, l, bm),
    meta = metadata(p, l, r, bm);
  const layers = {
    ROOF: 7,
    EXCLUSION: 1,
    RIDGE: 6,
    CABLE: 3,
    PATH: 2,
    USABLE: 4,
    PV: 5,
    ID: 7,
    DIM: 3,
    LEGEND: 7,
  };
  type Layer = keyof typeof layers;
  const pairs: string[] = [];
  const put = (...s: Cell[]) => {
    for (const v of s) pairs.push(String(v));
  };
  let handle = 256;
  const id = () => String((handle++).toString(16).toUpperCase());
  const points = [...p.design.faces, ...p.design.obstacles].flatMap(
    (f) => f.points,
  );
  const minX = points.length ? Math.min(...points.map((a) => a.x)) : 0;
  const minY = points.length ? Math.min(...points.map((a) => a.y)) : 0;
  const maxX = points.length ? Math.max(...points.map((a) => a.x)) : 10;
  const maxY = points.length ? Math.max(...points.map((a) => a.y)) : 10;
  const scale = Math.max(0.1, Math.max(maxX - minX, maxY - minY) / 100);
  const notes = [
    meta.title,
    t(
      "Metres. East = X, north = Y. Dimensions in source frame.",
      "Meter. Timur = X, utara = Y. Dimensi dalam rangka asal.",
    ),
    "PV · " +
      l.panels.length +
      " × " +
      p.equipment.module.name +
      " · " +
      p.equipment.module.width +
      " × " +
      p.equipment.module.length +
      " m · " +
      fixed(r.dc) +
      " kWp",
    t(
      "Edge setbacks and exclusion buffers in roof plane",
      "Anjakan tepi dan penampan halangan dalam satah bumbung",
    ),
    ...p.design.faces.map(
      (f) =>
        f.name +
        " · " +
        f.tilt +
        "° / " +
        f.azimuth +
        "° · " +
        f.setback +
        " m · " +
        (f.plane
          ? t("Roof plane", "Satah bumbung")
          : t("Horizontal", "Mendatar")),
    ),
    ...p.design.obstacles.map(
      (a) =>
        a.name +
        " · " +
        a.kind +
        " · h " +
        a.height +
        " m · " +
        t("buffer", "penampan") +
        " " +
        a.buffer +
        " m",
    ),
    meta.source,
    meta.review,
    ...meta.warnings,
  ].flatMap((s) => wrapText(s, 90));
  put(
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$ACADVER",
    1,
    "AC1021",
    9,
    "$INSUNITS",
    70,
    6,
    9,
    "$MEASUREMENT",
    70,
    1,
    9,
    "$EXTMIN",
    10,
    minX - 4 * scale,
    20,
    -maxY - scale * (7 + 2 * notes.length),
    30,
    0,
    9,
    "$EXTMAX",
    10,
    maxX + 8 * scale,
    20,
    -minY + 6 * scale,
    30,
    0,
    0,
    "ENDSEC",
  );
  put(
    0,
    "SECTION",
    2,
    "TABLES",
    0,
    "TABLE",
    2,
    "LAYER",
    5,
    id(),
    100,
    "AcDbSymbolTable",
    70,
    Object.keys(layers).length,
  );
  for (const [layer, color] of Object.entries(layers))
    put(
      0,
      "LAYER",
      5,
      id(),
      100,
      "AcDbSymbolTableRecord",
      100,
      "AcDbLayerTableRecord",
      2,
      layer,
      70,
      0,
      62,
      color,
      6,
      "CONTINUOUS",
    );
  put(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  function path(layer: Layer, points: Point[], closed = true) {
    if (points.length < 2) return;
    put(
      0,
      "LWPOLYLINE",
      5,
      id(),
      100,
      "AcDbEntity",
      8,
      layer,
      100,
      "AcDbPolyline",
      90,
      points.length,
      70,
      +closed,
    );
    points.forEach((a) => put(10, a.x, 20, -a.y));
  }
  function label(
    layer: Layer,
    x: number,
    y: number,
    height: number,
    text: string,
  ) {
    const clean = text.replace(/[\p{Cc}\p{Cf}%\\]/gu, " ").trim();
    put(
      0,
      "TEXT",
      5,
      id(),
      100,
      "AcDbEntity",
      8,
      layer,
      100,
      "AcDbText",
      10,
      x,
      20,
      -y,
      30,
      0,
      40,
      height,
      1,
      clean || "?",
      100,
      "AcDbText",
    );
  }
  for (const f of p.design.faces) {
    path("ROOF", f.points);
    f.points.forEach((a, j) => {
      const b = f.points[(j + 1) % f.points.length];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      label(
        "DIM",
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 - 0.45 * scale,
        scale,
        fixed(distance) + " m",
      );
    });
  }
  for (const a of p.design.obstacles) {
    const layer =
      a.kind === "ridge"
        ? "RIDGE"
        : a.kind === "cable"
          ? "CABLE"
          : a.kind === "path"
            ? "PATH"
            : "EXCLUSION";
    path(layer, a.points, layer === "EXCLUSION");
  }
  l.regions?.forEach((f) => f.rings.forEach((ring) => path("USABLE", ring)));
  l.panels.forEach((panel, j) => {
    path("PV", panel.points);
    const center = panel.points.reduce(
      (pt, q) => ({ x: pt.x + q.x / 4, y: pt.y + q.y / 4 }),
      { x: 0, y: 0 },
    );
    const h = Math.min(0.13, p.equipment.module.width / 8);
    label("ID", center.x - h * 1.3, center.y + h * 0.4, h, "P" + (j + 1));
  });
  notes.forEach((s, j) =>
    label("LEGEND", minX, maxY + scale * (5 + 2 * j), scale, s),
  );
  const x = maxX + 4 * scale;
  path(
    "LEGEND",
    [
      { x, y: minY + 8 * scale },
      { x, y: minY },
      { x: x - scale, y: minY + 2 * scale },
      { x: x + scale, y: minY + 2 * scale },
      { x, y: minY },
    ],
    false,
  );
  label("LEGEND", x - 0.6 * scale, minY - scale, 1.6 * scale, "N");
  put(0, "ENDSEC", 0, "EOF");
  return pairs.join("\r\n") + "\r\n";
}
