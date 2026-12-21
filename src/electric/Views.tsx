import { useMemo, useState } from "react";
import type { Layout, Project } from "../model";
import {
  equipmentSchema,
  electrical,
  candidates,
  type Equipment,
  type Electrical,
} from "./core";
import { Library } from "./Library";
import { RecordSelect, choose } from "./Picker";
import "./electrical.css";
export type Props = {
  project: Project;
  layout: Layout;
  update: (patch: Partial<Project>) => void;
  bm: boolean;
};
export function LibraryView(props: Props) {
  return <Library {...props} />;
}
const statusText = {
  PASS: "LULUS",
  FAIL: "GAGAL",
  WARNING: "AMARAN",
  UNVERIFIED: "BELUM DISAHKAN",
};
function Status({ value, bm }: { value: Electrical["status"]; bm: boolean }) {
  return (
    <span className={"el-status " + value}>
      {bm ? statusText[value] : value}
    </span>
  );
}
const fmt = (n: number | null, d = 2) => (n == null ? "—" : n.toFixed(d));

export function ElectricalView({ project, layout, update, bm }: Props) {
  const t = (en: string, my: string) => (bm ? my : en);
  const e = project.equipment;
  const i = e.inverter,
    m = e.module;
  const [tab, setTab] = useState(0);
  const [error, setError] = useState("");
  const result = useMemo(
    () => electrical(project, layout, bm),
    [project, layout, bm],
  );
  const { checks, ac, dc, allocation, status, strings } = result;
  const set = (patch: Partial<Equipment>) => {
    const v = equipmentSchema.safeParse({ ...e, ...patch });
    setError(
      v.success
        ? ""
        : t(
            "Invalid input. Check units and limits.",
            "Input tidak sah. Semak unit dan had.",
          ) +
            " " +
            v.error.issues[0].path.join("."),
    );
    if (v.success) update({ equipment: v.data });
    return v.success;
  };
  const field = (
    k: keyof Equipment,
    en: string,
    my: string,
    unit = "",
    optional = true,
  ) => {
    const x = e[k] as number | null;
    return (
      <label key={k}>
        {t(en, my)} {unit}
        <input
          key={String(x)}
          type="number"
          step="any"
          defaultValue={x ?? ""}
          placeholder={
            ["series", "parallel"].includes(k)
              ? "Auto"
              : t("Unknown", "Tidak diketahui")
          }
          onKeyDown={(ev) => {
            if (ev.key === "Enter") ev.currentTarget.blur();
          }}
          onBlur={(ev) => {
            const v = ev.currentTarget.value;
            if (!v && !optional) {
              ev.currentTarget.value = String(x);
              return;
            }
            const next = v === "" ? null : Number(v);
            if (next !== x && !set({ [k]: next }))
              ev.currentTarget.value = x == null ? "" : String(x);
          }}
        />
      </label>
    );
  };
  const textField = (k: "method" | "designSource", en: string, my: string) => (
    <label>
      {t(en, my)}
      <input
        key={e[k]}
        defaultValue={e[k]}
        onBlur={(ev) => {
          if (ev.target.value !== e[k] && !set({ [k]: ev.target.value }))
            ev.target.value = e[k];
        }}
      />
    </label>
  );
  const candidateList = useMemo(
    () => (tab === 1 ? candidates(project, layout, bm) : []),
    [project, layout, bm, tab],
  );
  const firstFailure = checks.find((c) => c.status === "FAIL");
  return (
    <div className="el">
      <div className="el-title">
        <h2>{t("Electrical design", "Reka bentuk elektrik")}</h2>
        <Status value={status} bm={bm} />
      </div>
      <section>
        <div className="el-flow">
          <div>
            <span>
              {layout.panels.length} × {m.wp} Wp
            </span>
            <strong>{fmt(dc)} kWp</strong>
          </div>
          <div>
            <span>{t("Strings", "Rentetan")}</span>
            <strong>
              {strings.length} <small>· {allocation.length} MPPT</small>
            </strong>
          </div>
          <div>
            <span>
              {e.count} × {i.kw} kW
            </span>
            <strong>{fmt(ac)} kW AC</strong>
          </div>
          <div>
            <span>DC / AC</span>
            <strong>{fmt(result.ratio, 3)}</strong>
          </div>
        </div>
        <div className="el-fields">
          <RecordSelect kind="inverter" bm={bm} e={e} change={set} />
          {field("count", "Inverters", "Penyongsang", "", false)}
          {field("series", "Max modules / string", "Modul maks. / rentetan")}
          {field("parallel", "Max strings / MPPT", "Rentetan maks. / MPPT")}
        </div>
        <p>
          {m.name} · {m.revision} · {m.supplier}{" "}
          {e.supplierOnly ? " · 🔒 " + e.supplierOnly : ""}{" "}
          {m.demo || i.demo
            ? " · " +
              t(
                "Fictional equipment for illustration",
                "Peralatan rekaan sebagai contoh",
              )
            : ""}
        </p>
      </section>
      {firstFailure && (
        <p role="alert">
          <b>{firstFailure.name}</b> · {firstFailure.detail}.{" "}
          {firstFailure.action}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="el-tabs">
        {[
          t("Checks", "Semakan"),
          t("Compare inverters", "Banding penyongsang"),
          t("Conditions", "Keadaan"),
          t("Cables & protection", "Kabel & perlindungan"),
        ].map((s, k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {s}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <section>
            <h3>{t("String map", "Peta rentetan")}</h3>
            {!allocation.length && (
              <p>{t("Place modules first.", "Letakkan modul dahulu.")}</p>
            )}
            <div className="el-scroll el-schedule">
              {allocation.map((r) => (
                <div key={r.unit + "-" + r.tracker} className="el-string">
                  <strong>
                    INV {r.unit} / MPPT {r.tracker}
                  </strong>
                  <span>
                    {project.design.faces.find((f) => f.id === r.faceId)
                      ?.name ?? r.faceId}{" "}
                    · {r.series}S × {r.parallel}P
                  </span>
                  <div>
                    {Array.from({ length: r.parallel }, (_, j) => (
                      <div className="el-nodes" key={j}>
                        <span>IN {j + 1}</span>
                        {r.panels
                          .slice(j * r.series, (j + 1) * r.series)
                          .map((p) => (
                            <span key={p}>P{p + 1}</span>
                          ))}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section>
            <h3>{t("Operating limits", "Had operasi")}</h3>
            <p>
              {t(
                "Select a row to see its source and corrective option. A pass applies only to that check.",
                "Pilih baris untuk sumber dan pilihan pembetulan. Lulus hanya untuk semakan tersebut.",
              )}
            </p>
            <div className="el-checks">
              {checks.map((c) => (
                <details key={c.name}>
                  <summary>
                    <Status value={c.status} bm={bm} />
                    <b>{c.name}</b>
                    <code>{c.detail}</code>
                  </summary>
                  <p>{c.source}</p>
                  {c.status !== "PASS" && <p>{c.action}</p>}
                </details>
              ))}
            </div>
          </section>
        </>
      )}
      {tab === 1 && (
        <section>
          <h3>{t("Candidate configurations", "Konfigurasi calon")}</h3>
          <p>
            {t(
              "Ranked by constraints, equipment cost, then AC yield and clipping over five illustrative hours at 20–100% STC. Open the selected design for annual simulation.",
              "Disusun mengikut kekangan, kos peralatan, hasil AC dan pemotongan selama lima jam contoh pada 20–100% STC. Buka simulasi tahunan untuk reka bentuk terpilih.",
            )}
          </p>
          <p>
            {t(
              "Review grid voltage and phase after selecting a different model. Model and quantity change together only when you select a row.",
              "Semak voltan grid dan fasa selepas memilih model lain. Model dan bilangan berubah hanya apabila anda memilih baris.",
            )}
          </p>
          {candidateList.length > 0 &&
            candidateList.every((c) => c.result.status === "FAIL") && (
              <p role="alert">
                {t(
                  "Every tested configuration failed at least one check. Review each limiting constraint below.",
                  "Setiap konfigurasi gagal sekurang-kurangnya satu semakan. Semak kekangan di bawah.",
                )}
              </p>
            )}
          {!candidateList.length ? (
            <p>{t("Place modules first.", "Letakkan modul dahulu.")}</p>
          ) : (
            <div className="el-scroll el-compare">
              <table>
                <thead>
                  <tr>
                    {[
                      t("Model & revision", "Model & semakan"),
                      "AC",
                      "DC / AC",
                      t("Strings", "Rentetan"),
                      "RM",
                      t("Yield / clip · kWh", "Hasil / potong · kWh"),
                      t("Constraint", "Kekangan"),
                      "",
                    ].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {candidateList.map(
                    ({ inverter, count, result: r, cost }, j) => {
                      const active = i === inverter && count === e.count;
                      const issue = r.checks.find((c) => c.status === r.status);
                      return (
                        <tr key={j}>
                          <td>
                            <b>
                              {count} × {inverter.name}
                            </b>
                            <br />
                            {inverter.revision} · {inverter.supplier}{" "}
                            {inverter.demo ? "(demo)" : ""}
                          </td>
                          <td>
                            {fmt(r.ac)} kW
                            <br />
                            {inverter.phase ?? "?"}φ
                          </td>
                          <td>{fmt(r.ratio, 3)}</td>
                          <td>{r.strings.length}</td>
                          <td>{fmt(cost, 0)}</td>
                          <td>
                            {fmt(r.yieldIndex)} / {fmt(r.clipping)}
                          </td>
                          <td>
                            <Status value={r.status} bm={bm} />
                            {r.status !== "PASS" && <div>{issue?.name}</div>}
                          </td>
                          <td>
                            <button
                              disabled={active}
                              onClick={() => {
                                set({
                                  ...choose(e, "inverter", inverter),
                                  count,
                                });
                                setTab(0);
                              }}
                            >
                              {active
                                ? t("Active", "Aktif")
                                : t("Select", "Pilih")}
                            </button>
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {tab === 2 && (
        <section>
          <h3>{t("Cell limits & factors", "Had sel dan faktor")}</h3>
          <p>
            {t(
              "These are illustrative assumptions. Blank means unverified. All factors are ratios, e.g. 0.03 adds 3% tolerance.",
              "Andaian contoh sahaja. Medan kosong belum disahkan. Semua faktor dalam nisbah, cth. 0.03 menambah toleransi 3%.",
            )}
          </p>
          <div className="el-fields">
            {field("cold", "Cold", "Sejuk", "°C")}
            {field("hot", "Hot", "Panas", "°C")}
            {field("tolerance", "Voc tolerance ±", "Toleransi Voc ±")}
            {field(
              "voltageFactor",
              "Voc safety factor",
              "Faktor keselamatan Voc",
            )}
            {field(
              "currentFactor",
              "Isc safety factor",
              "Faktor keselamatan Isc",
            )}
            {field("irradiance", "Front irradiance", "Sinaran hadapan", "W/m²")}
            {field("rear", "Rear / front", "Belakang / hadapan")}
            {textField("designSource", "Source / revision", "Sumber / semakan")}
          </div>
          <p>
            Voc(T) = {m.voc ?? "?"}{" "}
            {m.vocUnit === "relative" ? "× [1 + " : "+ ["}
            {m.betaVoc ?? "?"} × (T − 25)] · Vmp(T) = {m.vmp ?? "?"} × [1 +{" "}
            {m.betaVmp ?? "?"} × (T − 25)]
          </p>
          <p>
            {t("Current multiplier", "Pengganda arus")} = G / 1000 × (1 +{" "}
            {m.bifaciality ?? "?"} × {t("rear ratio", "nisbah belakang")})
          </p>
        </section>
      )}
      {tab === 3 && (
        <section>
          <h3>{t("Copper conductors", "Konduktor kuprum")}</h3>
          <p>
            {t(
              "One-way runs, per string and per inverter. AC at unity power factor. Use line-to-line voltage for three phases. Enter base ampacity from the installation method and local cable tables.",
              "Jarak sehala setiap rentetan dan penyongsang. Faktor kuasa AC satu. Gunakan voltan antara talian untuk tiga fasa. Masukkan keupayaan arus asas mengikut pemasangan dan jadual kabel tempatan.",
            )}
          </p>
          <div className="el-fields">
            {field("dcLength", "DC length", "Panjang DC", "m", false)}
            {field("acLength", "AC length", "Panjang AC", "m", false)}
            {field("dcSize", "DC area", "Luas DC", "mm²", false)}
            {field("acSize", "AC area", "Luas AC", "mm²", false)}
            {field("wireTemp", "Conductor", "Konduktor", "°C")}
            {field("gridV", "Grid", "Grid", "V")}
            {field("dcAmpacity", "DC ampacity", "Keupayaan DC", "A")}
            {field("acAmpacity", "AC ampacity", "Keupayaan AC", "A")}
            {field("grouping", "Grouping factor", "Faktor kumpulan")}
            {field("thermal", "Thermal derating", "Faktor suhu")}
            {field("fuse", "String fuse", "Fius rentetan", "A")}
            {textField("method", "Installation method", "Kaedah pemasangan")}
          </div>
          <p>
            R = 0.01724 × [1 + 0.00393 × (T − 20)] × L / A · ΔV ={" "}
            {i.phase === 3 ? "√3 (AC) / 2 (DC)" : "2"} × I × R
          </p>
          <div className="el-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t("Circuit", "Litar")}</th>
                  <th>R · Ω</th>
                  <th>I · A</th>
                  <th>ΔV · V</th>
                  <th>ΔV · %</th>
                  <th>I²R · W</th>
                </tr>
              </thead>
              <tbody>
                {[result.dcWire, result.acWire].map((w, j) => (
                  <tr key={j}>
                    <td>
                      {j
                        ? "AC · " + (i.phase ?? "?") + "φ"
                        : "DC · 2 × " + e.dcLength + " m"}
                    </td>
                    <td>{fmt(w.resistance, 4)}</td>
                    <td>{fmt(w.amps)}</td>
                    <td>{fmt(w.drop)}</td>
                    <td>{fmt(w.pct)}</td>
                    <td>{fmt(w.loss)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            {t(
              "Preliminary only. Review reverse current, overcurrent devices, disconnection, surge protection, earthing and grid anti-islanding with a competent person.",
              "Anggaran awal sahaja. Semak arus songsang, perlindungan arus lebih, pemutusan, perlindungan pusuan, pembumian dan anti-pulau grid bersama orang kompeten.",
            )}
          </p>
        </section>
      )}
      <details className="el-guidance">
        <summary>
          {t(
            "Programme checks for Peninsular Malaysia",
            "Semakan program Semenanjung Malaysia",
          )}
        </summary>
        <p>
          {t(
            "Solar ATAP · Confirm the supply category, capacity and assessment with the utility. The domestic connection confirmation thresholds are above 5 kW single phase or 15 kW three phase.",
            "Solar ATAP · Sahkan kategori bekalan, kapasiti dan penilaian dengan utiliti. Ambang semakan pengesahan sambungan domestik melebihi 5 kW satu fasa atau 15 kW tiga fasa.",
          )}
        </p>
        <p>
          {t(
            "SELCO · Prevent physical grid export. Confirm applicable storage, assessment and licensing requirements. A zero export price alone still allows power to flow to the grid.",
            "SELCO · Cegah eksport fizikal ke grid. Sahkan syarat storan, penilaian dan pelesenan. Harga eksport sifar sahaja masih membolehkan kuasa mengalir ke grid.",
          )}
        </p>
      </details>
      <p>
        {t(
          "Preliminary design. Have competent professionals review electrical, structural, fire access, protection and grid connection. For Peninsular Malaysia, check the applicable programme.",
          "Reka bentuk awal. Dapatkan semakan profesional kompeten bagi elektrik, struktur, akses kebakaran, perlindungan dan sambungan grid. Bagi Semenanjung Malaysia, semak program berkaitan.",
        )}{" "}
        <a
          href="https://www.seda.gov.my/reportal/atap/solar-atap-guidelines/"
          target="_blank"
          rel="noreferrer"
        >
          SEDA · Solar ATAP
        </a>{" "}
        /{" "}
        <a
          href="https://www.st.gov.my/sustainability/energy-transition-programmes/self-consumption-selco"
          target="_blank"
          rel="noreferrer"
        >
          ST · SELCO
        </a>
      </p>
    </div>
  );
}
