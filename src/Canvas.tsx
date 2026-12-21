import {
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type PointerEvent,
} from "react";
import {
  MousePointer2,
  Hand,
  SquareDashed,
  Pentagon,
  Ban,
  Route,
  Cable,
  Slash,
  Ruler,
  Plus,
  Minus,
  Scan,
  Magnet,
  Box,
  Check,
  X,
  Sun,
  Layers2,
} from "lucide-react";
import { validatePolygon } from "./geometry";
import { dist, lineKinds, rect, uid } from "./project";
import { type Editor, bounds, centre, tr } from "./ui";
import type { Point, Panel, Face, Obstacle } from "./model";
import { sun } from "./sim/solar";
const Scene = lazy(() => import("./Scene"));
type Tool =
  | "select"
  | "pan"
  | "roof"
  | "rect"
  | "exclusion"
  | "path"
  | "cable"
  | "ridge"
  | "measure";
type Drag = {
  id: string;
  vertex?: number;
  from: Point;
  pts: Point[];
  pan?: Point;
};
export const translate = (pts: Point[], dx: number, dy: number) =>
  pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
export function Canvas(props: Editor & { remove: () => void }) {
  const { project, layout, update, bm, selected, select, notify } = props,
    t = tr(bm),
    { design: d, site } = project;
  const [resetScene, reset] = useState(0);
  const [zoom, Z] = useState(1),
    [offset, O] = useState({ x: 0, y: 0 }),
    [dims, D] = useState({ w: 800, h: 600 });
  const [tool, T] = useState<Tool>("select"),
    [sketch, S] = useState<Point[]>([]),
    [cursor, C] = useState<Point>();
  const [snap, M] = useState(true),
    [three, V] = useState(false),
    [shade, H] = useState(false),
    [time, A] = useState(15),
    [day, Y] = useState(80),
    [plan, B] = useState(true);
  const [drag, G] = useState<Drag>(),
    [ghost, P] = useState<Point[]>();
  const svg = useRef<SVGSVGElement>(null),
    host = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, Point>()),
    pinch = useRef(0);
  const objects = [...d.faces, ...d.obstacles];
  const frame = () => {
    const plan = site.plan;
    return bounds([
      ...objects.flatMap((o) => o.points),
      ...(plan
        ? rect(plan.x, plan.y, plan.w, plan.h).map((p) => {
            const rad = (plan.angle * Math.PI) / 180,
              cx = plan.x + plan.w / 2,
              cy = plan.y + plan.h / 2;
            return {
              x: cx + (p.x - cx) * Math.cos(rad) - (p.y - cy) * Math.sin(rad),
              y: cy + (p.x - cx) * Math.sin(rad) + (p.y - cy) * Math.cos(rad),
            };
          })
        : []),
    ]);
  };
  const [box, F] = useState(frame);
  const fit = () => {
    F(frame());
    Z(1);
    O({ x: 0, y: 0 });
  };
  useEffect(() => {
    fit();
  }, [
    site.plan?.image,
    site.plan?.w,
    site.plan?.h,
    site.plan?.angle,
    site.source,
  ]);
  useEffect(() => {
    const ro = new ResizeObserver(([r]) => {
      if (r.contentRect.width && r.contentRect.height)
        D({ w: r.contentRect.width, h: r.contentRect.height });
    });
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, []);
  const scale =
    zoom *
    Math.min(
      (dims.w * (dims.w < 500 ? 0.77 : 0.71)) / box.w,
      Math.max(100, dims.h - 148) / box.h,
    );
  const px = (p: Point) => ({
    x: (p.x - box.cx) * scale + dims.w / 2 + offset.x,
    y: (p.y - box.cy) * scale + dims.h / 2 + offset.y + 5,
  });
  const world = (p: Point) => ({
    x: (p.x - px({ x: 0, y: 0 }).x) / scale,
    y: (p.y - px({ x: 0, y: 0 }).y) / scale,
  });
  const points = (pts: Point[]) =>
    pts
      .map((p) => {
        let q = px(p);
        return q.x + "," + q.y;
      })
      .join(" ");
  const changeTool = (tool: Tool) => {
    notify("");
    T(tool);
    S([]);
    G(undefined);
    P(undefined);
    C(undefined);
  };
  const invalid = () =>
    notify(
      t(
        "Invalid outline. Avoid crossings, tiny edges and repeated points.",
        "Bentuk tidak sah. Elak garis bersilang dan titik berulang.",
      ),
    );
  function finish(pts = sketch) {
    if (tool === "measure") {
      changeTool("select");
      if (pts.length > 1) notify(dist(pts[0], pts[1]).toFixed(3) + " m");
      return;
    }
    const line = lineKinds.includes(tool);
    if (line ? pts.length < 2 : !validatePolygon(pts)) return invalid();
    const id = uid();
    if (tool === "roof" || tool === "rect") {
      const f: Face = {
        id,
        name:
          t("Roof ", "Bumbung ") + String(d.faces.length + 1).padStart(2, "0"),
        points: pts,
        tilt: 0,
        azimuth: 180,
        setback: 0.4,
        plane: false,
      };
      update({ design: { ...d, faces: [...d.faces, f] } });
    } else {
      const o: Obstacle = {
        id,
        name:
          (tools.find((x) => x[0] === tool)?.[2] || tool) +
          " " +
          (d.obstacles.length + 1),
        points: pts,
        kind: tool,
        height: line ? 0 : 1,
        buffer: tool === "path" ? 0.45 : tool === "cable" ? 0 : 0.2,
      };
      update({ design: { ...d, obstacles: [...d.obstacles, o] } });
    }
    changeTool("select");
    select(id);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !host.current?.offsetWidth ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        (e.target as Element)?.closest(
          "input,select,textarea,[contenteditable]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "escape" || k === "v") changeTool("select");
      if (k === "f") {
        if (three) reset((n) => n + 1);
        else fit();
      }
      if (three) return;
      if (k === "d") changeTool("roof");
      if (k === "r") changeTool("rect");
      if (k === "enter" && sketch.length) finish();
      if (k === "backspace" && sketch.length) S(sketch.slice(0, -1));
      if (k === "delete") props.remove();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const tools: [Tool, typeof Hand, string][] = [
    ["select", MousePointer2, t("Select", "Pilih") + " (V)"],
    ["pan", Hand, t("Pan", "Gerak")],
    ["roof", Pentagon, t("Trace roof", "Lakar bumbung") + " (D)"],
    [
      "rect",
      SquareDashed,
      t("Rectangular roof", "Bumbung segi empat") + " (R)",
    ],
    ["exclusion", Ban, t("Exclusion", "Halangan")],
    ["path", Route, t("Access path", "Laluan")],
    ["ridge", Slash, t("Ridge", "Rabung")],
    ["cable", Cable, t("Cable", "Kabel")],
    ["measure", Ruler, t("Measure", "Ukur")],
  ];
  const drawing = !["select", "pan"].includes(tool);
  const local = (e: PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    return { x: e.clientX - b.x, y: e.clientY - b.y };
  };
  function snapped(p: Point) {
    if (!snap) return p;
    for (const a of [
      ...sketch,
      ...objects.filter((o) => o.id !== drag?.id).flatMap((o) => o.points),
    ])
      if (dist(a, p) * scale < 9) return a;
    const prev = sketch.at(-1);
    return {
      x:
        prev && Math.abs(p.x - prev.x) * scale < 6
          ? prev.x
          : Math.round(p.x * 20) / 20,
      y:
        prev && Math.abs(p.y - prev.y) * scale < 6
          ? prev.y
          : Math.round(p.y * 20) / 20,
    };
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    const q = local(e),
      p = world(q);
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, q);
    if (fingers.current.size > 1) {
      pinch.current = dist(
        ...(Array.from(fingers.current.values()).slice(0, 2) as [Point, Point]),
      );
      G(undefined);
      P(undefined);
      return;
    }
    if (drawing) return;
    const hit = (e.target as SVGElement).closest(
        "[data-id]",
      ) as SVGElement | null,
      id = hit?.dataset.id;
    if (tool === "pan" || !id || e.button === 1) {
      G({ id: "", from: q, pan: offset, pts: [] });
      return;
    }
    select(id);
    const pts =
      objects.find((o) => o.id === id)?.points ??
      layout.panels[Number(id.slice(1))]?.points;
    if (pts)
      G({
        id,
        from: p,
        pts,
        vertex:
          hit?.dataset.vertex == null ? undefined : Number(hit.dataset.vertex),
      });
  }
  const zoomTo = (n: number) => Z(Math.max(0.3, Math.min(18, n)));
  function move(e: PointerEvent<SVGSVGElement>) {
    const q = local(e),
      p = world(q);
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, q);
    if (fingers.current.size > 1) {
      const [a, b] = Array.from(fingers.current.values()),
        next = dist(a, b);
      if (pinch.current > 0) zoomTo((zoom * next) / pinch.current);
      pinch.current = next;
      return;
    }
    if (drawing) C(snapped(p));
    if (!drag) return;
    if (drag.pan) {
      O({
        x: drag.pan.x + q.x - drag.from.x,
        y: drag.pan.y + q.y - drag.from.y,
      });
      return;
    }
    if (dist(p, drag.from) * scale < 3) return;
    if (drag.vertex != null)
      P(drag.pts.map((a, i) => (i === drag.vertex ? snapped(p) : a)));
    else {
      const round = (v: number) => (snap ? Math.round(v * 20) / 20 : v);
      P(
        translate(drag.pts, round(p.x - drag.from.x), round(p.y - drag.from.y)),
      );
    }
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    fingers.current.delete(e.pointerId);
    if (pinch.current) {
      if (!fingers.current.size) pinch.current = 0;
      return;
    }
    if (drawing) {
      const p = snapped(world(local(e))),
        first = sketch[0];
      if (first && tool === "rect")
        return finish(
          rect(
            Math.min(first.x, p.x),
            Math.min(first.y, p.y),
            Math.abs(p.x - first.x),
            Math.abs(p.y - first.y),
          ),
        );
      if (first && tool === "measure") return finish([first, p]);
      if (first && dist(p, first) * scale < 9 && sketch.length >= 3)
        return finish();
      if (!first || dist(p, sketch.at(-1)!) > 0.01) S([...sketch, p]);
      return;
    }
    G(undefined);
    P(undefined);
    if (!drag || !ghost || drag.pan) return;
    const obj = objects.find((o) => o.id === drag.id);
    if (obj) {
      if (
        !("kind" in obj && lineKinds.includes(obj.kind)) &&
        !validatePolygon(ghost)
      )
        return invalid();
      const replace = <T extends Face | Obstacle>(o: T) =>
        o === obj ? { ...o, points: ghost } : o;
      update({
        design: {
          ...d,
          faces: d.faces.map(replace),
          obstacles: d.obstacles.map(replace),
        },
      });
    } else {
      const old = layout.panels[Number(drag.id.slice(1))];
      if (old)
        update({
          design: {
            ...d,
            locked: [
              ...d.locked.filter((l) => !samePanel(l, old)),
              { ...old, points: ghost, locked: true },
            ],
          },
        });
    }
  }
  const display = (id: string, pts: Point[]) =>
    drag?.id === id && ghost ? ghost : pts;
  const picture =
    site.plan ??
    (site.source === "Synthetic aerial"
      ? {
          image: import.meta.env.BASE_URL + "sample.webp",
          x: -3.16,
          y: -5.5,
          w: 16.45,
          h: 18.9,
          angle: 0,
        }
      : null);
  const sunPos = sun(site.lat, site.lon, day, time);
  const bar =
    [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100]
      .filter((n) => n * scale < 105)
      .at(-1) ?? 0.01;
  const shadow = (o: Obstacle) => {
    const a = (sunPos.azimuth * Math.PI) / 180,
      r = Math.min(50, o.height / Math.tan((sunPos.altitude * Math.PI) / 180));
    return translate(o.points, -r * Math.sin(a), r * Math.cos(a));
  };
  const outline = objects.find((o) => o.id === selected);
  const dim = outline ? display(outline.id, outline.points) : [];
  const preview = sketch.length && cursor ? [...sketch, cursor] : sketch;
  return (
    <div className="canvas" ref={host}>
      {three ? (
        <Suspense fallback={<span>3D…</span>}>
          <Scene
            key={resetScene}
            {...props}
            sun={sunPos}
            fallback={() => {
              V(false);
              H(true);
              notify(
                t(
                  "WebGL unavailable. Showing 2D shadows.",
                  "WebGL tiada. Paparan bayang 2D.",
                ),
              );
            }}
          />
        </Suspense>
      ) : (
        <svg
          aria-label={t("Scaled site drawing", "Lukisan tapak berskala")}
          ref={svg}
          className="drawing"
          style={{
            cursor: drawing ? "crosshair" : tool === "pan" ? "grab" : "default",
          }}
          width="100%"
          height="100%"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            fingers.current.clear();
            pinch.current = 0;
            G(undefined);
            P(undefined);
          }}
          onWheel={(e) => zoomTo(zoom * Math.exp(-e.deltaY * 0.0015))}
        >
          <defs>
            <pattern
              id="grid"
              width={(bar * scale) / 5}
              height={(bar * scale) / 5}
              patternUnits="userSpaceOnUse"
              x={px({ x: 0, y: 0 }).x}
              y={px({ x: 0, y: 0 }).y}
            >
              <path d="M0 500V0H500" fill="none" stroke="#aeb9bc" />
            </pattern>
            <pattern
              id="hatch"
              width="8"
              height="8"
              patternTransform="rotate(40)"
              patternUnits="userSpaceOnUse"
            >
              <path d="M1 0V8" stroke="#ffc2a1" strokeWidth="2" />
            </pattern>
            <linearGradient id="pv" x1="0" y1="0" x2=".8" y2="1">
              <stop stopColor="#183f78" />
              <stop offset=".46" stopColor="#0a2653" />
              <stop offset="1" stopColor="#194c85" />
            </linearGradient>
            <radialGradient id="tank">
              <stop stopColor="#d3dbda" />
              <stop offset=".8" stopColor="#879194" />
              <stop offset="1" stopColor="#4a565e" />
            </radialGradient>
          </defs>
          <rect
            width="100%"
            height="100%"
            fill={picture && plan ? "#354039" : "url(#grid)"}
          />
          {picture && plan && (
            <image
              className="aerial"
              href={picture.image}
              {...px(picture)}
              width={picture.w * scale}
              height={picture.h * scale}
              preserveAspectRatio="none"
              transform={
                "rotate(" +
                picture.angle +
                " " +
                px({
                  x: picture.x + picture.w / 2,
                  y: picture.y + picture.h / 2,
                }).x +
                " " +
                px({
                  x: picture.x + picture.w / 2,
                  y: picture.y + picture.h / 2,
                }).y +
                ")"
              }
            />
          )}
          {d.faces.map((f) => (
            <polygon
              data-id={f.id}
              key={f.id}
              points={points(display(f.id, f.points))}
              fill="#ff993318"
              stroke={selected === f.id ? "#ff862e" : "#ffbc76"}
              strokeWidth="2.5"
            />
          ))}
          {!ghost &&
            layout.regions?.map((r, i) => (
              <path
                key={i}
                d={r.rings.map((r) => "M" + points(r) + "Z").join(" ")}
                fill="none"
                stroke="white"
                strokeWidth="1.25"
                strokeDasharray="6 5"
                pointerEvents="none"
              />
            ))}
          {layout.panels.map((p, i) => {
            const id = "#" + i,
              pts = display(id, p.points),
              [a, b, , c] = pts.map(px);
            const w = dist(a, b),
              h = dist(a, c);
            return (
              <g
                data-id={id}
                key={i}
                transform={
                  "matrix(" +
                  [
                    (b.x - a.x) / w,
                    (b.y - a.y) / w,
                    (c.x - a.x) / h,
                    (c.y - a.y) / h,
                    a.x,
                    a.y,
                  ].join(" ") +
                  ")"
                }
              >
                <rect width={w} height={h} y="2" fill="#132033" />
                <rect
                  width={w}
                  height={h}
                  stroke={
                    selected === id
                      ? "#ff9428"
                      : p.locked
                        ? "#53f0c8"
                        : "#c9d6e3"
                  }
                  strokeWidth={selected === id ? 3 : 1.4}
                  fill="url(#pv)"
                />
                {w > 18 && layout.panels.length < 400 && (
                  <path
                    pointerEvents="none"
                    stroke="#b4c9eb"
                    opacity=".56"
                    strokeWidth=".6"
                    d={gridLines(w, h)}
                  />
                )}
              </g>
            );
          })}
          {d.obstacles.map((o) => {
            const pts = display(o.id, o.points),
              c = px(centre(pts)),
              r = Math.min(bounds(pts).w, bounds(pts).h) * scale * 0.43;
            return (
              <g data-id={o.id} key={o.id}>
                {lineKinds.includes(o.kind) ? (
                  <>
                    <polyline
                      points={points(pts)}
                      stroke="#ffba58"
                      opacity=".5"
                      fill="none"
                      strokeWidth={Math.max(6, 2 * o.buffer * scale)}
                    />
                    <polyline
                      points={points(pts)}
                      stroke={o.kind === "cable" ? "#70ebff" : "white"}
                      strokeWidth="2"
                      fill="none"
                    />
                  </>
                ) : (
                  <>
                    <polygon
                      points={points(pts)}
                      stroke="#ff6243"
                      fill="#a62e2a88"
                      strokeWidth="2"
                    />
                    <polygon points={points(pts)} fill="url(#hatch)" />
                    {o.kind === "tank" && (
                      <g transform={"translate(" + c.x + " " + c.y + ")"}>
                        <circle r={r} fill="url(#tank)" stroke="#e3d7bc" />
                        <circle r={r * 0.7} fill="none" stroke="#3c4750" />
                        <circle r={r * 0.34} fill="#35424b" stroke="#c4cccc" />
                      </g>
                    )}
                  </>
                )}
              </g>
            );
          })}
          {shade &&
            (sunPos.altitude > 0 ? (
              d.obstacles
                .filter((o) => o.height > 0 && o.kind !== "hole")
                .map((o) => {
                  const end = shadow(o);
                  return (
                    <g
                      pointerEvents="none"
                      key={o.id}
                      fill="#071222"
                      opacity=".62"
                    >
                      <polygon points={points(end)} />
                      {o.points.map((p, i) => {
                        let j = (i + 1) % end.length;
                        return (
                          <polygon
                            key={i}
                            points={points([p, o.points[j], end[j], end[i]])}
                          />
                        );
                      })}
                    </g>
                  );
                })
            ) : (
              <rect
                width="100%"
                height="100%"
                fill="#102240a6"
                pointerEvents="none"
              />
            ))}
          {dim.map((p, i) => {
            const a = px(p),
              q = dim[(i + 1) % dim.length],
              b = px(q),
              c = px(centre(dim)),
              mid = centre([a, b]),
              f = 18 / (dist(c, mid) || 1);
            return (
              <g key={i}>
                {dist(a, b) > 72 &&
                  !(
                    i === dim.length - 1 &&
                    outline &&
                    "kind" in outline &&
                    lineKinds.includes(outline.kind)
                  ) && (
                    <g
                      transform={
                        "translate(" +
                        Math.min(
                          dims.w - 32,
                          Math.max(32, mid.x + (mid.x - c.x) * f),
                        ) +
                        " " +
                        Math.min(
                          dims.h - 14,
                          Math.max(14, mid.y + (mid.y - c.y) * f),
                        ) +
                        ")"
                      }
                      pointerEvents="none"
                    >
                      <rect
                        x="-30"
                        y="-11"
                        rx="5"
                        width="60"
                        height="22"
                        fill="#17202bef"
                      />
                      <text
                        fill="white"
                        textAnchor="middle"
                        y="4"
                        fontSize="11.5"
                        fontWeight="550"
                      >
                        {dist(p, q).toFixed(2)} m
                      </text>
                    </g>
                  )}
                <circle
                  data-id={selected}
                  data-vertex={i}
                  cx={a.x}
                  cy={a.y}
                  r="6"
                  fill="#ff781b"
                  stroke="white"
                  strokeWidth="2"
                  style={{ cursor: "move" }}
                />
              </g>
            );
          })}
          {drawing && (
            <g pointerEvents="none">
              {cursor && snap && (
                <path
                  stroke="#fff"
                  strokeDasharray="3 5"
                  d={"M0 " + px(cursor).y + "H5000M" + px(cursor).x + " 0V5000"}
                />
              )}
              <polyline
                points={points(
                  tool === "rect" && cursor && sketch.length
                    ? rect(
                        sketch[0].x,
                        sketch[0].y,
                        cursor.x - sketch[0].x,
                        cursor.y - sketch[0].y,
                      ).concat(sketch[0])
                    : preview,
                )}
                stroke="#ff912d"
                fill="none"
                strokeWidth="3"
              />
              {sketch.map((p, i) => (
                <circle
                  key={i}
                  cx={px(p).x}
                  cy={px(p).y}
                  r="5"
                  stroke="white"
                  fill="#ff8125"
                />
              ))}
            </g>
          )}
        </svg>
      )}
      {!three && (
        <div className="palette tools">
          {tools.map(([key, I, label]) => (
            <button
              key={key}
              aria-label={label}
              title={label}
              className={key === tool ? "active" : ""}
              onClick={() => changeTool(key)}
            >
              <I />
            </button>
          ))}
          <button
            title={t("Snap", "Lekap")}
            aria-label={t("Snap", "Lekap")}
            aria-pressed={snap}
            onClick={() => M(!snap)}
          >
            <Magnet />
          </button>
        </div>
      )}
      <div className="palette modes">
        <button className={!three ? "active" : ""} onClick={() => V(false)}>
          2D
        </button>
        <button
          className={three ? "active" : ""}
          onClick={() => {
            if (three) reset((n) => n + 1);
            V(true);
          }}
        >
          <Box />
          3D
        </button>
      </div>
      {!three && (
        <>
          <div className="compass">
            N
            <svg width="24" height="26" viewBox="0 0 24 26">
              <path d="M12 1 3 24 12 19Z" fill="#fb711a" />
              <path d="M12 1 21 24 12 19Z" fill="#202935" />
            </svg>
          </div>
          <div className="palette zoom">
            <button
              title={t("Shadows", "Bayang")}
              aria-label="Shadows"
              className={shade ? "active" : ""}
              onClick={() => H(!shade)}
            >
              <Sun />
            </button>
            {picture && (
              <button
                title={t("Toggle image", "Imej")}
                aria-label="Image"
                onClick={() => B(!plan)}
              >
                <Layers2 />
              </button>
            )}
            <button aria-label="Fit (F)" title="Fit (F)" onClick={fit}>
              <Scan />
            </button>
            <button aria-label="+" onClick={() => zoomTo(zoom * 1.2)}>
              <Plus />
            </button>
            <button aria-label="−" onClick={() => zoomTo(zoom / 1.2)}>
              <Minus />
            </button>
          </div>
          <div className="scale">
            <span style={{ width: bar * scale }} />
            {bar} m
          </div>
        </>
      )}
      {(three || (shade && !drawing)) && (
        <div className="palette sunlight">
          <label>
            {t("Day", "Hari")} {day}
            <input
              type="range"
              min="1"
              max="365"
              value={day}
              onChange={(e) => Y(+e.target.value)}
            />
          </label>
          <label>
            {String(Math.floor(time)).padStart(2, "0")}:
            {String(Math.round((time % 1) * 60)).padStart(2, "0")} MYT
            <input
              type="range"
              min="6"
              max="20"
              step=".25"
              value={time}
              onChange={(e) => A(+e.target.value)}
            />
          </label>
        </div>
      )}
      {drawing && !three && (
        <div className="palette finish">
          {tools.find((x) => x[0] === tool)?.[2]} · {sketch.length}
          {sketch.length > 0 && cursor
            ? " · " + dist(sketch.at(-1)!, cursor).toFixed(2) + " m"
            : ""}
          {!["measure", "rect"].includes(tool) && (
            <button onClick={() => finish()}>
              <Check />
              {t("Finish", "Siap")}
            </button>
          )}
          <button aria-label="Cancel" onClick={() => changeTool("select")}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
export const samePanel = (a: Panel, b: Panel) =>
  a.faceId === b.faceId && dist(centre(a.points), centre(b.points)) < 0.001;
function gridLines(w: number, h: number) {
  let s = "";
  for (let i = 1; i < (w < h ? 6 : 12); i++)
    s += "M" + (w * i) / (w < h ? 6 : 12) + " 0V" + h;
  for (let i = 1; i < (w < h ? 12 : 6); i++)
    s += "M0 " + (h * i) / (w < h ? 12 : 6) + "H" + w;
  return s;
}
