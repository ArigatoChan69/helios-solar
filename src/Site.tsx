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
  token,
  lat,
  lon,
  set,
  t,
}: {
  token: string;
  lat: number;
  lon: number;
  set: (a: number, b: number) => void;
  t: ReturnType<typeof tr>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, fail] = useState(false);
  const [zoom, Z] = useState(token ? 18 : 16);
  const pin = useRef<(lat: number, lon: number) => void>(() => {});
  const latest = useRef({ lat, lon, set });
  latest.current = { lat, lon, set };
  useEffect(() => pin.current(lat, lon), [lat, lon]);
  useEffect(() => {
    let dispose: (() => void) | undefined,
      cancel = false;
    Promise.all([
      import("maplibre-gl"),
      import("maplibre-gl/dist/maplibre-gl.css"),
    ])
      .then(([gl]) => {
        if (cancel || !el.current) return;
        const { lat, lon } = latest.current;
        const map = new gl.Map({
          container: el.current,
          center: [lon, lat],
          zoom: token ? 18 : 16,
          maxZoom: 22,
          maxPitch: 0,
          doubleClickZoom: false,
          dragRotate: false,
          attributionControl: false,
          style: {
            version: 8,
            sources: {
              base: {
                type: "raster",
                tiles: [
                  token
                    ? "https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.jpg90?access_token=" +
                      encodeURIComponent(token)
                    : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                ],
                tileSize: 256,
                maxzoom: token ? 22 : 19,
              },
            },
            layers: [{ id: "map", type: "raster", source: "base" }],
          },
        });
        dispose = () => map.remove();
        map.touchZoomRotate.disableRotation();
        map.addControl(new gl.NavigationControl({ showCompass: false }));
        map.addControl(
          new gl.ScaleControl({ unit: "metric", maxWidth: 90 }),
          "top-left",
        );
        map.on("error", () => {
          if (!cancel) fail(true);
        });
        map.on("zoomend", () => Z(map.getZoom()));
        const marker = new gl.Marker({ color: "#ff7317", draggable: true })
          .setLngLat([lon, lat])
          .addTo(map);
        const select = (point: import("maplibre-gl").LngLat) => {
          const { lng, lat } = point.wrap();
          marker.setLngLat([lng, lat]);
          latest.current.set(Number(lat.toFixed(9)), Number(lng.toFixed(9)));
        };
        map.on("click", (e) => select(map.unproject(e.point)));
        marker.on("dragend", () => select(marker.getLngLat()));
        pin.current = (a, b) => {
          marker.setLngLat([b, a]);
          if (!map.getBounds().contains([b, a])) map.jumpTo({ center: [b, a] });
        };
      })
      .catch(() => {
        if (!cancel) fail(true);
      });
    return () => {
      cancel = true;
      pin.current = () => {};
      dispose?.();
    };
  }, [token]);
  return (
    <>
      <div style={{ position: "relative", background: "#e1e7ea" }}>
        <div style={{ height: "min(380px,48dvh)", minHeight: 245 }} ref={el} />
        {token && (
          <a
            style={{ position: "absolute", left: 9, bottom: 6 }}
            href="https://www.mapbox.com/"
            target="_blank"
            rel="noreferrer"
          >
            <img
              width={88}
              height={23}
              src={import.meta.env.BASE_URL + "mapbox-logo.svg"}
              alt="Mapbox"
            />
          </a>
        )}
      </div>
      <small style={{ display: "block", marginTop: 4 }}>
        {token && (
          <>
            <a
              href="https://www.mapbox.com/about/maps/"
              target="_blank"
              rel="noreferrer"
            >
              © Mapbox
            </a>{" "}
            ·{" "}
          </>
        )}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap
        </a>
        {token && (
          <>
            {" "}
            · © Maxar ·{" "}
            <a
              href={`https://apps.mapbox.com/feedback/#/${lon}/${lat}/${zoom.toFixed(2)}`}
              target="_blank"
              rel="noreferrer"
            >
              Improve this map
            </a>
          </>
        )}
      </small>
      <output style={{ display: "block", fontVariantNumeric: "tabular-nums" }}>
        WGS84 · {lat.toFixed(7)}°, {lon.toFixed(7)}°
      </output>
      {failed && (
        <p role="alert">
          {token
            ? t(
                "Satellite unavailable. Check your public token, allowed URLs, quota and connection.",
                "Satelit tidak tersedia. Semak token awam, URL, kuota dan sambungan.",
              )
            : t(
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
  const [keyText, keyInput] = useState(""),
    [token, activate] = useState(""),
    [generation, reload] = useState(0);
  const startMap = (satellite: boolean) => {
    const a = coordinate(lat, true),
      b = coordinate(lon, false);
    if (!Number.isFinite(a + b) || Math.abs(a) > 85.05112878)
      return E(
        t(
          "Check coordinates. Map latitude must be within ±85.05112878°.",
          "Semak koordinat. Latitud peta mesti dalam ±85.05112878°.",
        ),
      );
    const key = keyText.trim();
    if (satellite && !/^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key))
      return E(
        t(
          "Use a public Mapbox token starting with pk. Never enter a secret token.",
          "Gunakan token awam Mapbox bermula dengan pk. Jangan guna token rahsia.",
        ),
      );
    E("");
    locate(a, b);
    activate(satellite ? key : "");
    N(true);
    reload((v) => v + 1);
    if (!satellite) keyInput("");
  };
  const [img, I] = useState<ImageData>(),
    [pts, P] = useState<Point[]>([]),
    [length, D] = useState(10),
    [check, K] = useState(5),
    [angle, A] = useState(0),
    [permit, B] = useState(false),
    [reset, H] = useState(false);
  const set = (patch: Partial<Site>) => S((old) => ({ ...old, ...patch }));
  const locate = (a: number, b: number) => {
    L(Math.abs(a) < 1e-6 ? a.toFixed(9) : String(a));
    O(Math.abs(b) < 1e-6 ? b.toFixed(9) : String(b));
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
    if (a !== project.site.lat || b !== project.site.lon) next.verify = true;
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
            {t(
              "Locate on map · Mapbox Satellite",
              "Cari pada peta · Satelit Mapbox",
            )}
          </summary>
          <label>
            Mapbox Satellite · {t("Public token", "Token awam")}
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              maxLength={512}
              placeholder="pk.…"
              value={keyText}
              onChange={(e) => keyInput(e.target.value)}
            />
          </label>
          <p>
            {t(
              "Use your own public token. Mapbox receives the token and map area and may charge for tile requests. Cleared when this dialog closes.",
              "Gunakan token awam sendiri. Mapbox menerima token dan kawasan peta serta mungkin mengenakan caj. Token dipadam apabila dialog ditutup.",
            )}{" "}
            <a
              href="https://console.mapbox.com/account/access-tokens/"
              target="_blank"
              rel="noreferrer"
            >
              {t("Get a token", "Dapatkan token")}
            </a>
          </p>
          <div className="actions">
            <button className="primary" onClick={() => startMap(true)}>
              {t("Load satellite", "Muat satelit")}
            </button>
            <button onClick={() => startMap(false)}>
              {t("Allow map & search", "Benarkan peta dan carian")}
            </button>
            {online && (
              <button
                onClick={() => {
                  activate("");
                  keyInput("");
                  N(false);
                  E("");
                }}
              >
                {t("Clear & close map", "Padam dan tutup peta")}
              </button>
            )}
          </div>
          <p>
            {t(
              "The street map sends the area to OpenStreetMap. Search sends public place names to Photon. Tap the map or drag the pin. Imagery may be offset. Verify on site. The map sets location only and does not replace the roof plan.",
              "Peta jalan menghantar kawasan ke OpenStreetMap. Carian menghantar nama tempat awam ke Photon. Ketik peta atau seret pin. Imej mungkin tersasar. Sahkan di tapak. Peta menetapkan lokasi sahaja dan tidak menggantikan pelan bumbung.",
            )}
          </p>
          {online && (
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
                    if (Math.abs(g.coordinates[1]) > 85.05112878)
                      return E(
                        t(
                          "Outside the web map latitude range.",
                          "Di luar julat latitud peta web.",
                        ),
                      );
                    locate(g.coordinates[1], g.coordinates[0]);
                    R([]);
                  }}
                >
                  {[p.name, p.city, p.country].filter(Boolean).join(", ")}
                </button>
              ))}
              <Locator
                key={generation}
                token={token}
                lat={site.lat}
                lon={site.lon}
                set={locate}
                t={t}
              />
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
