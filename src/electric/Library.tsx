import { useState, type ChangeEvent } from "react";
import type { Props } from "./Views";
import { choose, RecordSelect } from "./Picker";
import {
  equipmentSchema,
  inverterSchema,
  moduleSchema,
  type Equipment,
} from "./core";
import {
  blank,
  parseRecords,
  stage,
  fields,
  pdfRows,
  extract,
  editDraft,
  template,
  required,
  type Species,
  type Draft,
  type Row,
} from "./imports";

export function Library({ project, update, bm }: Props) {
  const [kind, setKind] = useState<Species>("module");
  const e = project.equipment;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [index, setIndex] = useState(0);
  const [pdf, setPdf] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [column, setColumn] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const m = kind === "module",
    item = e[kind],
    t = (en: string, my: string) => (bm ? my : en);
  const draft = drafts[index];
  const change = (next: Equipment) => {
    update({
      equipment: next,
      design: {
        ...project.design,
        width: next.module.width,
        length: next.module.length,
      },
    });
  };
  function begin(rows: Draft[] = [], doc: Row[] = [], p = 1, c = 1) {
    setDrafts(rows);
    setPdf(doc);
    setIndex(0);
    setPage(p);
    setColumn(c);
    setReviewed(false);
    setMessage("");
  }
  function patch(values: Draft) {
    setDrafts((old) =>
      old.map((row, j) => (index === j ? editDraft(row, values) : row)),
    );
    setReviewed(false);
    setMessage("");
  }
  async function load(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    ev.target.value = "";
    setBusy(true);
    begin();
    try {
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (ext === "pdf" && file.size <= 8e6) {
        const doc = await pdfRows(file);
        const first = doc[0].page;
        begin([extract(doc, kind, first, 1, file.name)], doc, first);
      } else if ((ext === "csv" || ext === "json") && file.size <= 500000) {
        begin(parseRecords(await file.text(), kind, ext));
      } else throw Error("File");
    } catch {
      setMessage(
        t(
          "Import rejected. Check file size, format, units, model type and required fields. PDFs must contain selectable text.",
          "Import ditolak. Semak saiz fail, format, unit, jenis model dan medan wajib. PDF mesti mempunyai teks yang boleh dipilih.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  function readAgain(p: number, c: number) {
    const x = extract(pdf, kind, p, c, String(draft.source));
    for (const key of ["revision", "supplier", "region"]) x[key] = draft[key];
    begin([x], pdf, p, c);
  }
  function apply() {
    try {
      const rows = drafts.map((draft, j) => {
        const data = { ...draft, recorded: new Date().toISOString() };
        const refs = draft.references as Record<
          string,
          Record<string, unknown>
        >;
        const references = Object.fromEntries(
          fields[kind]
            .filter(([key]) => draft[key] != null)
            .map(([key, , , unit]) => [
              key,
              {
                source: draft.source,
                model: draft.name,
                region: draft.region,
                revision: draft.revision,
                page: refs[key]?.page ?? null,
                column: refs[key]?.column ?? null,
                unit:
                  key === "betaVoc" && draft.vocUnit === "V/C" ? "V/°C" : unit,
              },
            ]),
        );
        const r = (m ? moduleSchema : inverterSchema).safeParse({
          ...data,
          references,
        });
        if (!r.success) {
          setIndex(j);
          throw Error(
            t("Check field, units or limits", "Semak medan, unit atau had") +
              " · " +
              (r.error.issues[0].path.join(".") || r.error.issues[0].message),
          );
        }
        return r.data;
      });
      const next = equipmentSchema.parse(stage(e, kind, rows));
      change(next);
      begin();
      setMessage(
        t(
          "Added to the catalogue. Select a model to use it.",
          "Ditambah ke katalog. Pilih model untuk menggunakannya.",
        ),
      );
    } catch (err) {
      setMessage(
        err instanceof Error && err.message.includes(" · ")
          ? err.message
          : t(
              "Duplicate revision or catalogue full. Use a distinct model, region or revision.",
              "Semakan berganda atau katalog penuh. Gunakan model, rantau atau semakan lain.",
            ),
      );
    }
  }
  const metadata = [
    ["name", "Full model and suffix", "Model penuh dan akhiran"],
    ["supplier", "Supplier", "Pembekal"],
    ["region", "Region", "Rantau"],
    ["revision", "Revision", "Semakan"],
    ["source", "Document reference", "Rujukan dokumen"],
    ["guidance", "Model-specific guidance", "Panduan khusus model"],
  ];
  const records = [item, ...(m ? e.modules : e.inverters)].filter(
    (x) =>
      (!e.supplierOnly || x.supplier === e.supplierOnly) &&
      [x.name, x.supplier, x.revision, x.region]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="el">
      <div className="el-title">
        <h2>{t("Equipment library", "Pustaka peralatan")}</h2>
        <label className="el-inline">
          <input
            type="checkbox"
            disabled={
              busy || !!draft || e.module.supplier !== e.inverter.supplier
            }
            checked={!!e.supplierOnly}
            onChange={(ev) =>
              change({
                ...e,
                supplierOnly: ev.target.checked ? e.module.supplier : null,
              })
            }
          />
          {t("Supplier only", "Pembekal sahaja")}
          {e.supplierOnly ? " · " + e.supplierOnly : ""}
        </label>
      </div>
      {e.module.supplier !== e.inverter.supplier && (
        <p>
          {t(
            "Select the same supplier for both components before locking.",
            "Pilih pembekal yang sama bagi kedua-dua komponen sebelum mengunci.",
          )}
        </p>
      )}
      <div className="el-tabs">
        {(["module", "inverter"] as Species[]).map((k) => (
          <button
            key={k}
            disabled={busy || !!draft}
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              begin();
              setQuery("");
            }}
          >
            {k === "module"
              ? t("Modules", "Modul")
              : t("Inverters", "Penyongsang")}
          </button>
        ))}
      </div>
      {!draft && (
        <section>
          <div className="el-fields">
            <RecordSelect e={e} kind={kind} change={change} bm={bm} />
            <label>
              {t("Search catalogue", "Cari katalog")}
              <input
                type="search"
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
              />
            </label>
          </div>
          <div className="el-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("Model", "Model")}</th>
                  <th>{t("Supplier", "Pembekal")}</th>
                  <th>{t("Revision", "Semakan")}</th>
                  <th>{t("Rating", "Kadaran")}</th>
                  <th>{t("Evidence", "Bukti")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, j) => (
                  <tr key={j}>
                    <td>
                      <b>{r.name}</b>
                    </td>
                    <td>{r.supplier}</td>
                    <td>
                      {r.region} · {r.revision}
                    </td>
                    <td>{"wp" in r ? r.wp + " Wp" : r.kw + " kW"}</td>
                    <td>
                      {r.demo
                        ? t("Fictional", "Rekaan")
                        : r.verified
                          ? t("Reviewed", "Disemak")
                          : t("Unverified", "Belum disahkan")}
                    </td>
                    <td>
                      <button
                        disabled={r === item}
                        onClick={() => change(choose(e, kind, r))}
                      >
                        {r === item
                          ? t("Active", "Aktif")
                          : t("Select", "Pilih")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!records.length && (
            <p>{t("No matching models.", "Tiada model sepadan.")}</p>
          )}
          <div className="el-tabs">
            <button
              className="primary"
              disabled={busy}
              onClick={() => begin([blank(kind)])}
            >
              {t("New model", "Model baharu")}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                begin([
                  { ...item, revision: "", verified: false, references: {} },
                ])
              }
            >
              {t("New revision", "Semakan baharu")}
            </button>
            <a
              download={"helios-" + kind + ".csv"}
              href={
                "data:text/csv;charset=utf-8," +
                encodeURIComponent(template(kind))
              }
            >
              {t("CSV template", "Templat CSV")}
            </a>
          </div>
          <label>
            {busy
              ? t("Reading locally…", "Membaca secara setempat…")
              : t("Import for review", "Import untuk semakan")}{" "}
            · CSV / JSON ≤ 500 kB · PDF ≤ 8 MB, 32 {t("pages", "halaman")}
            <input
              type="file"
              disabled={busy}
              accept=".csv,.json,.pdf"
              onChange={load}
            />
          </label>
          <p>
            {t(
              "Use the selected component type. Enter coefficients per °C as fractions or append % in the file. Keep one complete variant per row. Prices are internal.",
              "Gunakan jenis komponen terpilih. Masukkan pekali per °C sebagai pecahan atau tambah % dalam fail. Asingkan varian mengikut baris. Harga adalah dalaman.",
            )}
          </p>
        </section>
      )}
      {message && (
        <p role="status" className="el-message">
          {message}
        </p>
      )}
      {!draft && (
        <section>
          <div className="el-title">
            <h3>{item.name}</h3>
            <span>
              {item.source} · {item.revision}
            </span>
          </div>
          <p>
            {item.guidance ||
              t(
                "No model-specific guidance recorded.",
                "Tiada panduan khusus model direkodkan.",
              )}
          </p>
          <dl className="el-fields">
            {fields[kind].map(([k, en, my, unit]) => {
              const r = item.references[k];
              return (
                <div key={k}>
                  <dt>{t(en, my)}</dt>
                  <dd>
                    {String((item as Draft)[k] ?? "—")}{" "}
                    {k === "phase"
                      ? "φ"
                      : k === "bifaciality" || k === "efficiency"
                        ? ""
                        : k === "betaVoc" && e.module.vocUnit === "V/C"
                          ? "V/°C"
                          : unit}
                  </dd>
                  {r?.page && (
                    <small>
                      {t("Page", "Halaman")} {r.page} · {t("column", "lajur")}{" "}
                      {r.column}
                    </small>
                  )}
                </div>
              );
            })}
          </dl>
          {!m && (
            <p>
              {t("Compatible batteries", "Bateri serasi")} ·{" "}
              {e.inverter.hybrid === true
                ? e.inverter.batteries || "?"
                : e.inverter.hybrid === false
                  ? t("Grid only", "Grid sahaja")
                  : "?"}
            </p>
          )}
          {!m && e.inverter.curve.length > 0 && (
            <details>
              <summary>{t("Efficiency curve", "Lengkung kecekapan")}</summary>
              <div className="el-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Load fraction", "Pecahan beban")}</th>
                      <th>{t("Efficiency", "Kecekapan")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.inverter.curve.map((row) => (
                      <tr key={row.load}>
                        <td>{row.load}</td>
                        <td>{row.efficiency}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <p>
            {t("Equipment cost", "Kos peralatan")} · RM {item.price ?? "—"} ·{" "}
            {new Date(item.recorded).toLocaleDateString(bm ? "ms-MY" : "en-MY")}
          </p>
        </section>
      )}
      {draft && (
        <section>
          <div className="el-title">
            <h3>{t("Review before adding", "Semak sebelum menambah")}</h3>
            <button onClick={() => begin()}>{t("Cancel", "Batal")}</button>
          </div>
          {drafts.length > 1 && (
            <label>
              {t("Record", "Rekod")}
              <select
                value={index}
                onChange={(ev) => setIndex(+ev.target.value)}
              >
                {drafts.map((x, j) => (
                  <option key={j} value={j}>
                    {j + 1} / {drafts.length} · {String(x.name)} ·{" "}
                    {String(x.revision)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!pdf.length && (
            <>
              <p>
                {t(
                  "Match the row values with one model column. Changing the page or column resets extracted fields. Check dimensions, units, common rows and model suffix against the original.",
                  "Padankan nilai baris dengan satu lajur model. Menukar halaman atau lajur menetapkan semula medan ekstrak. Semak dimensi, unit, baris umum dan akhiran model dengan dokumen asal.",
                )}
              </p>
              <div className="el-fields">
                <label>
                  {t("Page", "Halaman")}
                  <select
                    value={page}
                    onChange={(ev) => readAgain(+ev.target.value, column)}
                  >
                    {[...new Set(pdf.map((r) => r.page))].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Numeric column", "Lajur angka")}
                  <select
                    value={column}
                    onChange={(ev) => readAgain(page, +ev.target.value)}
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
              </div>
              <pre>
                {pdf
                  .filter((x) => x.page === page)
                  .map((x) => x.line)
                  .join("\n")}
              </pre>
            </>
          )}
          <div className="el-fields">
            {metadata.map(([k, en, my]) => (
              <label key={k}>
                {t(en, my)}
                {k === "guidance" ? "" : " *"}
                <input
                  value={String(draft[k])}
                  maxLength={192}
                  onChange={(ev) => patch({ [k]: ev.target.value })}
                />
              </label>
            ))}
            <label>
              {t("Internal price", "Harga dalaman")} · RM
              <input
                type="number"
                step="any"
                value={(draft.price as number) ?? ""}
                onChange={(ev) =>
                  patch({
                    price: ev.target.value === "" ? null : +ev.target.value,
                  })
                }
              />
            </label>
            {m ? (
              <label>
                {t("β Voc unit", "Unit β Voc")}
                <select
                  value={String(draft.vocUnit)}
                  onChange={(ev) =>
                    patch({ vocUnit: ev.target.value, betaVoc: null })
                  }
                >
                  <option value="relative">1/°C</option>
                  <option value="V/C">V/°C</option>
                </select>
              </label>
            ) : (
              <>
                <label>
                  {t("Hybrid", "Hibrid")}
                  <select
                    value={String(draft.hybrid)}
                    onChange={(ev) =>
                      patch({ hybrid: JSON.parse(ev.target.value) })
                    }
                  >
                    <option value="null">?</option>
                    <option value="true">{t("Yes", "Ya")}</option>
                    <option value="false">{t("No", "Tidak")}</option>
                  </select>
                </label>
                <label>
                  {t("Compatible battery models", "Model bateri serasi")}
                  <input
                    value={String(draft.batteries)}
                    onChange={(ev) => patch({ batteries: ev.target.value })}
                  />
                </label>
              </>
            )}
          </div>
          <p>
            {t(
              "Use 1/°C coefficients as decimals. For example, −0.25%/°C becomes −0.0025. Leave unknowns blank.",
              "Masukkan pekali 1/°C sebagai perpuluhan. Contohnya, −0.25%/°C menjadi −0.0025. Biarkan kosong jika tidak diketahui.",
            )}
          </p>
          <div className="el-fields">
            {fields[kind].map(([k, en, my, u]) => (
              <label key={k}>
                {t(en, my)}{" "}
                {k === "betaVoc" && draft.vocUnit === "V/C" ? "V/°C" : u}
                {required.includes(k) ? " *" : ""}
                <input
                  type="number"
                  step="any"
                  value={(draft[k] as number) ?? ""}
                  onChange={(ev) =>
                    patch({
                      [k]: ev.target.value === "" ? null : +ev.target.value,
                    })
                  }
                />
              </label>
            ))}
          </div>
          {!m && (
            <label>
              {t(
                "Efficiency curve · load and efficiency fractions in JSON",
                "Lengkung kecekapan · pecahan beban dan kecekapan dalam JSON",
              )}
              <textarea
                key={index}
                rows={2}
                placeholder='[{"load":0.2,"efficiency":0.92}]'
                defaultValue={
                  typeof draft.curve === "string"
                    ? draft.curve
                    : JSON.stringify(draft.curve)
                }
                onChange={(ev) => {
                  try {
                    patch({ curve: JSON.parse(ev.target.value || "[]") });
                  } catch {
                    patch({ curve: ev.target.value });
                  }
                }}
              />
            </label>
          )}
          {!draft.demo && (
            <label className="el-inline">
              <input
                type="checkbox"
                checked={!!draft.verified}
                onChange={(ev) => patch({ verified: ev.target.checked })}
              />
              {t(
                "I verified this variant against the cited manufacturer document.",
                "Saya sahkan varian ini dengan dokumen pengilang yang dirujuk.",
              )}
            </label>
          )}
          <label className="el-inline">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(ev) => setReviewed(ev.target.checked)}
            />
            {t(
              "I reviewed the records, units, source and revision.",
              "Saya telah menyemak rekod, unit, sumber dan semakan.",
            )}
          </label>
          <button className="primary" disabled={!reviewed} onClick={apply}>
            {t("Add to catalogue", "Tambah ke katalog")} · {drafts.length}
          </button>
          {message && <p role="alert">{message}</p>}
        </section>
      )}
    </div>
  );
}
