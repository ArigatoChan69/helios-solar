import { isExampleSeries } from "./inputs";
import { BillReview } from "./BillReview";
import { useMemo } from "react";
import { fmt, months, Plot, myr } from "./charts";
import { finance, compatible, usableBattery } from "./finance";
import { Csv, editor, Num, Disclaimer, type Props } from "./fields";

function Tariffs(data: Props) {
  const { s, edit, t } = editor(data);
  const tariff = s.tariff;
  const fields = {
    peak: t("Peak RM/kWh", "Puncak RM/kWh"),
    offPeak: t("Off-peak RM/kWh", "Luar puncak RM/kWh"),
    demand: t("Demand RM/kW/mo", "Permintaan RM/kW/bln"),
    fixed: t("Fixed RM/mo", "Tetap RM/bln"),
    tax: t("Tax", "Cukai"),
    exportRate: t("Export RM/kWh", "Eksport RM/kWh"),
    exportCap: t("Export cap kW", "Had eksport kW"),
  };
  const info = {
    scheme: t("Scheme", "Skim"),
    revision: t("Revision", "Semakan"),
    source: t("Source", "Sumber"),
    effective: t("Effective from", "Tarikh kuat kuasa"),
  };
  function patch(v: Partial<typeof tariff>) {
    return edit("tariff", { ...v, verified: false });
  }
  const canConfirm =
    tariff.source !== "HELIOS demo" && tariff.scheme !== "Example TOU";
  return (
    <section>
      <div className="sy-line">
        <h3>{t("Tariff schedule", "Jadual tarif")}</h3>
        <span>
          {tariff.verified && canConfirm
            ? t("User reviewed", "Disemak pengguna")
            : t("Unverified", "Belum disahkan")}
        </span>
      </div>
      <div className="sy-fields">
        {(Object.keys(info) as (keyof typeof info)[]).map((k) => (
          <label key={k}>
            {info[k]}
            <input
              key={tariff[k]}
              type={k === "effective" ? "date" : "text"}
              defaultValue={tariff[k]}
              maxLength={160}
              onBlur={(e) => {
                const v = e.target.value;
                if (v !== tariff[k] && !patch({ [k]: v }))
                  e.target.value = tariff[k];
              }}
            />
          </label>
        ))}
        <Num
          label={t("Peak starts (h)", "Mula puncak (j)")}
          value={tariff.start}
          integer
          max={tariff.end - 1}
          set={(start) => patch({ start })}
        />
        <Num
          label={t("Peak ends (h)", "Tamat puncak (j)")}
          value={tariff.end}
          integer
          min={tariff.start + 1}
          max={24}
          set={(end) => patch({ end })}
        />
        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
          <Num
            key={k}
            label={fields[k]}
            value={tariff[k]}
            percent={k === "tax"}
            set={(v) => patch({ [k]: v })}
          />
        ))}
        <label>
          {t("Export rule", "Peraturan eksport")}
          <select
            value={tariff.exportRule}
            onChange={(e) =>
              patch({ exportRule: e.target.value as typeof tariff.exportRule })
            }
          >
            <option value="none">{t("No export", "Tanpa eksport")}</option>
            <option value="monthly">
              {t("Monthly credit", "Kredit bulanan")}
            </option>
            <option value="sell">{t("Sell surplus", "Jual lebihan")}</option>
          </select>
        </label>
      </div>
      <p>
        {t(
          "All days use the same rates. Tax applies before credits. Monthly credit cannot exceed the month’s imported energy charge. Demand uses the highest interval kW per month.",
          "Kadar sama setiap hari. Cukai sebelum kredit. Kredit bulanan terhad kepada caj tenaga diimport bulan itu. Permintaan berdasarkan kW selang tertinggi bulanan.",
        )}
      </p>
      {canConfirm && (
        <label className="sy-check">
          <input
            type="checkbox"
            checked={tariff.verified}
            onChange={(e) => edit("tariff", { verified: e.target.checked })}
          />
          {t(
            "I reviewed the rates against this source",
            "Saya menyemak kadar berdasarkan sumber ini",
          )}
        </label>
      )}
    </section>
  );
}

function Storage(data: Props) {
  const { s, edit, t } = editor(data);
  const b = s.battery;
  const inverter = data.project.equipment.inverter;
  const models = inverter.batteries
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const ok = compatible(data.project);
  const fields = {
    capacity: t("Capacity kWh", "Kapasiti kWh"),
    reserve: t("Reserve", "Rizab"),
    charge: t("Charge kW", "Cas kW"),
    discharge: t("Discharge kW", "Nyahcas kW"),
    chargeEff: t("Charge efficiency", "Kecekapan cas"),
    dischargeEff: t("Discharge efficiency", "Kecekapan nyahcas"),
    cost: t("Battery cost RM", "Kos bateri RM"),
  };
  return (
    <section>
      <div className="sy-line">
        <h3>{t("Battery storage", "Simpanan bateri")}</h3>
        <label className="sy-check">
          <input
            type="checkbox"
            checked={b.enabled}
            disabled={!ok && !b.enabled}
            onChange={(e) => edit("battery", { enabled: e.target.checked })}
          />
          {t("Hybrid", "Hibrid")}
        </label>
      </div>
      {inverter.hybrid && models.length > 0 && (
        <label>
          {t("Compatible model", "Model serasi")}
          <select
            value={b.model}
            onChange={(e) => edit("battery", { model: e.target.value })}
          >
            {!ok && (
              <option value={b.model} disabled>
                {b.model}
              </option>
            )}
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      {!ok && (
        <Disclaimer>
          {t(
            "Choose a hybrid inverter and a listed battery. Dispatch disabled.",
            "Pilih penyongsang hibrid dan bateri tersenarai. Operasi bateri dimatikan.",
          )}
        </Disclaimer>
      )}
      {b.enabled && ok && !usableBattery(data.project) && (
        <Disclaimer>
          {t(
            "Set positive capacity and charge and discharge power. Reserve must be below 100%. Dispatch disabled.",
            "Tetapkan kapasiti, kuasa cas dan kuasa nyahcas positif. Rizab mesti di bawah 100%. Operasi bateri dimatikan.",
          )}
        </Disclaimer>
      )}
      {b.enabled && ok && (
        <>
          <div className="sy-fields">
            {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
              <Num
                key={k}
                label={fields[k]}
                value={b[k]}
                min={k.endsWith("Eff") ? 0.01 : 0}
                percent={k === "reserve" || k.endsWith("Eff")}
                set={(v) => edit("battery", { [k]: v })}
              />
            ))}
          </div>
          <p>
            {t(
              "AC bus estimate. Starts at reserve, charges only from PV surplus and discharges only into unmet demand. No grid charging.",
              "Anggaran bas AC. Bermula pada rizab, cas hanya daripada lebihan PV dan nyahcas hanya untuk kekurangan bekalan. Tiada pengecasan grid.",
            )}
          </p>
        </>
      )}
    </section>
  );
}

function Costs(data: Props) {
  const { s, edit, t } = editor(data);
  const c = s.cash;
  const fields = {
    mounting: t("Mount / module", "Lekapan / modul"),
    wiring: t("Wiring", "Pendawaian"),
    labour: t("Labour", "Buruh"),
    logistics: t("Logistics", "Logistik"),
    overhead: t("Overhead", "Overhed"),
    markup: t("Markup", "Tokokan"),
    discount: t("Discount", "Diskaun"),
    maintenance: t("Annual O&M", "O&M tahunan"),
    replacement: t("Replacement", "Penggantian"),
    replaceYear: t("Replacement year", "Tahun penggantian"),
    years: t("Horizon (years)", "Tempoh (tahun)"),
    interest: t("Discount rate", "Kadar diskaun"),
    degradation: t("AC degradation / yr", "Susut AC / thn"),
  };
  const e = data.project.equipment;
  return (
    <section>
      <h3>{t("Private costing", "Kos dalaman")} · RM</h3>
      <p>
        {e.module.name} · {data.layout.panels.length} × {myr(e.module.price)}
        <br />
        {e.inverter.name} · {e.count} × {myr(e.inverter.price)}
      </p>
      <div className="sy-fields">
        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => {
          const percent = [
            "markup",
            "discount",
            "interest",
            "degradation",
          ].includes(k);
          const year = ["replaceYear", "years"].includes(k);
          return (
            <Num
              key={k}
              label={fields[k]}
              value={c[k]}
              integer={year}
              min={year ? 1 : 0}
              max={year ? 60 : k === "markup" ? 1e9 : percent ? 1 : 1e9}
              percent={percent}
              set={(v) => edit("cash", { [k]: v })}
            />
          );
        })}
      </div>
      <p>
        {t(
          "Catalogue prices come from Library. Price = total costs × (1 + markup) × (1 − discount).",
          "Harga katalog daripada Pustaka. Harga = jumlah kos × (1 + tokokan) × (1 − diskaun).",
        )}
      </p>
    </section>
  );
}

export function FinanceView(data: Props) {
  const { project, layout, sim, bm } = data;
  const { s, t, edit } = editor(data);
  const f = useMemo(
    () => finance(project, layout, sim),
    [project, layout, sim],
  );
  const m = months(bm);
  const load = s.load;
  const net = f.cashflows.reduce<number[]>((a, v, i) => {
    a.push((a[i - 1] ?? 0) + v / (1 + s.cash.interest) ** i);
    return a;
  }, []);
  const balance = [
    [t("Demand", "Permintaan"), f.demand],
    [t("PV generated", "PV dijana"), sim.annual],
    [t("Grid import", "Import grid"), f.bought],
    [t("Export", "Eksport"), f.exported],
    [t("Curtailed", "Dihadkan"), f.curtailed],
    [t("Battery input", "Input bateri"), f.charge],
    [t("Battery output", "Output bateri"), f.discharge],
    [t("Battery losses", "Kehilangan bateri"), f.loss],
    [t("Stored change", "Perubahan simpanan"), f.stored],
  ] as const;
  return (
    <div className="sy-view">
      <div className="sy-line">
        <h2>{t("Project economics", "Ekonomi projek")}</h2>
        <span>
          {s.tariff.scheme} · {s.tariff.revision} · {s.tariff.effective}
        </span>
      </div>
      <Disclaimer>
        {t(
          "Private feasibility estimate only. Verify equipment, resource, metered demand and tariff rules before quoting a customer.",
          "Anggaran awal dalaman sahaja. Sahkan peralatan, sumber suria, permintaan bermeter dan peraturan tarif sebelum sebut harga pelanggan.",
        )}
      </Disclaimer>
      {!f.complete && (
        <p role="alert">
          {!layout.panels.length
            ? t(
                "Place modules before pricing the design.",
                "Letakkan modul sebelum mengira harga reka bentuk.",
              )
            : s.battery.enabled && !usableBattery(project)
              ? t(
                  "Storage is unavailable. Bills below show PV only. Review battery settings or turn off Hybrid.",
                  "Simpanan tidak tersedia. Bil di bawah hanya menggunakan PV. Semak tetapan bateri atau matikan Hibrid.",
                )
              : t(
                  "Incomplete cost. Check equipment prices in Library.",
                  "Kos tidak lengkap. Semak harga peralatan di Pustaka.",
                )}
        </p>
      )}
      <div className="sy-panes">
        <div>
          <section>
            <div className="sy-summary">
              <div>
                {t("Sale price", "Harga jualan")}
                <b>RM {f.complete ? myr(f.price) : "—"}</b>
              </div>
              <div>
                {t("Year 1 savings", "Penjimatan tahun 1")}
                <b>RM {f.complete ? myr(f.savings) : "—"}</b>
              </div>
              <div>
                {t("Simple payback", "Pulang modal mudah")}
                <b>
                  {f.payback !== null
                    ? fmt(f.payback, 2) + t(" years", " tahun")
                    : "—"}
                </b>
              </div>
            </div>
            <h3>
              {t(
                "Cumulative discounted cash flow",
                "Aliran tunai terdiskaun terkumpul",
              )}{" "}
              · RM
            </h3>
            {f.complete && (
              <Plot
                labels={net.map((_, i) => String(i))}
                values={net}
                unit="RM"
                line
              />
            )}
            <div className="sy-line">
              <b>NPV · RM {f.complete ? myr(f.npv) : "—"}</b>
              <b>IRR · {f.irr !== null ? fmt(f.irr * 100, 2) + "%" : "—"}</b>
              <b>
                {t("Margin", "Margin")} ·{" "}
                {f.complete && f.margin !== null
                  ? fmt(f.margin * 100) + "%"
                  : "—"}
              </b>
            </div>
            {f.savings <= 0 && (
              <p>
                {t(
                  "No simple payback with non-positive savings.",
                  "Tiada pulang modal mudah jika penjimatan tidak positif.",
                )}
              </p>
            )}
            {f.irr === null && (
              <p>
                {t(
                  "IRR requires a known initial investment and a unique solution within the model range.",
                  "IRR memerlukan pelaburan awal yang diketahui dan penyelesaian unik dalam julat model.",
                )}
              </p>
            )}
            <p>
              {t(
                "Year 1 net = previous bill − new bill − O&M − replacement. Simple payback = sale price ÷ year 1 net. Future years repeat dispatch with degraded AC output and fixed rates.",
                "Bersih tahun 1 = bil lama − bil baharu − O&M − penggantian. Pulang modal mudah = harga jualan ÷ bersih tahun 1. Tahun berikutnya menggunakan output AC susut dan kadar tetap.",
              )}
            </p>
            <p>
              {t("Sensitivity to AC energy", "Kepekaan terhadap tenaga AC")} ·
              −10% → RM {fmt(f.range[0], 0)} · +10% → RM {fmt(f.range[1], 0)}
            </p>
            {f.complete && (
              <details>
                <summary>
                  {t("Cash flow by year", "Aliran tunai mengikut tahun")}
                </summary>
                <div className="sy-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t("Year", "Tahun")}</th>
                        <th>RM</th>
                        <th>{t("Discounted", "Terdiskaun")}</th>
                        <th>{t("Cumulative", "Terkumpul")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {net.map((v, i) => (
                        <tr key={i}>
                          <td>{i}</td>
                          <td>{myr(f.cashflows[i])}</td>
                          <td>{myr(v - (net[i - 1] ?? 0))}</td>
                          <td>{myr(v)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </section>
          <section>
            <div className="sy-line">
              <h3>{t("Annual bill", "Bil tahunan")}</h3>
              <b>
                RM {myr(f.before)} → RM {myr(f.after)}
              </b>
            </div>
            {!f.interval && (
              <Disclaimer>
                {t(
                  "Monthly bills cannot identify actual daytime use. At 25% and 70% daytime demand, modelled savings are",
                  "Bil bulanan tidak menentukan penggunaan siang sebenar. Dengan penggunaan siang 25% dan 70%, anggaran penjimatan ialah",
                )}{" "}
                RM {fmt(f.overlap[0], 0)} / RM {fmt(f.overlap[1], 0)}.
              </Disclaimer>
            )}
            {load.series && f.interval && (
              <p>
                {t("Interval load", "Beban selang")} · {load.series.year} ·{" "}
                {load.series.dt * 60} min ·{" "}
                {isExampleSeries(load.series)
                  ? t("Synthetic template", "Templat sintetik")
                  : load.series.verified
                    ? t("User reviewed", "Disemak pengguna")
                    : t("Unverified", "Belum disahkan")}
              </p>
            )}
            {load.series && !f.interval && (
              <p role="alert">
                {t(
                  "Load year or interval differs from weather. Using monthly bills.",
                  "Tahun atau selang beban berbeza daripada cuaca. Bil bulanan digunakan.",
                )}
              </p>
            )}
            {!f.interval && (
              <>
                <div className="sy-fields">
                  <label>
                    {t("History (months)", "Sejarah (bulan)")}
                    <select
                      value={load.months}
                      onChange={(e) =>
                        edit("load", {
                          months: Number(e.target.value) as 6 | 12,
                        })
                      }
                    >
                      <option>6</option>
                      <option>12</option>
                    </select>
                  </label>
                  <Num
                    label={t("Use 08–18 h", "Penggunaan 08–18 j")}
                    value={load.daytime}
                    percent
                    set={(daytime) => edit("load", { daytime })}
                  />
                </div>
                {load.months === 6 && (
                  <p>
                    {t(
                      "January to June repeated for the next six months.",
                      "Januari hingga Jun diulang untuk enam bulan berikutnya.",
                    )}
                  </p>
                )}
                <div className="sy-bills">
                  {m.slice(0, load.months).map((month, i) => (
                    <Num
                      key={i}
                      label={month + " kWh"}
                      value={load.bills[i]}
                      set={(v) =>
                        edit("load", {
                          bills: load.bills.map((a, j) => (i === j ? v : a)),
                        })
                      }
                    />
                  ))}
                </div>
                <BillReview key={project.id} {...data} />
              </>
            )}
            <details>
              <summary>
                {t("Interval load CSV", "CSV beban selang")}
                {load.series ? " · " + load.series.source : ""}
              </summary>
              <Csv data={data} kind="load" />
            </details>
            <details>
              <summary>
                {t("Monthly bills and credits", "Bil dan kredit bulanan")} · RM
              </summary>
              <div className="sy-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Month", "Bulan")}</th>
                      <th>{t("Before", "Sebelum")}</th>
                      <th>{t("After", "Selepas")}</th>
                      <th>{t("Credit", "Kredit")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.rows.map((r, i) => (
                      <tr key={i}>
                        <td>{m[i]}</td>
                        <td>{myr(r.before)}</td>
                        <td>{myr(r.after)}</td>
                        <td>{myr(r.credit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
          <section>
            <h3>{t("AC energy balance", "Imbangan tenaga AC")} · kWh</h3>
            <table>
              <tbody>
                {balance.map(([label, n]) => (
                  <tr key={label}>
                    <th>{label}</th>
                    <td>{fmt(n, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
        <div>
          <Storage {...data} />
          <Tariffs {...data} />
          <Costs {...data} />
        </div>
      </div>
    </div>
  );
}
