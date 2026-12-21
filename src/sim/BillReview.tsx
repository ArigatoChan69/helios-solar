import { useEffect, useRef, useState } from "react";
import { months } from "./charts";
import { editor, type Props } from "./fields";

export function BillReview(data: Props) {
  const { s, t, edit } = editor(data);
  const [month, select] = useState(0);
  const [suggestions, suggest] = useState<number[]>();
  const [draft, set] = useState("");
  const [busy, processing] = useState(false);
  const [error, fail] = useState(false);
  const scan = useRef<AbortController | null>(null);
  const labels = months(data.bm).slice(0, s.load.months);
  const index = Math.min(month, labels.length - 1);
  useEffect(
    () => () => {
      scan.current?.abort();
    },
    [],
  );
  const valid = !!draft && Number(draft) >= 0 && Number(draft) <= 1e9;
  return (
    <details>
      <summary>
        {t("Scan a bill locally", "Imbas bil secara setempat")} · OCR
      </summary>
      <div className="sy-csv">
        <p>
          {t(
            "Use a clear crop of the consumption line. Only the kWh value you approve enters this project. Images stay in memory.",
            "Gunakan keratan baris penggunaan yang jelas. Hanya nilai kWh yang anda luluskan masuk ke projek. Imej kekal dalam memori.",
          )}
        </p>
        <label>
          PNG / JPEG · ≤ 5 MB · ≤ 16 MP
          <input
            type="file"
            accept="image/png,image/jpeg"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              processing(true);
              fail(false);
              suggest(undefined);
              set("");
              const ctrl = new AbortController();
              scan.current = ctrl;
              const timeout = window.setTimeout(() => {
                if (scan.current === ctrl) {
                  ctrl.abort();
                  fail(true);
                  processing(false);
                }
              }, 45000);
              try {
                const { readBill } = await import("./ocr");
                const values = await readBill(file, ctrl.signal);
                if (!ctrl.signal.aborted) {
                  suggest(values);
                  set(values[0]?.toString() ?? "");
                }
              } catch {
                if (!ctrl.signal.aborted) fail(true);
              } finally {
                window.clearTimeout(timeout);
                if (!ctrl.signal.aborted) processing(false);
              }
            }}
          />
        </label>
        {busy && (
          <div className="sy-line">
            <span role="status">
              {t("Scanning locally…", "Mengimbas secara setempat…")}
            </span>
            <button
              onClick={() => {
                scan.current?.abort();
                scan.current = null;
                processing(false);
              }}
            >
              {t("Cancel", "Batal")}
            </button>
          </div>
        )}
        {error && (
          <p role="alert">
            {t(
              "Cannot read this image. Enter consumption manually.",
              "Imej tidak dapat dibaca. Masukkan penggunaan secara manual.",
            )}
          </p>
        )}
        {suggestions && (
          <>
            <p>
              {suggestions.length
                ? t(
                    "Verify the month and usage on the original bill.",
                    "Sahkan bulan dan penggunaan pada bil asal.",
                  )
                : t(
                    "No kWh value detected. Enter the reading manually.",
                    "Tiada nilai kWh dikesan. Masukkan bacaan secara manual.",
                  )}
            </p>
            {suggestions.length > 1 && (
              <label>
                {t("Possible readings", "Bacaan yang mungkin")}
                <select value={draft} onChange={(e) => set(e.target.value)}>
                  {suggestions.map((v) => (
                    <option key={v} value={v}>
                      {v} kWh
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="sy-fields">
              <label>
                {t("Bill month", "Bulan bil")}
                <select value={index} onChange={(e) => select(+e.target.value)}>
                  {labels.map((m, i) => (
                    <option value={i} key={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Reviewed usage", "Penggunaan disemak")} (kWh)
                <input
                  type="number"
                  value={draft}
                  min={0}
                  max={1e9}
                  step="any"
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            </div>
            <div className="sy-line">
              <button
                onClick={() => {
                  suggest(undefined);
                  set("");
                }}
              >
                {t("Discard", "Buang")}
              </button>
              <button
                className="primary"
                disabled={!valid}
                onClick={() => {
                  if (
                    valid &&
                    edit("load", {
                      bills: s.load.bills.map((v, i) =>
                        i === index ? Number(draft) : v,
                      ),
                    })
                  ) {
                    suggest(undefined);
                    set("");
                  }
                }}
              >
                {t("Apply to", "Guna untuk")} {labels[index]} ·{" "}
                {s.load.bills[index]} → {draft} kWh
              </button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
