import { useEffect, useMemo, useRef, useState } from "react";
import { init, use } from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { TooltipComponent, GridComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { Simulation } from "./core";
use([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

export function Plot({
  labels,
  values,
  unit,
  line = false,
}: {
  labels: string[];
  values: number[];
  unit: string;
  line?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    const chart = init(host);
    chart.setOption({
      animation: false,
      grid: { left: 4, right: 10, top: 12, bottom: 5 },
      xAxis: {
        type: "category",
        data: labels,
        boundaryGap: !line,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#d9e1e5" } },
        axisLabel: { fontSize: 11, color: "#495863", hideOverlap: true },
      },
      yAxis: {
        type: "value",
        splitNumber: 4,
        axisLabel: { fontSize: 11, color: "#495863" },
        splitLine: { lineStyle: { color: "#e8edf1" } },
      },
      tooltip: {
        trigger: "axis",
        renderMode: "richText",
        confine: true,
        axisPointer: { type: "shadow" },
        valueFormatter: (v: number) => v.toFixed(2) + " " + unit,
      },
      series: [
        {
          type: line ? "line" : "bar",
          data: values,
          showSymbol: false,
          barMaxWidth: 54,
          itemStyle: { color: "#245989", borderRadius: [3, 3, 0, 0] },
          emphasis: { itemStyle: { color: "#e7732a" } },
          lineStyle: { width: 2 },
          areaStyle: line ? { opacity: 0.08 } : undefined,
        },
      ],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(host);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, [labels, values, unit, line]);
  return <div className="sy-plot" ref={ref} aria-hidden="true" />;
}

export const fmt = (n: number | null, d = 1) =>
  n === null ? "—" : n.toLocaleString("en-MY", { maximumFractionDigits: d });
export const myr = (v: number | null) =>
  v === null
    ? "—"
    : v.toLocaleString("en-MY", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const months = (bm: boolean) =>
  (bm
    ? "Jan Feb Mac Apr Mei Jun Jul Ogo Sep Okt Nov Dis"
    : "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"
  ).split(" ");
const stamp = (h: number) =>
  String(Math.floor(h)).padStart(2, "0") +
  ":" +
  String((h * 60) % 60).padStart(2, "0");
export function Heatmap({ sim, bm }: { sim: Simulation; bm: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [selected, choose] = useState(80);
  const count = 24 / sim.dt;
  const n = sim.ac.length / count;
  const day = Math.min(selected, n);
  const values = useMemo(
    () => sim.ac.slice((day - 1) * count, day * count),
    [sim, day, count],
  );
  const labels = useMemo(
    () => values.map((_, i) => stamp(i * sim.dt)),
    [values, sim.dt],
  );
  const t = (en: string, my: string) => (bm ? my : en);
  const peak = sim.ac.reduce((a, b) => Math.max(a, b), 0);
  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext("2d");
    if (!c) return;
    for (let d = 0; d < n; d++)
      for (let i = 0; i < count; i++) {
        const a = sim.ac[d * count + i] / (peak || 1);
        c.fillStyle =
          a > 0
            ? "rgb(" +
              (21 + 234 * a) +
              "," +
              (55 + 98 * a) +
              "," +
              (100 - 62 * a) +
              ")"
            : "#e7edf1";
        c.fillRect(d, i, 1, 1);
      }
    c.fillStyle = "#182a3e";
    c.fillRect(day - 1, 0, 1, count);
  }, [sim, day, count, n, peak]);
  const date = new Date(Date.UTC(sim.year, 0, day)).toLocaleDateString(
    bm ? "ms-MY" : "en-MY",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
  return (
    <>
      <div className="sy-line">
        <h3>{t("Annual power map", "Peta kuasa tahunan")}</h3>
        <span>0 – {fmt(peak, 2)} kW AC</span>
      </div>
      <div className="sy-map">
        <div>
          <small>00</small>
          <small>06</small>
          <small>12</small>
          <small>18</small>
        </div>
        <canvas
          ref={ref}
          width={n}
          height={count}
          aria-hidden="true"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            choose(
              Math.max(
                1,
                Math.min(
                  n,
                  1 + Math.floor((n * (e.clientX - r.left)) / r.width),
                ),
              ),
            );
          }}
        />
      </div>
      <div className="sy-months">
        {months(bm).map((m) => (
          <span key={m}>{m}</span>
        ))}
      </div>
      <label className="sy-slider">
        <span>{date}</span>
        <input
          type="range"
          min={1}
          max={n}
          value={day}
          aria-label={t("Day of year", "Hari dalam tahun")}
          onChange={(e) => choose(Number(e.target.value))}
        />
        <span>
          {fmt(
            values.reduce((a, b) => a + b * sim.dt, 0),
            2,
          )}{" "}
          kWh
        </span>
      </label>
      <Plot labels={labels} values={values} unit="kW" line />
      <details>
        <summary>
          {t("Local time and AC power", "Waktu tempatan dan kuasa AC")}
        </summary>
        <div className="sy-scroll">
          <table>
            <thead>
              <tr>
                <th>Asia/Kuala_Lumpur</th>
                <th>kW</th>
                <th>kWh</th>
              </tr>
            </thead>
            <tbody>
              {values.map((v, i) => (
                <tr key={i}>
                  <td>{labels[i]}</td>
                  <td>{fmt(v, 3)}</td>
                  <td>{fmt(v * sim.dt, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
