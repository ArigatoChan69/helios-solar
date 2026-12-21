import { isExampleSeries } from "./inputs";
import { useState } from "react";
import { fmt, Heatmap, months, Plot } from "./charts";
import { Csv, editor, Num, Disclaimer, type Props } from "./fields";
import "./simulation.css";
export { FinanceView } from "./FinanceView";

function Losses(data: Props) {
  const [index, setIndex] = useState(3);
  const { t } = editor(data);
  const { stages: s } = data.sim;
  const labels = [
    t("Incident equivalent", "Setara sinaran"),
    t("Beam shade", "Teduhan langsung"),
    t("Soiling", "Kotoran"),
    t("Temperature", "Suhu"),
    t("Mismatch", "Ketakpadanan"),
    t("DC cables", "Kabel DC"),
    t("Current limit", "Had arus"),
    t("Conversion", "Penukaran"),
    t("AC clipping", "Had kuasa AC"),
    t("AC cables", "Kabel AC"),
    t("Availability", "Ketersediaan"),
  ];
  const explain = [
    t(
      "Capacity × incident irradiation ÷ 1 kW/m²",
      "Kapasiti × sinaran tuju ÷ 1 kW/m²",
    ),
    t(
      "Unshaded fraction of direct light, with diffuse and reflected light retained",
      "Bahagian cahaya langsung tanpa teduhan serta cahaya serakan dan pantulan",
    ),
    "G_eff = (G_POA − G_shade) × (1 − " +
      fmt(data.project.settings.yield.soiling, 4) +
      ")",
    "P_DC = P_STC × G_eff / 1000 × [1 + γ × (T_cell − 25)]",
    t(
      "After thermal adjustment × (1 − mismatch)",
      "Selepas pelarasan haba × (1 − ketakpadanan)",
    ),
    t(
      "Matched DC × (1 − DC cable loss)",
      "DC sepadan × (1 − kehilangan kabel DC)",
    ),
    t(
      "Apply input and shared tracker limits to Imp × G_eff / 1000 per string",
      "Gunakan had input dan penjejak bersama pada Imp × G_eff / 1000 setiap rentetan",
    ),
    t(
      "DC input × inverter efficiency at this load",
      "Input DC × kecekapan penyongsang pada beban ini",
    ),
    t(
      "Sum of the lesser of converted power and rated AC for each inverter",
      "Jumlah kuasa lebih rendah antara kuasa penukaran dan kadaran AC setiap penyongsang",
    ),
    t(
      "Limited AC × (1 − AC cable loss)",
      "AC terhad × (1 − kehilangan kabel AC)",
    ),
    t("Delivered AC × availability", "AC dihantar × ketersediaan"),
  ];
  const max = Math.max(...s, 1);
  return (
    <section>
      <h3>{t("Energy balance", "Imbangan tenaga")}</h3>
      <p>
        {t(
          "Choose a stage to inspect its calculation.",
          "Pilih peringkat untuk menyemak kiraan.",
        )}
      </p>
      <div className="sy-loss">
        <small>{t("Stage", "Peringkat")}</small>
        <small>kWh</small>
        <small>Δ kWh</small>
      </div>
      {labels.map((label, i) => (
        <button
          key={label}
          className="sy-loss"
          aria-pressed={index === i}
          onClick={() => setIndex(i)}
        >
          <span>{label}</span>
          <span>{fmt(s[i], 0)}</span>
          <span>{i ? fmt(s[i] - s[i - 1], 1) : "—"}</span>
          <i style={{ width: (100 * s[i]) / max + "%" }} />
        </button>
      ))}
      <p aria-live="polite">
        <b>{labels[index]}</b> · {explain[index]}
      </p>
      {index > 0 && (
        <p>
          {fmt(s[index - 1], 2)} → {fmt(s[index], 2)} kWh ·{" "}
          {s[index - 1]
            ? fmt(100 * (s[index] / s[index - 1] - 1), 2) + "%"
            : "—"}
        </p>
      )}
    </section>
  );
}

export function SimulationView(data: Props) {
  const { project, sim, bm } = data;
  const { s, edit, t } = editor(data);
  const y = s.yield;
  const { module, inverter } = project.equipment;
  const w = y.mode === "import" ? y.weather : null;
  const labels = months(bm);
  const params = {
    albedo: t("Albedo", "Albedo"),
    soiling: t("Soiling", "Kotoran"),
    mismatch: t("Mismatch", "Ketakpadanan"),
    dcWire: t("DC cable loss", "Kehilangan kabel DC"),
    acWire: t("AC cable loss", "Kehilangan kabel AC"),
    availability: t("Availability", "Ketersediaan"),
  };
  return (
    <div className="sy-view">
      <div className="sy-line">
        <h2>{t("Energy simulation", "Simulasi tenaga")}</h2>
        <select
          aria-label={t("Simulation mode", "Mod simulasi")}
          value={y.mode}
          onChange={(e) =>
            edit("yield", { mode: e.target.value as typeof y.mode })
          }
        >
          <option value="quick">
            {t("Quick · monthly", "Pantas · bulanan")}
          </option>
          <option value="hourly">
            {t("Hourly · synthetic", "Setiap jam · sintetik")}
          </option>
          {y.weather && (
            <option value="import">
              {t("Imported", "Diimport")} · {y.weather.dt * 60} min
            </option>
          )}
        </select>
      </div>
      <Disclaimer>
        {w ? (
          <>
            {w.source} ·{" "}
            {isExampleSeries(w)
              ? t("Synthetic template", "Templat sintetik")
              : w.verified
                ? t("User reviewed", "Disemak pengguna")
                : t("Imported, unverified", "Diimport, belum disahkan")}{" "}
            · {w.rows.filter((r) => r[4]).length}{" "}
            {t("estimated intervals", "selang anggaran")}
          </>
        ) : y.mode === "quick" ? (
          t(
            "Synthetic estimate using one representative day per month. Use hourly mode for chronology.",
            "Anggaran sintetik menggunakan satu hari wakil setiap bulan. Gunakan mod setiap jam untuk kronologi.",
          )
        ) : (
          t(
            "Synthetic weather for design studies. No measured site data.",
            "Cuaca sintetik untuk kajian reka bentuk. Tiada data tapak terukur.",
          )
        )}{" "}
        · {sim.year} · Asia/Kuala_Lumpur
      </Disclaimer>
      <div className="sy-panes">
        <div>
          <section>
            <div className="sy-summary">
              <div>
                {t("Annual output", "Hasil tahunan")}
                <b>{fmt(sim.annual, 0)} kWh</b>
              </div>
              <div>
                {t("Specific yield", "Hasil khusus")}
                <b>{fmt(sim.specific, 0)} kWh/kWp</b>
              </div>
              <div>
                {t("Performance ratio", "Nisbah prestasi")}
                <b>{sim.pr === null ? "—" : fmt(sim.pr * 100) + "%"}</b>
              </div>
            </div>
            <h3>{t("Monthly generation", "Penjanaan bulanan")} · kWh AC</h3>
            <Plot labels={labels} values={sim.monthly} unit="kWh" />
            <details>
              <summary>{t("Monthly values", "Nilai bulanan")}</summary>
              <table>
                <thead>
                  <tr>
                    <th>{t("Month", "Bulan")}</th>
                    <th>kWh AC</th>
                  </tr>
                </thead>
                <tbody>
                  {labels.map((m, i) => (
                    <tr key={m}>
                      <td>{m}</td>
                      <td>{fmt(sim.monthly[i], 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
          <section>
            <Heatmap sim={sim} bm={bm} />
          </section>
          <section>
            <h3>
              {t("Irradiation by face", "Sinaran mengikut muka")} · kWh/m²
            </h3>
            <div className="sy-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t("Face", "Muka")}</th>
                    <th>kWp</th>
                    <th>{t("Beam", "Langsung")}</th>
                    <th>{t("Diffuse", "Serakan")}</th>
                    <th>{t("Ground", "Tanah")}</th>
                    <th>{t("Blocked", "Terhalang")}</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.faces.map((f) => (
                    <tr key={f.id}>
                      <td>
                        {project.design.faces.find((o) => o.id === f.id)?.name}
                      </td>
                      <td>{fmt(f.power, 2)}</td>
                      <td>{fmt(f.direct)}</td>
                      <td>{fmt(f.diffuse)}</td>
                      <td>{fmt(f.ground)}</td>
                      <td>{fmt(f.shaded)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {t(
                "Capacity-weighted incident POA",
                "POA tuju berwajaran kapasiti",
              )}{" "}
              = {fmt(sim.poa, 2)} kWh/m² · PR = {fmt(sim.annual, 2)} / (
              {fmt(sim.stc, 3)} × {fmt(sim.poa, 2)})
            </p>
          </section>
        </div>
        <div>
          <section>
            <h3>{t("Weather source", "Sumber cuaca")}</h3>
            {!w && (
              <Num
                label={t("Synthetic year", "Tahun sintetik")}
                value={y.year}
                min={1980}
                max={2100}
                integer
                set={(year) => edit("yield", { year })}
              />
            )}
            <details>
              <summary>{t("Import weather CSV", "Import CSV cuaca")}</summary>
              <Csv kind="weather" data={data} />
            </details>
          </section>
          <Losses {...data} />
          <section>
            <h3>{t("Model inputs", "Input model")}</h3>
            <div className="sy-fields">
              {(Object.keys(params) as (keyof typeof params)[]).map((k) => (
                <Num
                  key={k}
                  label={params[k]}
                  value={y[k]}
                  percent
                  set={(v) => edit("yield", { [k]: v })}
                />
              ))}
            </div>
            <p>
              {t(
                "Illustrative fractions. Edit cable loss here after checking Electrical.",
                "Pecahan contoh. Laraskan kehilangan kabel di sini selepas semakan Elektrik.",
              )}
            </p>
            <p>
              NOCT = {module.noct ?? 45} °C · γ ={" "}
              {fmt((module.gamma ?? -0.0035) * 100, 4)} %/°C · η ={" "}
              {inverter.curve.length
                ? t("curve", "lengkung")
                : fmt(100 * (inverter.efficiency ?? 0.96)) + "%"}
            </p>
            {(module.noct === null ||
              module.gamma === null ||
              (!inverter.curve.length && !inverter.efficiency)) && (
              <Disclaimer>
                {t(
                  "Missing data uses assumptions of 45 °C, −0.35%/°C or 96% respectively.",
                  "Data yang tiada menggunakan andaian 45 °C, −0.35%/°C atau 96% mengikut turutan.",
                )}
              </Disclaimer>
            )}
            {!sim.currentModel && (
              <Disclaimer>
                {t(
                  "Current limiting is incomplete. Check string allocation and current ratings.",
                  "Had arus tidak lengkap. Semak agihan rentetan dan kadaran arus.",
                )}
              </Disclaimer>
            )}
            <details>
              <summary>
                {t("Method and assumptions", "Kaedah dan andaian")}
              </summary>
              <p>
                {t(
                  "NOAA solar angles at interval midpoints. Azimuth runs clockwise from north. Isotropic sky and ground reflection. Direct shade uses sampled rays through vertical obstacles and the nearest tilted row. The model omits bypass diodes and treats mismatch separately.",
                  "Sudut suria NOAA di tengah selang. Azimut mengikut arah jam dari utara. Langit isotropik dan pantulan tanah. Teduhan langsung menggunakan sinar sampel melalui halangan tegak dan baris condong terdekat. Model mengabaikan diod pintas dan mengira ketakpadanan secara berasingan.",
                )}
              </p>
              <p>
                T_cell ≈ T_air + (NOCT − 20) × G_eff / 800 · E_AC = Σ P_AC × Δt
              </p>
            </details>
          </section>
        </div>
      </div>
    </div>
  );
}
