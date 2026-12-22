import { useState, type ReactNode } from "react";
import {
  PanelLeftClose,
  ChevronDown,
  ChevronRight,
  MapPin,
  House,
  Box,
  Layers,
  TriangleAlert,
  Grid2X2,
  Sun,
  SlidersHorizontal,
  RotateCw,
  Copy,
  Trash2,
  Lock,
  Unlock,
  Calculator,
  ChevronUp,
  ArrowUpRight,
  Sparkles,
  Plus,
  Scan,
  Zap,
  SquareDashed,
  Cylinder,
  Check,
  Settings2,
} from "lucide-react";
import { electrical } from "./electric/core";
import { quote } from "./sim/finance";
import { ac, kwp, dist, lineKinds, uid } from "./project";
import { centre, NumberField as Field, tr, type Editor } from "./ui";
import { translate, samePanel } from "./Canvas";
import type { Project, LayoutInput, Face, Obstacle } from "./model";
export function Tree({
  project,
  layout,
  selected,
  select,
  go,
  bm,
  collapse,
  site,
  assistant,
}: Editor & { collapse: () => void; site: () => void; assistant: () => void }) {
  const t = tr(bm),
    d = project.design,
    e = project.equipment;
  const [closed, set] = useState<string[]>([]);
  const group = (name: string, count: number, children: ReactNode) => (
    <div className="group">
      <button
        className="groupTitle"
        onClick={() =>
          set(
            closed.includes(name)
              ? closed.filter((a) => a !== name)
              : [...closed, name],
          )
        }
      >
        {closed.includes(name) ? <ChevronRight /> : <ChevronDown />}
        {name}
        <small>{count}</small>
      </button>
      {!closed.includes(name) && children}
    </div>
  );
  const item = (
    id: string,
    I: typeof House,
    name: string,
    end: string = "",
    fn = () => select(id),
  ) => (
    <button
      className={"item " + (id === selected ? "chosen" : "")}
      key={id}
      onClick={fn}
    >
      <I />
      <span>{name}</span>
      <small>{end}</small>
    </button>
  );
  return (
    <aside className="tree">
      <div className="row treeHead">
        <strong>
          <Layers />
          {t("Design layers", "Lapisan reka bentuk")}
        </strong>
        <button aria-label={t("Collapse", "Tutup")} onClick={collapse}>
          <PanelLeftClose />
        </button>
      </div>
      <div className="treeBody">
        <button className="siteButton" onClick={site}>
          <MapPin />
          <span>
            {project.site.name}
            <small>
              {project.site.lat.toFixed(6)}°, {project.site.lon.toFixed(6)}°
            </small>
            <small style={{ color: "#186488" }}>
              {t("Map & satellite", "Peta dan satelit")}
            </small>
          </span>
          <ChevronRight />
        </button>
        {group(
          t("Roof faces", "Permukaan"),
          d.faces.length,
          d.faces.map((f) => item(f.id, House, f.name, f.tilt + "°")),
        )}
        {group(
          t("Exclusions", "Halangan"),
          d.obstacles.length,
          d.obstacles.map((o) =>
            item(o.id, o.kind === "tank" ? Cylinder : SquareDashed, o.name),
          ),
        )}
        {group(
          t("Arrays", "Tatasusunan"),
          d.faces.length,
          d.faces.map((f, i) =>
            item(
              "array" + f.id,
              Grid2X2,
              t("Array ", "Tatasusunan ") + String(i + 1).padStart(2, "0"),
              layout.panels.filter((p) => p.faceId === f.id).length + " PV",
            ),
          ),
        )}
        {group(
          t("Equipment", "Peralatan"),
          2,
          <>
            {item("module", Sun, e.module.name, "", () => go(6))}
            {item("inverter", Zap, e.inverter.name, e.count + "×", () => go(2))}
          </>,
        )}
      </div>
      <div className="treeBottom">
        <button onClick={site} className="source">
          <Scan />
          <span>
            {t("Measurement source", "Sumber ukuran")}
            <b>
              {bm
                ? ((
                    {
                      "Synthetic aerial": "Imej udara sintetik",
                      "Synthetic factory": "Kilang sintetik",
                      "Metric grid": "Grid metrik",
                      "Calibrated plan": "Pelan ditentukur",
                    } as Record<string, string>
                  )[project.site.source] ?? project.site.source)
                : project.site.source}
            </b>
            ± {project.site.uncertainty} m ·{" "}
            {project.site.verify
              ? t("Verify on site", "Semak di tapak")
              : t("Reviewed", "Disemak")}
          </span>
        </button>
        <button className="assist" onClick={assistant}>
          <Sparkles />
          {t("Design assistant", "Pembantu reka bentuk")}
          <ChevronRight />
        </button>
      </div>
    </aside>
  );
}
export function Inspector({
  project,
  layout,
  selected,
  select,
  update,
  go,
  bm,
  remove,
  explain,
  notify,
}: Editor & { remove: () => void; explain: () => void }) {
  const t = tr(bm),
    d = project.design,
    e = project.equipment;
  const face = d.faces.find((f) => f.id === selected),
    obs = d.obstacles.find((o) => o.id === selected),
    obj = face || obs;
  const panel = selected.startsWith("#")
    ? layout.panels[Number(selected.slice(1))]
    : undefined;
  const edit = (patch: Partial<LayoutInput>) =>
    update({ design: { ...d, ...patch } });
  const change = (patch: Partial<Face & Obstacle>) =>
    edit({
      faces: d.faces.map((f) => (f === obj ? { ...f, ...patch } : f)),
      obstacles: d.obstacles.map((o) => (o === obj ? { ...o, ...patch } : o)),
    });
  const clone = () => {
    if (!obj) return;
    const id = uid(),
      newObj = {
        id,
        name: obj.name.slice(0, 140) + " (2)",
        points: translate(obj.points, 0.75, 0.75),
      };
    if (face) edit({ faces: [...d.faces, { ...face, ...newObj }] });
    else if (obs) edit({ obstacles: [...d.obstacles, { ...obs, ...newObj }] });
    select(id);
  };
  const rotate = () => {
    if (obj) {
      const c = centre(obj.points);
      change({
        points: obj.points.map((p) => ({
          x: c.x - p.y + c.y,
          y: c.y + p.x - c.x,
        })),
        ...(face ? { azimuth: (face.azimuth + 90) % 360 } : {}),
      });
    }
  };
  const modes = [
    ["fixed", t("Fixed quantity", "Kuantiti tetap")],
    ["capacity", t("Maximum capacity", "Kapasiti maksimum")],
    ["energy", t("Annual energy", "Tenaga tahunan")],
    ["budget", t("Within budget", "Mengikut bajet")],
    ["payback", t("Shortest payback", "Pulangan terpantas")],
  ] as const;
  const validCost = quote(project, 1).complete;
  const [more, setMore] = useState(false);
  const electricalResult = electrical(project, layout, bm);
  const problems = electricalResult.checks.filter((c) => c.status !== "PASS");
  return (
    <aside className="inspector">
      <div className="row inspectHead">
        <strong>
          <SlidersHorizontal />
          {t("Properties", "Sifat")}
        </strong>
        <button aria-label={t("Calculations", "Pengiraan")} onClick={explain}>
          <Calculator />
        </button>
      </div>
      <div className="inspectorBody">
        {obj && (
          <div className="block">
            <div className="row objHead">
              {face ? <House /> : <Box />}
              <input
                aria-label={t("Object name", "Nama objek")}
                key={obj.id + obj.name}
                defaultValue={obj.name}
                onBlur={(e) => change({ name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
              <button title={t("Rotate 90°", "Putar 90°")} onClick={rotate}>
                <RotateCw />
              </button>
              <button title={t("Duplicate", "Salin")} onClick={clone}>
                <Copy />
              </button>
              <button title={t("Delete", "Padam")} onClick={remove}>
                <Trash2 />
              </button>
            </div>
            {face ? (
              <>
                <div className="pair">
                  <Field
                    label={t("Tilt", "Kecondongan")}
                    value={face.tilt}
                    unit="°"
                    max={80}
                    onChange={(tilt) => change({ tilt })}
                  />
                  <Field
                    label={t("Azimuth", "Azimut")}
                    value={face.azimuth}
                    unit="°"
                    max={360}
                    onChange={(azimuth) => change({ azimuth })}
                  />
                </div>
                <div className="pair">
                  <Field
                    label={t("Edge setback", "Jarak tepi")}
                    value={face.setback}
                    unit="m"
                    max={100}
                    onChange={(setback) => change({ setback })}
                  />
                  <label>
                    {t("Drawing plane", "Satah lukisan")}
                    <select
                      value={+face.plane}
                      onChange={(e) => change({ plane: !!+e.target.value })}
                    >
                      <option value="0">{t("Horizontal", "Mendatar")}</option>
                      <option value="1">{t("Roof plane", "Bumbung")}</option>
                    </select>
                  </label>
                </div>
              </>
            ) : (
              obs && (
                <>
                  {!lineKinds.includes(obs.kind) && (
                    <label>
                      {t("Type", "Jenis")}
                      <select
                        value={obs.kind}
                        onChange={(e) =>
                          change({
                            kind: e.target.value,
                            height: e.target.value === "hole" ? 0 : obs.height,
                          })
                        }
                      >
                        {[
                          "exclusion",
                          "hole",
                          "tank",
                          "tree",
                          "building",
                          "parapet",
                        ].map((k, i) => (
                          <option key={k} value={k}>
                            {
                              (bm
                                ? [
                                    "Halangan",
                                    "Lubang",
                                    "Tangki",
                                    "Pokok",
                                    "Bangunan",
                                    "Parapet",
                                  ]
                                : [
                                    "Exclusion",
                                    "Hole",
                                    "Water tank",
                                    "Tree",
                                    "Building",
                                    "Parapet",
                                  ])[i]
                            }
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="pair">
                    {obs.kind !== "hole" && (
                      <Field
                        label={t("Height", "Tinggi")}
                        value={obs.height}
                        unit="m"
                        max={100}
                        onChange={(height) => change({ height })}
                      />
                    )}
                    <Field
                      label={t("Buffer radius", "Jejari penampan")}
                      value={obs.buffer}
                      unit="m"
                      max={100}
                      onChange={(buffer) => change({ buffer })}
                    />
                  </div>
                  {lineKinds.includes(obs.kind) && (
                    <p>
                      {obs.points
                        .slice(1)
                        .reduce((a, p, i) => a + dist(p, obs.points[i]), 0)
                        .toFixed(2)}{" "}
                      m
                    </p>
                  )}
                </>
              )
            )}
          </div>
        )}
        {panel && (
          <div className="block">
            <h3>
              {t("Panel", "Panel")} {+selected.slice(1) + 1}
            </h3>
            <p>
              {t("Drag to pin a new position.", "Seret untuk kunci kedudukan.")}
            </p>
            <button
              onClick={() =>
                edit({
                  locked: panel.locked
                    ? d.locked.filter((l) => !samePanel(l, panel))
                    : [...d.locked, { ...panel, locked: true }],
                })
              }
            >
              {panel.locked ? <Unlock /> : <Lock />}
              {panel.locked
                ? t("Unlock", "Buka")
                : t("Lock panel", "Kunci panel")}
            </button>
          </div>
        )}
        <div className="block">
          <div className="row">
            <strong>
              <Grid2X2 />
              {t("Panel layout", "Susun atur panel")}
            </strong>
            <button onClick={() => go(6)} title={t("Equipment", "Peralatan")}>
              <ArrowUpRight />
            </button>
          </div>
          <button className="moduleName" onClick={() => go(6)}>
            <span className="miniPv" />
            <span>
              {e.module.name}
              <small>
                {e.module.wp} Wp · {e.module.width} × {e.module.length} m
              </small>
            </span>
            <ChevronRight />
          </button>
          <label>
            {t("Objective", "Objektif")}
            <select
              value={project.objective}
              onChange={(e) =>
                update({ objective: e.target.value as Project["objective"] })
              }
            >
              {modes.map(([v, n]) => (
                <option
                  key={v}
                  value={v}
                  disabled={!validCost && (v === "budget" || v === "payback")}
                >
                  {n}
                </option>
              ))}
            </select>
          </label>
          {!validCost && (
            <small>
              {t(
                "Complete equipment prices and battery compatibility for cost objectives.",
                "Lengkapkan harga dan keserasian bateri.",
              )}
            </small>
          )}
          {project.objective === "fixed" && (
            <div className="row quantity">
              {t("Panel quantity", "Jumlah panel")}
              <div>
                <button
                  aria-label="Decrease"
                  onClick={() => edit({ target: Math.max(1, d.target - 1) })}
                >
                  −
                </button>
                <input
                  aria-label={t("Panel quantity", "Jumlah panel")}
                  type="number"
                  min="1"
                  max="10000"
                  key={d.target}
                  defaultValue={d.target}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const v = +e.target.value;
                    if (v && v !== d.target && v <= 10000 && v > 0)
                      edit({ target: Math.round(v) });
                    else e.target.value = String(d.target);
                  }}
                />
                <button
                  aria-label="Increase"
                  onClick={() => edit({ target: d.target + 1 })}
                >
                  <Plus />
                </button>
              </div>
            </div>
          )}
          {project.objective === "budget" && (
            <Field
              label={t("Budget", "Bajet")}
              value={project.budget}
              max={1e10}
              unit="RM"
              onChange={(budget) => update({ budget })}
            />
          )}
          <label>
            {t("Orientation", "Orientasi")}
            <span className="choices">
              {(["portrait", "landscape", "auto"] as const).map((v, i) => (
                <button
                  key={v}
                  className={d.orientation === v ? "chosen" : ""}
                  onClick={() => edit({ orientation: v })}
                >
                  {
                    [
                      t("Portrait", "Potret"),
                      t("Landscape", "Landskap"),
                      "Auto",
                    ][i]
                  }
                </button>
              ))}
            </span>
          </label>
          <button className="expand" onClick={() => setMore(!more)}>
            <Settings2 />
            {t("Spacing & mounting", "Jarak dan pemasangan")}
            {more ? <ChevronUp /> : <ChevronDown />}
          </button>
          {more && (
            <>
              <div className="pair">
                <Field
                  label={t("Panel gap", "Jarak panel")}
                  unit="m"
                  value={d.gap}
                  onChange={(gap) => edit({ gap })}
                />
                <Field
                  label={t("Extra row gap", "Jarak baris")}
                  unit="m"
                  value={d.rowGap}
                  onChange={(rowGap) => edit({ rowGap })}
                />
              </div>
              <Field
                label={t("Rack tilt · flat roofs", "Sudut rak · rata")}
                unit="°"
                max={80}
                value={d.rackTilt}
                onChange={(rackTilt) => edit({ rackTilt })}
              />
            </>
          )}
          {!!d.locked.length && (
            <button onClick={() => edit({ locked: [] })}>
              <Unlock />
              {t("Clear locks", "Buang kunci")} ({d.locked.length})
            </button>
          )}
        </div>
        <div className="block">
          <div className="row">
            <strong>
              <Zap />
              {t("Inverter", "Penyongsang")}
            </strong>
            <button onClick={() => go(2)}>
              <ArrowUpRight />
            </button>
          </div>
          <div className="row">
            {e.count} × {e.inverter.name}
            <b>{ac(project)} kW</b>
          </div>
          <div className="row">
            DC / AC<b>{electricalResult.ratio.toFixed(3)}</b>
          </div>
          <button className="review" onClick={() => go(2)}>
            {problems.length ? <TriangleAlert /> : <Check />}
            {problems.length + " " + t("checks to review", "semakan")}
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="inspectorFoot">
        {layout.issues.length > 0 && (
          <button
            className="issues"
            onClick={() => notify(layout.issues.join(" · "))}
          >
            {layout.issues[0]}
          </button>
        )}
        <button className="primary" onClick={explain}>
          <Calculator />
          {t("Explain calculation", "Terangkan pengiraan")}
        </button>
      </div>
    </aside>
  );
}
export function Explanation({ project: p, layout: l, bm, sim }: Editor) {
  const t = tr(bm),
    dc = kwp(p, l),
    n = l.panels.length;
  return (
    <>
      <h3>{t("Roof area", "Luas bumbung")}</h3>
      <p>
        {l.horizontal.toFixed(3)} m² {t("horizontal", "mendatar")} →{" "}
        {l.surface.toFixed(3)} m² {t("surface", "permukaan")} →{" "}
        {l.usable.toFixed(3)} m² {t("usable", "boleh guna")}
      </p>
      <p>
        {t(
          "For each horizontal trace divide the area by cos(tilt). Subtract edge setbacks and the union of buffered exclusions. Roof-plane inputs are already true scale.",
          "Bahagikan luas mendatar dengan kosinus sudut. Tolak jarak tepi dan gabungan zon larangan. Pelan satah bumbung berskala sebenar.",
        )}
      </p>
      <h3>
        {t("Power at standard test conditions", "Kuasa keadaan ujian piawai")}
      </h3>
      <p>
        {n} × {p.equipment.module.wp} Wp ÷ 1,000 = <b>{dc.toFixed(3)} kWp</b>
        <br />
        DC / AC = {dc.toFixed(3)} ÷ {ac(p)} = <b>{(dc / ac(p)).toFixed(4)}</b>
      </p>
      <h3>
        {t("Best layout found", "Susunan terbaik ditemui")} ·{" "}
        {l.elapsed.toFixed(1)} ms
      </h3>
      <p>
        {t(
          "Deterministic grid search. Rejections across all trials",
          "Carian grid tetap. Penolakan semua percubaan",
        )}{" "}
        · {l.rejected?.boundary} {t("boundary", "sempadan")} ·{" "}
        {l.rejected?.obstruction} {t("obstacles", "halangan")} ·{" "}
        {l.rejected?.spacing} {t("spacing", "jarak")}.{" "}
        {t(
          "Energy and payback test selected grid sizes. A global optimum is not guaranteed.",
          "Tenaga dan pulangan menguji saiz grid terpilih. Optimum global tidak dijamin.",
        )}
      </p>
      {l.issues.map((a, i) => (
        <p key={i}>{a}</p>
      ))}
      <p>
        {t("Annual AC estimate", "Anggaran AC tahunan")} ·{" "}
        {sim?.annual.toFixed(1)} kWh ·{" "}
        {p.settings.yield.mode === "import"
          ? p.settings.yield.weather?.source
          : t("Synthetic weather", "Cuaca sintetik")}
      </p>
      <p>
        {t(
          "Illustrative inputs. Confirm measurements and obtain professional review before installation.",
          "Contoh sahaja. Sahkan ukuran dan dapatkan semakan profesional.",
        )}
      </p>
    </>
  );
}
