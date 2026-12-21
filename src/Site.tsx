import { useState, useRef, useEffect } from "react";
import { MapPin, Search } from "lucide-react";
import { checkImage } from "./raster";
import { dist } from "./project";
import type { Point, Site } from "./model";
import { Dialog, tr, NumberField, type Editor } from "./ui";
import { z } from "zod";

export function coordinate(s: string, lat: boolean) {
  const nums = s
    .trim()
    .toUpperCase()
    .match(
      /^([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*(?:(\d{1,2})['′ ]+\s*(\d{1,2}(?:\.\d+)?)["″]?)?\s*([NSEW]?)$/,
    );
  if (
    !nums ||
    +nums[2] >= 60 ||
    +nums[3] >= 60 ||
    (nums[4] && (!(lat ? "NS" : "EW").includes(nums[4]) || +nums[1] < 0))
  )
    return NaN;
  const sign = nums[1].startsWith("-") || /[SW]/.test(nums[4]) ? -1 : 1;
  const v =
    sign * (Math.abs(+nums[1]) + (+nums[2] || 0) / 60 + (+nums[3] || 0) / 3600);
  return Math.abs(v) <= (lat ? 90 : 180) ? v : NaN;
}
function Locator({
  lat,
  lon,
  set,
  t,
}: {
  lat: number;
  lon: number;
  set: (a: number, b: number) => void;
  t: ReturnType<typeof tr>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let dispose: (() => void) | undefined,
      cancel = false;
    Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl.css"),
    ])
      .then(([gl]) => {
        if (cancel || !el.current) return;
        const map = new gl.Map({
          container: el.current,
          center: [lon, lat],
          zoom: 16,
          maxZoom: 19,
          style: {
            version: 8,
            sources: {
              osm: {
                type: "raster",
                tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
                tileSize: 256,
                maxzoom: 19,
                attribution:
                  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
              },
            },
            layers: [{ id: "map", type: "raster", source: "osm" }],
          },
        });
        dispose = () => map.remove();
        map.on("error", () => fail(true));
        map.addControl(new gl.NavigationControl());
        map.on("click", (e) => set(e.lngLat.lat, e.lngLat.wrap().lng));
        new gl.Marker({ color: "#ff7317" }).setLngLat([lon, lat]).addTo(map);
      })
      .catch(() => fail(true));
    return () => {
      cancel = true;
      dispose?.();
    };
  }, [lat, lon]);
  return (
    <>
      <div style={{ height: 260 }} ref={el} />
      {failed && (
        <p>
          {t(
            "Map unavailable. Use coordinates.",
            "Peta tidak tersedia. Gunakan koordinat.",
          )}
        </p>
      )}
    </>
  );
}
const result = z.object({
  features: z
    .array(
      z.object({
        properties: z.object({
          name: z.string().max(120).optional(),
          city: z.string().max(100).optional(),
          country: z.string().optional(),
        }),
        geometry: z.object({
          coordinates: z.tuple([
            z.number().min(-180).max(180),
            z.number().min(-90).max(90),
          ]),
        }),
      }),
    )
    .max(10),
});
type ImageData = { url: string; w: number; h: number };
async function readPlan(file: File): Promise<ImageData> {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8e6
  )
    throw Error();
  checkImage(new Uint8Array(await file.arrayBuffer()), file.type);
  const img = await createImageBitmap(file);
  if (img.width * img.height > 25000000 || img.width < 32 || img.height < 32) {
    img.close();
    throw Error();
  }
  const factor = Math.min(1, 2600 / Math.max(img.width, img.height)),
    c = document.createElement("canvas");
  c.width = img.width * factor;
  c.height = img.height * factor;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const url = c.toDataURL("image/webp", 0.91);
  if (url.length > 6e6) throw Error();
  return { url, w: c.width, h: c.height };
}
export default function SiteDialog({
  project,
  update,
  bm,
  close,
}: Editor & { close: () => void }) {
  const t = tr(bm),
    [site, S] = useState(project.site),
    [lat, L] = useState(String(site.lat)),
    [lon, O] = useState(String(site.lon)),
    [message, E] = useState(""),
    [online, N] = useState(false),
    [query, Q] = useState(""),
    [options, R] = useState<z.infer<typeof result>["features"]>([]),
    [busy, W] = useState(false);
  const [img, I] = useState<ImageData>(),
    [pts, P] = useState<Point[]>([]),
    [length, D] = useState(10),
    [check, K] = useState(5),
    [angle, A] = useState(0),
    [permit, B] = useState(false),
    [reset, H] = useState(false);
  const set = (patch: Partial<Site>) => S((old) => ({ ...old, ...patch }));
  const locate = (a: number, b: number) => {
    L(String(a));
    O(String(b));
    set({ lat: a, lon: b });
  };
  const search = async () => {
    if (!query.trim() || busy) return;
    W(true);
    E("");
    R([]);
    try {
      const r = await fetch(
        "https://photon.komoot.io/api/?limit=5&q=" + encodeURIComponent(query),
        { credentials: "omit", signal: AbortSignal.timeout(8000) },
      );
      if (!r.ok) throw Error();
      const data = result.parse(await r.json());
      if (!data.features.length) throw Error();
      R(data.features);
    } catch {
      E(
        t(
          "No results. Enter coordinates or use a local plan.",
          "Tiada hasil. Masukkan koordinat atau guna pelan.",
        ),
      );
    } finally {
      setTimeout(() => W(false), 1100);
    }
  };
  const ratio = pts.length > 1 ? length / dist(pts[0], pts[1]) : 0;
  const save = () => {
    const a = coordinate(lat, true),
      b = coordinate(lon, false);
    if (!Number.isFinite(a + b) || !site.name.trim())
      return E(t("Check coordinates and name.", "Semak koordinat dan nama."));
    const next = { ...site, lat: a, lon: b };
    if (img) {
      if (
        !permit ||
        !Number.isFinite(ratio) ||
        ratio <= 0 ||
        Math.max(img.w, img.h) * ratio > 5000
      )
        return E(
          t(
            "Select two separate points and confirm permission and scale.",
            "Pilih dua titik dan sahkan kebenaran serta skala.",
          ),
        );
      const w = img.w * ratio,
        h = img.h * ratio;
      next.plan = {
        image: img.url,
        x: -w / 2,
        y: -h / 2,
        w,
        h,
        angle: -angle,
        calibration: {
          measured: length,
          pixels: dist(pts[0], pts[1]),
          checked: pts.length === 4 ? check : null,
          residual:
            pts.length === 4 ? ratio * dist(pts[2], pts[3]) - check : null,
          at: new Date().toISOString(),
        },
      };
      next.source = "Calibrated plan";
      next.verify = true;
    }
    if (reset && !img) {
      delete next.plan;
      next.source = "Metric grid";
    }
    update({
      site: next,
      ...(reset || img
        ? {
            design: { ...project.design, locked: [], faces: [], obstacles: [] },
          }
        : {}),
    });
    close();
  };
  return (
    <Dialog
      title={t("Site & calibration", "Tapak dan penentukuran")}
      close={close}
    >
      <div className="stack">
        <label>
          {t("Site name", "Nama tapak")}
          <input
            value={site.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        <div className="pair">
          <label>
            {t("Latitude", "Latitud")}
            <input value={lat} onChange={(e) => L(e.target.value)} />
          </label>
          <label>
            {t("Longitude", "Longitud")}
            <input value={lon} onChange={(e) => O(e.target.value)} />
          </label>
        </div>
        <small>
          {t("Decimal or DMS", "Perpuluhan atau DMS")} · 6° 7′ 31.44″ N · 102°
          14′ 17.16″ E · Asia/Kuala_Lumpur
        </small>
        <details>
          <summary>
            <MapPin />
            {t("Locate on map", "Cari pada peta")}
          </summary>
          <p>
            {t(
              "Navigation only. Opening the map sends the area to OpenStreetMap. Search sends the query to Photon. Use public locations only. Click the map to set coordinates.",
              "Navigasi sahaja. Kawasan dihantar ke OpenStreetMap, carian ke Photon. Lokasi awam sahaja. Klik peta untuk tetapkan koordinat.",
            )}
          </p>
          {!online ? (
            <button
              onClick={() => {
                const a = coordinate(lat, true),
                  b = coordinate(lon, false);
                if (Number.isFinite(a + b)) {
                  locate(a, b);
                  N(true);
                } else E(t("Check coordinates.", "Semak koordinat."));
              }}
            >
              {t("Allow map & search", "Benarkan peta dan carian")}
            </button>
          ) : (
            <>
              <div className="row">
                <input
                  maxLength={120}
                  placeholder={t(
                    "Public address or place",
                    "Alamat atau tempat awam",
                  )}
                  value={query}
                  onChange={(e) => Q(e.target.value)}
                />
                <button disabled={busy} onClick={search}>
                  <Search />
                  {t("Search", "Cari")}
                </button>
              </div>
              {options.map(({ properties: p, geometry: g }, i) => (
                <button
                  key={i}
                  onClick={() => {
                    locate(g.coordinates[1], g.coordinates[0]);
                    R([]);
                  }}
                >
                  {[p.name, p.city, p.country].filter(Boolean).join(", ")}
                </button>
              ))}
              <Locator lat={site.lat} lon={site.lon} set={locate} t={t} />
              <small>
                Photon · ©{" "}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                >
                  OpenStreetMap
                </a>
              </small>
            </>
          )}
        </details>
        <FieldRow>
          <NumberField
            value={site.uncertainty}
            label={t("Uncertainty", "Ketidakpastian")}
            unit="m"
            max={100}
            onChange={(uncertainty) => set({ uncertainty })}
          />
          <label className="inline">
            <input
              type="checkbox"
              checked={site.verify}
              onChange={(e) => set({ verify: e.target.checked })}
            />
            {t("Verify on site", "Sahkan di tapak")}
          </label>
        </FieldRow>
        {site.plan?.calibration && (
          <p>
            {t("Calibrated", "Ditentukur")} · {site.plan.calibration.measured} m
            / {site.plan.calibration.pixels.toFixed(1)} px ·{" "}
            {t("North", "Utara")} {Math.abs(site.plan.angle)}° · Δ{" "}
            {site.plan.calibration.residual?.toFixed(3) ?? "—"} m
          </p>
        )}
        <details open={!!img || undefined}>
          <summary>
            {t("Import aerial image or plan", "Import imej udara atau pelan")}
          </summary>
          <p>
            {t(
              "Use an orthographic image licensed for tracing, local storage and derived plans. One scale cannot fix perspective. Choose two points, then a second pair to check.",
              "Guna imej ortografik berlesen untuk lakaran, simpanan dan pelan terbitan. Satu skala tidak membetulkan perspektif. Pilih dua titik dan sepasang lagi untuk menyemak.",
            )}
          </p>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f)
                try {
                  B(false);
                  I(undefined);
                  I(await readPlan(f));
                  P([]);
                  E("");
                } catch {
                  E(
                    t(
                      "Invalid image. Max 8 MB and 25 MP.",
                      "Imej tidak sah. Had 8 MB dan 25 MP.",
                    ),
                  );
                }
            }}
          />
          {img && (
            <>
              <svg
                style={{ width: "100%", cursor: "crosshair" }}
                viewBox={"0 0 " + img.w + " " + img.h}
                onClick={(e) => {
                  const b = e.currentTarget.getBoundingClientRect();
                  P([
                    ...(pts.length >= 4 ? [] : pts),
                    {
                      x: ((e.clientX - b.left) * img.w) / b.width,
                      y: ((e.clientY - b.top) * img.h) / b.height,
                    },
                  ]);
                }}
              >
                <image href={img.url} width={img.w} height={img.h} />
                {pts.map((p, i) => (
                  <g key={i} fill={i < 2 ? "orange" : "cyan"}>
                    {i % 2 === 1 && (
                      <line
                        x1={pts[i - 1].x}
                        y1={pts[i - 1].y}
                        x2={p.x}
                        y2={p.y}
                        stroke="white"
                        strokeWidth={img.w * 0.004}
                      />
                    )}
                    <circle cx={p.x} cy={p.y} r={img.w * 0.01} />
                  </g>
                ))}
              </svg>
              <button onClick={() => P([])}>
                {t("Reset points", "Padam titik")} ({pts.length}/4)
              </button>
              <FieldRow>
                <NumberField
                  label={t("Known length", "Jarak diketahui")}
                  unit="m"
                  value={length}
                  min={0.01}
                  onChange={D}
                />
                <NumberField
                  label={t(
                    "North clockwise from top",
                    "Utara ikut jam dari atas",
                  )}
                  unit="°"
                  value={angle}
                  onChange={A}
                  max={360}
                />
              </FieldRow>
              {pts.length === 4 && (
                <>
                  <NumberField
                    label={t("Second known distance", "Jarak kedua")}
                    unit="m"
                    value={check}
                    onChange={K}
                  />
                  <p>Δ {(ratio * dist(pts[2], pts[3]) - check).toFixed(3)} m</p>
                </>
              )}
              <label className="inline">
                <input
                  type="checkbox"
                  checked={permit}
                  onChange={(e) => B(e.target.checked)}
                />
                {t(
                  "I confirm rights, orthographic scale and replacement of this drawing.",
                  "Saya sahkan hak, skala ortografik dan penggantian lukisan ini.",
                )}
              </label>
            </>
          )}
        </details>
        {!img && (
          <label className="inline">
            <input
              type="checkbox"
              checked={reset}
              onChange={(e) => H(e.target.checked)}
            />
            {t(
              "Replace drawing with a blank metric grid",
              "Ganti lukisan dengan grid kosong",
            )}
          </label>
        )}
        {message && <p role="alert">{message}</p>}
        <button className="primary" onClick={save}>
          {t("Apply site settings", "Guna tetapan tapak")}
        </button>
      </div>
    </Dialog>
  );
}
function FieldRow({ children }: { children: React.ReactNode }) {
  return <div className="pair">{children}</div>;
}
