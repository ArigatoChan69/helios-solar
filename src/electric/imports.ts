import {
  inverterSchema,
  moduleSchema,
  type Inverter,
  type Module,
  type Equipment,
} from "./catalogue";
export type Species = "module" | "inverter";
export type Field = [name: string, en: string, my: string, unit: string];
export const fields: Record<Species, Field[]> = {
  module: [
    ["wp", "Pmax", "Pmax", "Wp"],
    ["width", "Width", "Lebar", "m"],
    ["length", "Length", "Panjang", "m"],
    ["weight", "Weight", "Berat", "kg"],
    ["voc", "Voc", "Voc", "V"],
    ["vmp", "Vmp", "Vmp", "V"],
    ["isc", "Isc", "Isc", "A"],
    ["imp", "Imp", "Imp", "A"],
    ["betaVoc", "β Voc", "β Voc", "1/°C"],
    ["betaVmp", "β Vmp", "β Vmp", "1/°C"],
    ["alphaIsc", "α Isc", "α Isc", "1/°C"],
    ["gamma", "γ Pmax", "γ Pmax", "1/°C"],
    ["noct", "NOCT / NMOT", "NOCT / NMOT", "°C"],
    ["bifaciality", "Bifaciality", "Kedwimukaan", "0 – 1"],
    ["systemV", "System max", "Maksimum sistem", "V"],
    ["maxFuse", "Series fuse max", "Fius siri maks.", "A"],
  ],
  inverter: [
    ["kw", "Rated AC", "AC terkadar", "kW"],
    ["phase", "Phase", "Fasa", "1 / 3"],
    ["dcLimit", "DC max", "DC maks.", "V"],
    ["start", "Startup Voc", "Voc permulaan", "V"],
    ["minV", "MPPT min", "MPPT min", "V"],
    ["maxV", "MPPT max", "MPPT maks.", "V"],
    ["fullMin", "Full power min", "Kuasa penuh min", "V"],
    ["fullMax", "Full power max", "Kuasa penuh maks.", "V"],
    ["trackers", "MPPTs", "Bilangan MPPT", ""],
    ["inputs", "Inputs / MPPT", "Input / MPPT", ""],
    ["inputImp", "Imp / input", "Imp / input", "A"],
    ["inputIsc", "Isc / input", "Isc / input", "A"],
    ["mpptImp", "Imp / MPPT", "Imp / MPPT", "A"],
    ["mpptIsc", "Isc / MPPT", "Isc / MPPT", "A"],
    ["maxKw", "Permitted DC", "DC dibenarkan", "kWp"],
    ["efficiency", "Efficiency", "Kecekapan", "0 – 1"],
  ],
};
export type Draft = Record<string, unknown>;
export type Row = { page: number; line: string };
const coefficient = ["betaVoc", "betaVmp", "alphaIsc", "gamma"];
export const required = ["wp", "width", "length", "kw"];
const labels = [
  "name",
  "supplier",
  "revision",
  "region",
  "source",
  "guidance",
  "price",
];
export function blank(kind: Species): Draft {
  return {
    name: "",
    supplier: "",
    revision: "",
    region: "",
    source: "",
    guidance: "",
    price: null,
    verified: false,
    demo: false,
    references: {},
    recorded: new Date().toISOString(),
    ...(kind === "module"
      ? { vocUnit: "relative" }
      : { hybrid: null, batteries: "", curve: [] }),
    ...Object.fromEntries(fields[kind].map(([k]) => [k, null])),
  };
}
/** A manual edit invalidates the user’s attestation. Keep
 * PDF page/column references only on values that still match extraction. */
export function editDraft(row: Draft, changes: Draft): Draft {
  const refs = { ...(row.references as Record<string, unknown>) };
  for (const field of Object.keys(changes)) delete refs[field];
  if ("vocUnit" in changes) delete refs.betaVoc;
  return { ...row, verified: false, ...changes, references: refs };
}
function readCsv(text: string): Draft[] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "\n" && quoted) throw Error("CSV");
    else if (!quoted && [",", "\n"].includes(c)) {
      row.push(cell.trim());
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += c;
    if (row.length > 64 || rows.length > 101) throw Error("CSV");
  }
  if (quoted) throw Error("CSV");
  row.push(cell.trim());
  rows.push(row);
  const header = rows.shift()!;
  if (new Set(header).size !== header.length) throw Error("CSV");
  return rows.map((r) => {
    if (r.length !== header.length) throw Error("CSV");
    return Object.fromEntries(r.map((v, j) => [header[j], v]));
  });
}
function convert(raw: unknown, percent: boolean) {
  if (raw === null || raw === "") return null;
  if (typeof raw === "number") return raw;
  if (
    typeof raw !== "string" ||
    !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?%?$/.test(raw)
  )
    throw Error("Number");
  if (raw.endsWith("%")) {
    if (!percent) throw Error("Unit");
    return Number(raw.slice(0, -1)) / 100;
  }
  return Number(raw);
}
export function parseRecords(
  raw: string,
  kind: Species,
  format: "csv" | "json",
): Draft[] {
  const text = raw.trim().replace(/^\uFEFF/, "");
  const data = format === "csv" ? readCsv(text) : JSON.parse(text);
  const rows: Array<Draft> = Array.isArray(data) ? data : [data];
  if (!rows.length || rows.length > 100) throw Error("Rows");
  return rows.map((row) => {
    const draft = blank(kind);
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw Error("Row");
    for (const [key, raw] of Object.entries(row)) {
      if (
        !Object.hasOwn(draft, key) ||
        ["references", "verified", "recorded", "demo"].includes(key)
      )
        throw Error("Field");
      if (key === "hybrid")
        draft[key] =
          raw === ""
            ? null
            : raw === "true"
              ? true
              : raw === "false"
                ? false
                : raw;
      else if (key === "curve")
        draft[key] = typeof raw === "string" ? JSON.parse(raw) : raw;
      else if (typeof draft[key] === "string") draft[key] = raw;
      else
        draft[key] = convert(
          raw,
          (coefficient.includes(key) &&
            !(key === "betaVoc" && row.vocUnit === "V/C")) ||
            ["efficiency", "bifaciality"].includes(key),
        );
    }
    const { name, revision, region, source } = draft;
    draft.references = Object.fromEntries(
      [...fields[kind], ["price", "", "", "RM"]]
        .filter(([k]) => draft[k] != null)
        .map(([k, , , unit]) => [
          k,
          {
            page: null,
            column: null,
            unit: k === "betaVoc" && draft.vocUnit === "V/C" ? "V/°C" : unit,
            model: name,
            revision,
            region,
            source,
          },
        ]),
    );
    return (kind === "module" ? moduleSchema : inverterSchema).parse(draft);
  });
}
export function template(kind: Species) {
  return (
    [
      ...labels,
      ...fields[kind].map(([k]) => k),
      ...(kind === "module" ? ["vocUnit"] : ["hybrid", "batteries"]),
    ].join(",") + "\n"
  );
}
export function keyOf(x: Inverter | Module) {
  return JSON.stringify([x.supplier, x.name, x.region, x.revision]);
}
export function stage(e: Equipment, kind: Species, drafts: Draft[]) {
  const add = <T extends Inverter | Module>(current: T[], records: T[]) => {
    const keys = new Set(current.map(keyOf));
    for (const r of records) {
      const key = keyOf(r);
      if (keys.has(key)) throw Error("Conflict");
      keys.add(key);
    }
    if (current.length + records.length > 101) throw Error("Limit");
    return [...current.slice(1), ...records];
  };
  return kind === "module"
    ? {
        ...e,
        modules: add(
          [e.module, ...e.modules],
          drafts.map((d) => moduleSchema.parse(d)),
        ),
      }
    : {
        ...e,
        inverters: add(
          [e.inverter, ...e.inverters],
          drafts.map((d) => inverterSchema.parse(d)),
        ),
      };
}
export async function pdfRows(file: File): Promise<Row[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-")
    throw Error("PDF");
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data,
    disableFontFace: true,
    useWasm: false,
    useSystemFonts: false,
    stopAtErrors: true,
    maxImageSize: 1e6,
    verbosity: 0,
  });
  const timer = setTimeout(() => {
    void task.destroy();
  }, 15000);
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 32) throw Error("Pages");
    const rows: Row[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const p = await pdf.getPage(page);
      const content = await p.getTextContent();
      if (content.items.length > 10000) throw Error("Data");
      const lines = new Map<number, { x: number; str: string }[]>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 2);
        if (!lines.has(y)) lines.set(y, []);
        lines.get(y)!.push({ x: item.transform[4], str: item.str.trim() });
      }
      for (const [, items] of [...lines].sort(([a], [b]) => b - a)) {
        const line = items
          .sort((a, b) => a.x - b.x)
          .map((x) => x.str)
          .join(" ")
          .replace(/[−–]/g, "-")
          .slice(0, 500);
        rows.push({ page, line });
      }
      p.cleanup();
      if (rows.length > 3000) throw Error("Rows");
    }
    if (!rows.length) throw Error("Scanned");
    return rows;
  } finally {
    clearTimeout(timer);
    await task.destroy();
  }
}
const modulePatterns: [RegExp, string][] = [
  [/coeff.*(?:voc|open.circuit)|β\s*Voc/i, "betaVoc"],
  [/coeff.*(?:vmp|vmpp)|β\s*Vmp/i, "betaVmp"],
  [/coeff.*(?:pmax|power)|γ\s*Pmax/i, "gamma"],
  [/coeff.*(?:isc|short.circuit)|α\s*Isc/i, "alphaIsc"],
  [/maximum system voltage/i, "systemV"],
  [/series fuse/i, "maxFuse"],
  [/\b(?:noct|nmot)\b/i, "noct"],
  [/weight/i, "weight"],
  [/voc\b|open.circuit voltage/i, "voc"],
  [/vmpp?\b|maximum power voltage/i, "vmp"],
  [/isc\b|short.circuit current/i, "isc"],
  [/impp?\b|maximum power current/i, "imp"],
  [/\bpmax\b|maximum power\b/i, "wp"],
  [/bifaciality/i, "bifaciality"],
];
const inverterPatterns: [RegExp, string][] = [
  [/rated AC (?:output )?power/i, "kw"],
  [/max(?:imum|\.)? (?:DC|input) voltage/i, "dcLimit"],
  [/start.?up voltage/i, "start"],
  [/max(?:imum|\.)? (?:input )?current per MPPT/i, "mpptImp"],
  [/short.circuit current per MPPT/i, "mpptIsc"],
  [/number of MPPT/i, "trackers"],
  [/inputs per MPPT/i, "inputs"],
  [/efficiency/i, "efficiency"],
];
export function extract(
  rows: Row[],
  kind: Species,
  page: number,
  column: number,
  source: string,
) {
  const draft = blank(kind);
  draft.source = source;
  const refs: Record<string, { page: number; column: number; unit: string }> =
      {},
    ambiguous = new Set<string>();
  function put(key: string, x: number, unit: string) {
    if (ambiguous.has(key)) return;
    if (draft[key] != null && (draft[key] !== x || refs[key]?.unit !== unit)) {
      draft[key] = null;
      delete refs[key];
      ambiguous.add(key);
      return;
    }
    refs[key] = { page, column, unit };
    draft[key] = x;
  }
  for (const { line, page: p } of rows) {
    if (p !== page) continue;
    // Unit notation contains digits which are not a model column.
    const perDegree = /\b1\s*\/\s*°?\s*C\b/i;
    const values =
      line
        .replace(perDegree, "")
        .match(/-?(?:\d+(?:\.\d+)?|\.\d+)/g)
        ?.map(Number) ?? [];
    if (
      kind === "module" &&
      /dimensions/i.test(line) &&
      /mm/i.test(line) &&
      column === 1 &&
      values.length >= 2
    ) {
      put("length", Math.max(...values.slice(0, 2)) / 1000, "m");
      put("width", Math.min(...values.slice(0, 2)) / 1000, "m");
      continue;
    }
    const pattern = (
      kind === "module" ? modulePatterns : inverterPatterns
    ).find(([re]) => re.test(line));
    if (!pattern || values[column - 1] == null) continue;
    const key = pattern[1];
    if (!coefficient.includes(key) && /coefficient/i.test(line)) continue;
    let n = values[column - 1];
    if (coefficient.includes(key)) {
      const abs = key === "betaVoc" && /\bm?V\s*\/\s*°?\s*C\b/i.test(line);
      if (abs) {
        if (/%/.test(line)) continue;
        if (/\bmV\s*\//i.test(line)) n /= 1000;
      } else if (/%/.test(line)) n /= 100;
      else if (!perDegree.test(line)) continue;
      if (key === "betaVoc") draft.vocUnit = abs ? "V/C" : "relative";
    }
    if (["efficiency", "bifaciality"].includes(key) && /%/.test(line)) n /= 100;
    if (key === "wp" && /(?:^|[^a-z])kwp?\b/i.test(line)) n *= 1000;
    if (key === "kw") {
      if (/(?:^|[^a-z])w\b/i.test(line)) n /= 1000;
      else if (!/(?:^|[^a-z])kw\b/i.test(line)) continue;
    }
    const unit = fields[kind].find(([k]) => k === key)![3];
    put(key, n, key === "betaVoc" && draft.vocUnit === "V/C" ? "V/°C" : unit);
  }
  draft.references = refs;
  return draft;
}
