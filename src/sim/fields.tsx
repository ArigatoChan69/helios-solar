import { useRef, useState } from "react";
import type { Project, Layout } from "../model";
import type { Simulation, Settings } from "./core";
import {
  headers,
  days,
  parseCSV,
  settingsSchema,
  isExampleSeries,
} from "./inputs";
import { sun, synthetic } from "./solar";
import { download } from "../project";

export type Props = {
  project: Project;
  layout: Layout;
  sim: Simulation;
  update: (patch: Partial<Project>) => void;
  bm: boolean;
};

export function Num({
  label,
  value,
  set,
  percent = false,
  min = 0,
  max = percent ? 1 : 1e9,
  integer = false,
}: {
  label: string;
  value: number;
  set: (v: number) => void;
  percent?: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
}) {
  const factor = percent ? 100 : 1;
  const display = String(Number((factor * value).toPrecision(12)));
  return (
    <label>
      {label}
      {percent ? " (%)" : ""}
      <input
        type="number"
        min={min * factor}
        max={max * factor}
        step={integer ? 1 : "any"}
        key={display}
        defaultValue={display}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.value = display;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const v = e.currentTarget.valueAsNumber / factor;
          if (
            !e.currentTarget.value ||
            !e.currentTarget.validity.valid ||
            !Number.isFinite(v)
          )
            e.currentTarget.value = display;
          else if (e.currentTarget.value !== display) set(v);
        }}
      />
    </label>
  );
}
export function Disclaimer({ children }: { children: React.ReactNode }) {
  return <p className="sy-note">{children}</p>;
}
export function editor({ project, update, bm }: Props) {
  const s = project.settings;
  function edit<K extends keyof Settings>(key: K, patch: Partial<Settings[K]>) {
    // The project parser validates the whole record. Do not parse every year of
    // weather and load data a second time when only a tariff field changed.
    const result = settingsSchema.shape[key].safeParse({ ...s[key], ...patch });
    if (result.success) update({ settings: { ...s, [key]: result.data } });
    return result.success;
  }
  return { s, edit, t: (en: string, my: string) => (bm ? my : en) };
}

export function Csv({ data, kind }: { data: Props; kind: "weather" | "load" }) {
  const [error, setError] = useState("");
  const source = useRef<HTMLInputElement>(null);
  const { project, sim } = data;
  const { s, edit, t } = editor(data);
  const weather = kind === "weather";
  const current = weather ? s.yield.weather : s.load.series;
  const [step, select] = useState(sim.dt);
  const example = current && isExampleSeries(current);
  const misaligned =
    !weather && current && (current.year !== sim.year || current.dt !== sim.dt);
  const pending = useRef(0);
  const latest = useRef(project);
  latest.current = project;
  function template() {
    const start = Date.UTC(sim.year, 0, 1);
    const n = days(sim.year);
    let csv = headers[kind] + "\n";
    for (let i = 0; i < (n * 24) / step; i++) {
      const time = new Date(start + i * step * 3600000)
        .toISOString()
        .slice(0, 16);
      const hour = ((i + 0.5) * step) % 24;
      const day = 1 + Math.floor((i * step) / 24);
      const pos = sun(project.site.lat, project.site.lon, day, hour, n);
      const sky = synthetic(pos.altitude, day, hour);
      const values = weather
        ? [sky.ghi, sky.dni, sky.dhi, sky.temp]
            .map((v) => v.toFixed(3))
            .join(",") + ",1"
        : hour < 8 || hour >= 18
          ? "0.8"
          : "1.2";
      csv += time + "," + values + "\n";
    }
    download("synthetic-" + kind + "-" + sim.year + ".csv", csv, "text/csv");
  }
  return (
    <div className="sy-csv">
      <p>
        {t(
          "One complete year in local time, starting Jan 1 at 00:00. No gaps or duplicates.",
          "Setahun penuh dalam waktu tempatan, mulai 1 Jan 00:00. Tiada jurang atau pendua.",
        )}{" "}
        <b>Asia/Kuala_Lumpur</b> · ≤ 4 MB
      </p>
      <code>{headers[kind]}</code>
      {weather ? (
        <p>
          {t(
            "Flag estimated rows with 1, other rows with 0. Intervals start at the given time.",
            "Tanda 1 untuk anggaran dan 0 untuk baris lain. Selang bermula pada waktu diberi.",
          )}
        </p>
      ) : (
        <p>
          {t(
            "Match the weather year and interval. Enter mean power in kW.",
            "Padankan tahun dan selang cuaca. Masukkan kuasa purata dalam kW.",
          )}
        </p>
      )}
      <div className="sy-line">
        <select
          aria-label={t("Template interval", "Selang templat")}
          value={step}
          onChange={(e) => select(Number(e.target.value) as 1 | 0.25)}
        >
          <option value={1}>60 min</option>
          <option value={0.25}>15 min</option>
        </select>
        <button onClick={template}>
          {t("Synthetic CSV template", "Templat CSV sintetik")} · {sim.year}
        </button>
      </div>
      <label>
        {t("Source and revision", "Sumber dan semakan")}
        <input
          maxLength={160}
          placeholder={t("Required before import", "Diperlukan sebelum import")}
          ref={source}
        />
      </label>
      <label>
        {t("Import local CSV", "Import CSV tempatan")}
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const request = ++pending.current;
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const name = source.current?.value.trim();
            if (
              !name ||
              !f.name.toLowerCase().endsWith(".csv") ||
              f.size > 4e6
            ) {
              setError(
                t(
                  "Check source, extension and size.",
                  "Semak sumber, sambungan dan saiz.",
                ),
              );
              return;
            }
            try {
              const csv = await f.text();
              if (!source.current || pending.current !== request) return;
              if (latest.current !== project) {
                setError(
                  t(
                    "The design changed. Import the file again.",
                    "Reka bentuk berubah. Import fail sekali lagi.",
                  ),
                );
                return;
              }
              if (weather)
                edit("yield", {
                  mode: "import",
                  weather: parseCSV(csv, name, "weather"),
                });
              else edit("load", { series: parseCSV(csv, name, "load") });
              setError("");
            } catch (err) {
              setError(
                t(
                  "Invalid file, check source and line ",
                  "Fail tidak sah, semak sumber dan baris ",
                ) +
                  (err instanceof Error && /^\d+$/.test(err.message)
                    ? err.message
                    : "1"),
              );
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {current && (
        <>
          <p>
            {current.source} · {current.year} · {current.dt * 60} min ·{" "}
            {current.rows.length} {t("rows", "baris")}
          </p>
          {example && (
            <Disclaimer>
              {t(
                "Synthetic template detected. Use an independent source before verification.",
                "Templat sintetik dikesan. Gunakan sumber bebas sebelum pengesahan.",
              )}
            </Disclaimer>
          )}
          <label className="sy-check">
            <input
              type="checkbox"
              disabled={!!example || !!misaligned}
              checked={current.verified}
              onChange={(e) => {
                const verified = e.target.checked;
                if (weather && s.yield.weather)
                  edit("yield", { weather: { ...s.yield.weather, verified } });
                if (!weather && s.load.series)
                  edit("load", { series: { ...s.load.series, verified } });
              }}
            />
            {t(
              "I checked the source, intervals, units and quality flags",
              "Saya menyemak sumber, selang, unit dan tanda kualiti",
            )}
          </label>
          <button
            onClick={() =>
              weather
                ? edit("yield", { weather: null, mode: "hourly" })
                : edit("load", { series: null })
            }
          >
            {t("Remove import", "Buang import")}
          </button>
        </>
      )}
    </div>
  );
}
