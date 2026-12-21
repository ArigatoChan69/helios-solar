import { useEffect, useRef } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Face, Layout, LayoutInput, Point } from "./model";
import type { Editor } from "./ui";
import { bounds, centre } from "./ui";

type Sun = { altitude: number; azimuth: number };
type Props = Editor & { sun: Sun; fallback: () => void };
const rad = Math.PI / 180;
const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const metal = (color: string) =>
  new T.MeshStandardMaterial({
    color,
    roughness: 0.76,
    metalness: 0.12,
    side: T.DoubleSide,
  });

/** Three uses Y up, east along X, south along Z. Assume a 3 m common eave. */
function frame(face: Face) {
  const tilt = face.tilt * rad,
    a = face.azimuth * rad,
    anchor = centre(face.points);
  const dx = Math.sin(a),
    dz = -Math.cos(a);
  const downhill = (p: Point) => (p.x - anchor.x) * dx + (p.y - anchor.y) * dz;
  const eave = Math.max(...face.points.map(downhill));
  const slope = face.plane ? Math.sin(tilt) : Math.tan(tilt);
  function world(p: Point) {
    const d = downhill(p),
      shift = face.plane ? d * (Math.cos(tilt) - 1) : 0;
    return vec(p.x + dx * shift, 3 + (eave - d) * slope, p.y + dz * shift);
  }
  return { face, world, downhill };
}
type Frame = ReturnType<typeof frame>;
function within({ x, y }: Point, poly: Point[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      c = !c;
  }
  return c;
}

function texture(
  width: number,
  height: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d")!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function solarCells() {
  return texture(384, 768, (c) => {
    c.fillStyle = "#738ca6";
    c.fillRect(0, 0, 384, 768);
    for (let row = 0; row < 12; row++)
      for (let col = 0; col < 6; col++) {
        const x = col * 64,
          y = row * 64;
        const g = c.createLinearGradient(x, y, x + 64, y + 64);
        g.addColorStop(0, "#1a3a65");
        g.addColorStop(0.6, "#102b56");
        g.addColorStop(1, "#1b4076");
        c.fillStyle = g;
        c.beginPath();
        c.roundRect(x + 1, y + 1.2, 62, 61.6, 4);
        c.fill();
        c.fillStyle = "rgba(156,196,233,.3)";
        for (let i = 1; i <= 5; i++)
          c.fillRect(x + (i * 64) / 6, y + 1, 1.1, 62);
        c.fillStyle = "rgba(113,156,210,.15)";
        for (let i = 2; i < 64; i += 3) c.fillRect(x + 1, y + i, 62, 0.7);
      }
    c.fillStyle = "#8b9caf";
    c.fillRect(0, 381, 384, 6);
  });
}
function roofFinish() {
  const t = texture(128, 8, (c) => {
    const g = c.createLinearGradient(0, 0, 128, 0);
    [
      [0, "#87949b"],
      [0.025, "#c5ced1"],
      [0.065, "#8c969f"],
      [0.08, "#acbac0"],
      [0.95, "#bac2c3"],
      [1, "#a8b1b7"],
    ].forEach(([x, color]) => g.addColorStop(+x, String(color)));
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 8);
  });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return new T.MeshStandardMaterial({
    map: t,
    roughness: 0.72,
    metalness: 0.1,
    side: T.DoubleSide,
  });
}
function surface(vertices: T.Vector3[], material: T.Material, angle = 0) {
  const g = new T.BufferGeometry().setFromPoints(vertices);
  const flat = vertices.map((v) => new T.Vector2(v.x, v.z));
  const index = T.ShapeUtils.triangulateShape(flat, []).flat();
  // In the XZ plane, counterclockwise winding faces down.
  if (index.length >= 3) {
    const [a, b, c] = index.map((i) => vertices[i]);
    if (b.clone().sub(a).cross(c.clone().sub(a)).y < 0) index.reverse();
  }
  g.setIndex(index);
  const uv = vertices.flatMap((v) => [
    (v.x * Math.cos(angle) + v.z * Math.sin(angle)) / 0.42,
    v.z,
  ]);
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return new T.Mesh(g, material);
}
function walls(top: T.Vector3[], bottom: number, material: T.Material) {
  const positions: number[] = [];
  top.forEach((p, i) => {
    const q = top[(i + 1) % top.length];
    const low = (v: T.Vector3) => vec(v.x, bottom, v.z);
    for (const v of [p, q, low(q), p, low(q), low(p)])
      positions.push(v.x, v.y, v.z);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return new T.Mesh(g, material);
}
function outline(
  points: T.Vector3[],
  color: string,
  closed = true,
  dash = false,
) {
  const g = new T.BufferGeometry().setFromPoints(
    closed ? [...points, points[0]] : points,
  );
  const m = dash
    ? new T.LineDashedMaterial({ color, dashSize: 0.16, gapSize: 0.12 })
    : new T.LineBasicMaterial({ color });
  return new T.Line(g, m).computeLineDistances();
}

function modules(
  design: LayoutInput,
  layout: Layout,
  planes: Frame[],
  selected: string,
) {
  const count = layout.panels.length;
  const group = new T.Group();
  if (!count) return group;
  const frames = new T.InstancedMesh(
    new T.BoxGeometry(),
    metal("#ffffff"),
    count,
  );
  const front = new T.InstancedMesh(
    new T.PlaneGeometry().rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({
      map: solarCells(),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      roughness: 0.48,
      metalness: 0.16,
    }),
    count,
  );
  const byId = new Map(planes.map((f) => [f.face.id, f]));
  const mapping: number[] = [];
  layout.panels.forEach((p, index) => {
    const plane = byId.get(p.faceId);
    if (!plane) return;
    const maxD = Math.max(...p.points.map(plane.downhill));
    const rack = plane.face.tilt === 0 ? Math.tan(design.rackTilt * rad) : 0;
    const corners = p.points.map((q) => {
      const v = plane.world(q);
      v.y += 0.115 + (maxD - plane.downhill(q)) * rack;
      return v;
    });
    const [a, b, c, d] = corners;
    let x = b.clone().sub(a),
      z = d.clone().sub(a);
    if (x.length() > z.length()) [x, z] = [z, x.negate()];
    const normal = z.clone().cross(x).normalize();
    if (normal.y < 0) {
      normal.negate();
      x.negate();
    }
    const origin = a.clone().lerp(c, 0.5),
      id = mapping.length;
    const matrix = new T.Matrix4();
    frames.setMatrixAt(
      id,
      matrix
        .makeBasis(x, normal.clone().multiplyScalar(0.043), z)
        .setPosition(origin),
    );
    const color =
      selected === "#" + index ? "#ff7d14" : p.locked ? "#18cba2" : "#d2dce1";
    frames.setColorAt(id, new T.Color(color));
    const trim = selected === "#" + index ? 0.058 : 0.032;
    x.setLength(Math.max(0.002, x.length() - trim));
    z.setLength(Math.max(0.002, z.length() - trim));
    front.setMatrixAt(
      id,
      matrix
        .makeBasis(x, normal, z)
        .setPosition(origin.addScaledVector(normal, 0.026)),
    );
    mapping.push(index);
  });
  frames.count = front.count = mapping.length;
  frames.userData.panels = front.userData.panels = mapping;
  group.add(frames, front);
  return group;
}

function model(design: LayoutInput, layout: Layout, selected: string) {
  const group = new T.Group();
  const planes = design.faces.map(frame);
  const finish = planes.length ? roofFinish() : null;
  for (const { face, world } of planes) {
    const top = face.points.map(world);
    const skin = surface(top, finish!, face.azimuth * rad);
    const shell = walls(top, 0, metal("#c1bfb7"));
    skin.userData.id = shell.userData.id = face.id;
    const lower = top.map((p) => p.clone().add(vec(0, -0.15, 0)));
    group.add(
      skin,
      shell,
      outline(top, selected === face.id ? "#ff872e" : "#536174"),
      outline(lower, "#728089"),
    );
    for (const region of layout.regions ?? [])
      if (region.faceId === face.id) {
        for (const ring of region.rings)
          group.add(
            outline(
              ring.map((p) => world(p).add(vec(0, 0.02, 0))),
              "#fff5dc",
              true,
              true,
            ),
          );
      }
  }
  group.add(modules(design, layout, planes, selected));
  for (const o of design.obstacles) {
    const b = bounds(o.points),
      p = centre(o.points);
    const roof = planes.find((f) => within(p, f.face.points));
    const world = (p: Point) => (roof ? roof.world(p) : vec(p.x, 0, p.y));
    const base = world(p),
      points = o.points.map(world);
    const g = new T.Group();
    const r = Math.min(b.w, b.h) / 2;
    const add = (shape: T.BufferGeometry, color: string, at: T.Vector3) => {
      const obj = new T.Mesh(shape, metal(color));
      obj.position.copy(at);
      g.add(obj);
    };
    const h = Math.max(0.015, o.height);
    if (["cable", "path", "ridge"].includes(o.kind)) {
      const line = points.map((p) => p.clone().add(vec(0, 0.045, 0)));
      g.add(outline(line, o.kind === "cable" ? "#12d7ff" : "#ff8928", false));
      if (o.buffer > 0)
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1],
            b = line[i],
            v = b.clone().sub(a);
          const offset = vec(-v.z, 0, v.x).setLength(o.buffer);
          const quad = [
            a.clone().add(offset),
            b.clone().add(offset),
            b.clone().sub(offset),
            a.clone().sub(offset),
          ];
          const m = metal("#ffc073");
          m.transparent = true;
          m.opacity = 0.65;
          g.add(surface(quad, m));
        }
    } else if (o.kind === "tank" && o.height > 0) {
      const top = base.y + h;
      const low = Math.min(...points.map((v) => v.y)) - 0.02;
      const axis = (y: number) => vec(base.x, y, base.z);
      add(
        new T.CylinderGeometry(0.96 * r, r, top - low, 40),
        "#697d86",
        axis((top + low) / 2),
      );
      for (const t of [0.15, 0.35, 0.55, 0.75, 0.96])
        add(
          new T.CylinderGeometry(r * 1.016, r * 1.016, 0.03, 40),
          "#b5c7ca",
          axis(base.y + t * h),
        );
      add(
        new T.CylinderGeometry(0.78 * r, 0.99 * r, 0.07, 40),
        "#9fadb3",
        axis(top - 0.035),
      );
      add(
        new T.CylinderGeometry(0.35 * r, 0.35 * r, 0.05, 32),
        "#2d404e",
        axis(top + 0.02),
      );
    } else if (o.kind === "tree" && o.height > 0) {
      add(
        new T.CylinderGeometry(0.08 * r, 0.14 * r, h * 0.58, 9),
        "#806449",
        base.clone().add(vec(0, h * 0.29, 0)),
      );
      const crown = new T.IcosahedronGeometry(1, 2).scale(
        b.w * 0.49,
        h * 0.35,
        b.h * 0.49,
      );
      add(crown, "#538563", base.clone().add(vec(0, h * 0.65, 0)));
    } else {
      const opening = o.kind === "hole";
      const color = opening
        ? "#393f4c"
        : o.kind === "building"
          ? "#abb2b7"
          : "#c98564";
      const top = points.map((v) => vec(v.x, v.y + (opening ? 0.025 : h), v.z));
      if (!opening)
        g.add(
          walls(
            top,
            Math.max(0, Math.min(...points.map((v) => v.y)) - 0.05),
            metal("#b0937b"),
          ),
        );
      g.add(surface(top, metal(color)), outline(top, "#a14732"));
    }
    if (selected === o.id)
      g.add(
        outline(
          points.map((v) => v.clone().add(vec(0, 0.05, 0))),
          "#ff6d1a",
          o.points.length > 2,
        ),
      );
    g.traverse((obj) => (obj.userData.id = o.id));
    group.add(g);
  }
  group.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return group;
}

function release(group: T.Object3D) {
  const materials = new Set<T.Material>();
  group.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        materials.add(m);
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
  for (const m of materials) {
    if (m instanceof T.MeshStandardMaterial) m.map?.dispose();
    m.dispose();
  }
}

function mount(canvas: HTMLCanvasElement, callbacks: { current: Props }) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const env = new T.HemisphereLight("#f4f8ff", "#b3aaa4", 1.65);
  const light = new T.DirectionalLight("#fff1df", 2.3);
  light.castShadow = true;
  const resolution = window.innerWidth < 600 ? 1024 : 1536;
  light.shadow.mapSize.set(resolution, resolution);
  light.shadow.normalBias = 0.012;
  light.shadow.bias = -0.0002;
  light.shadow.radius = 2;
  scene.add(light, light.target, env);
  const camera = new T.OrthographicCamera();
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = 0.25;
  orbit.maxZoom = 25;
  orbit.maxPolarAngle = Math.PI / 2 - 0.012;
  orbit.minPolarAngle = 0.01;
  orbit.rotateSpeed = 0.62;
  orbit.screenSpacePanning = false;
  const ground = new T.Mesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    metal("#d4dbde"),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  let grid: T.GridHelper | undefined,
    group: T.Group | undefined,
    raf = 0;
  let siteId = "",
    radius = 1;
  let center = vec(0, 0, 0);
  const fail = () => callbacks.current.fallback();
  const draw = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try {
        renderer.render(scene, camera);
      } catch {
        fail();
      }
    });
  };
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio,
        callbacks.current.layout.panels.length > 400 ? 1 : 1.6,
      ),
    );
    renderer.setSize(w, h, false);
    const span = radius * 1.12;
    const scale = Math.max(span / w, span / Math.max(h - 80, h * 0.68));
    camera.left = -w * scale;
    camera.right = w * scale;
    camera.bottom = -h * scale;
    camera.top = h * scale;
    camera.updateProjectionMatrix();
    draw();
  }
  function sun({ altitude, azimuth }: Sun) {
    const a = altitude * rad,
      b = azimuth * rad;
    const daylight = Math.max(0, Math.sin(a));
    light.intensity = daylight > 0 ? 2.6 * Math.pow(daylight, 0.35) : 0;
    light.position
      .copy(center)
      .addScaledVector(
        vec(Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a)),
        radius * 3,
      );
    light.target.position.copy(center);
    env.intensity = daylight > 0 ? 1.5 + 0.32 * daylight : 0.38;
    scene.background = new T.Color(daylight > 0 ? "#d5dce0" : "#495564");
    draw();
  }
  function update(
    design: LayoutInput,
    layout: Layout,
    selected: string,
    id: string,
  ) {
    if (group) {
      scene.remove(group);
      release(group);
    }
    group = model(design, layout, selected);
    scene.add(group);
    const box = new T.Box3().setFromObject(group);
    if (box.isEmpty()) box.set(vec(0, 0, 0), vec(10, 3, 7));
    center = box.getCenter(new T.Vector3());
    radius = Math.max(2, box.getSize(new T.Vector3()).length() / 2);
    const scale = 10 ** Math.floor(Math.log10(radius / 3));
    if (grid) {
      scene.remove(grid);
      release(grid);
    }
    grid = new T.GridHelper(100 * scale, 100, "#aeb9bd", "#b9c3c8");
    grid.position.set(
      Math.round(center.x / scale) * scale,
      0.002,
      Math.round(center.z / scale) * scale,
    );
    ground.scale.setScalar(radius * 80);
    ground.position.set(center.x, 0, center.z);
    scene.add(grid);
    const s = radius * 1.25;
    Object.assign(light.shadow.camera, {
      left: -s,
      right: s,
      bottom: -s,
      top: s,
      near: 0.01,
      far: radius * 7,
    });
    light.shadow.camera.updateProjectionMatrix();
    camera.near = 0.01;
    camera.far = radius * 60;
    if (siteId !== id) {
      siteId = id;
      orbit.target.copy(center);
      camera.position
        .copy(center)
        .addScaledVector(vec(0.9, 1.6, 1.75), radius * 2.5);
      camera.zoom = 1;
      orbit.update();
    }
    resize();
    sun(callbacks.current.sun);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  let press: T.Vector2 | undefined;
  function down(e: PointerEvent) {
    press = new T.Vector2(e.clientX, e.clientY);
  }
  function pick(e: PointerEvent) {
    if (
      !press ||
      e.button !== 0 ||
      press.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 4 ||
      !group
    )
      return;
    const box = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.params.Line.threshold = 0.04;
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - box.x)) / box.width - 1,
        1 - (2 * (e.clientY - box.y)) / box.height,
      ),
      camera,
    );
    for (const hit of ray.intersectObject(group, true)) {
      const user = hit.object.userData;
      const key =
        hit.instanceId == null ? user.id : "#" + user.panels[hit.instanceId];
      if (key) {
        callbacks.current.select(key);
        break;
      }
    }
  }
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointerup", pick);
  canvas.addEventListener("webglcontextlost", fail);
  orbit.addEventListener("change", draw);
  return {
    update,
    sun,
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(raf);
      orbit.removeEventListener("change", draw);
      orbit.dispose();
      canvas.removeEventListener("webglcontextlost", fail);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", pick);
      light.shadow.dispose();
      release(scene);
      renderer.dispose();
    },
  };
}

export default function Scene(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof mount> | null>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  useEffect(() => {
    try {
      stage.current = mount(canvas.current!, callbacks);
    } catch {
      callbacks.current.fallback();
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  const {
    project: { design, id },
    layout,
    selected,
    sun,
  } = props;
  useEffect(() => {
    try {
      stage.current?.update(design, layout, selected, id);
    } catch {
      callbacks.current.fallback();
    }
  }, [design, layout, selected, id]);
  useEffect(() => {
    stage.current?.sun(sun);
  }, [sun.altitude, sun.azimuth]);
  return (
    <canvas
      ref={canvas}
      aria-label={props.bm ? "Model 3D tapak" : "3D site model"}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        touchAction: "none",
        cursor: "grab",
      }}
    />
  );
}
