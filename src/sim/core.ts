import type { Project, Layout } from "../model";
import { electrical } from "../electric/core";
import type { Inverter } from "../electric/catalogue";
import { days } from "./inputs";
import { poa, pvwatts, shading, sun, synthetic } from "./solar";
export { sun } from "./solar";
export { settingsSchema, type Settings } from "./inputs";
export { finance, quote, type Finance } from "./finance";

const { min, max } = Math;
export const integrate = (powers: number[], hours: number) =>
  powers.reduce((s, p) => s + p * hours, 0);

function efficiency(inverter: Inverter, kW: number) {
  const curve = inverter.curve;
  if (!curve.length) return inverter.efficiency ?? 0.96;
  const t = kW / inverter.kw;
  for (let i = 0; i < curve.length; i++)
    if (t <= curve[i].load) {
      const b = curve[i],
        a = curve[i - 1];
      if (!a) return b.efficiency;
      return (
        a.efficiency +
        ((b.efficiency - a.efficiency) * (t - a.load)) / (b.load - a.load)
      );
    }
  return curve[curve.length - 1].efficiency;
}

export function simulate(project: Project, layout: Layout) {
  const { site, design, equipment } = project;
  const settings = project.settings.yield;
  const { module, inverter, count } = equipment;
  const weather = settings.mode === "import" ? settings.weather : null;
  const dt = weather?.dt ?? 1;
  const year = weather?.year ?? settings.year;
  const dayCount = days(year),
    intervals = 24 / dt;
  const ac = new Array<number>(dayCount * intervals).fill(0);
  const monthly = new Array<number>(12).fill(0);
  // Energy at the output of each adjacent conversion stage.
  const stages = new Array<number>(11).fill(0);
  const stc = (layout.panels.length * module.wp) / 1000;
  const strings = electrical(project, layout).allocation;
  const assigned =
    stc > 0 &&
    strings.reduce((n, s) => n + s.panels.length, 0) === layout.panels.length;
  const units = Array.from(new Set(strings.map((s) => s.unit)));
  const dc = new Float64Array(assigned ? units.length : 1);
  const faces = design.faces
    .map((face) => {
      const panels = layout.panels.filter((p) => p.faceId === face.id);
      const power = (panels.length * module.wp) / 1000;
      const groups = assigned
        ? strings
            .filter((s) => s.faceId === face.id)
            .map((s) => ({
              fraction: s.panels.length / panels.length,
              unit: units.indexOf(s.unit),
              limit: min(
                inverter.inputImp ?? Infinity,
                (inverter.mpptImp ?? Infinity) / s.parallel,
              ),
            }))
        : [{ fraction: 1, unit: 0, limit: Infinity }];
      return {
        id: face.id,
        power,
        azimuth: face.azimuth,
        tilt: face.tilt || design.rackTilt,
        groups,
        beamShade: shading(face, panels, design.obstacles, design.rackTilt),
        direct: 0,
        diffuse: 0,
        ground: 0,
        shaded: 0,
      };
    })
    .filter((f) => f.power > 0);
  const quick = settings.mode === "quick";
  let day = 0;
  for (let month = 0; month < 12; month++) {
    const monthDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    for (let k = 0; k < monthDays; k++, day++) {
      if (quick && k) {
        ac.copyWithin(day * 24, (day - 1) * 24, day * 24);
        continue;
      }
      const duration = dt * (quick ? monthDays : 1);
      const doy = day + 1 + (quick ? Math.floor(monthDays / 2) : 0);
      for (let j = 0; j < intervals; j++) {
        const index = day * intervals + j;
        const hour = (j + 0.5) * dt;
        const pos = sun(site.lat, site.lon, doy, hour, dayCount);
        if (pos.altitude <= 0 || !stc) continue;
        const w = weather?.rows[index];
        const sky = w
          ? { ghi: w[0], dni: w[1], dhi: w[2], temp: w[3] }
          : synthetic(pos.altitude, doy, hour);
        dc.fill(0);
        for (const f of faces) {
          const plane = poa(pos, sky, f.tilt, f.azimuth, settings.albedo);
          const shade = plane.direct > 0 ? plane.direct * f.beamShade(pos) : 0;
          f.direct += (plane.direct * duration) / 1000;
          f.diffuse += (plane.diffuse * duration) / 1000;
          f.ground += (plane.ground * duration) / 1000;
          f.shaded += (shade * duration) / 1000;
          const g = (plane.total - shade) * (1 - settings.soiling);
          const cell = sky.temp + (((module.noct ?? 45) - 20) * g) / 800;
          const watts = pvwatts(g, cell, f.power, module.gamma ?? -0.0035);
          stages[0] += ((plane.total * f.power) / 1000) * duration;
          stages[1] += (((plane.total - shade) * f.power) / 1000) * duration;
          stages[2] += ((g * f.power) / 1000) * duration;
          stages[3] += watts * duration;
          const matched = watts * (1 - settings.mismatch);
          stages[4] += matched * duration;
          const wired = matched * (1 - settings.dcWire);
          stages[5] += wired * duration;
          const current = ((module.imp ?? 0) * g) / 1000;
          for (const group of f.groups) {
            dc[group.unit] +=
              wired *
              group.fraction *
              (current > group.limit ? group.limit / current : 1);
          }
        }
        let net = 0;
        for (const power of dc) {
          stages[6] += power * duration;
          const multiplier = assigned ? 1 : count;
          const converted = power * efficiency(inverter, power / multiplier);
          stages[7] += converted * duration;
          net += min(converted, inverter.kw * multiplier);
        }
        stages[8] += net * duration;
        net *= 1 - settings.acWire;
        stages[9] += net * duration;
        net *= settings.availability;
        stages[10] += net * duration;
        monthly[month] += net * duration;
        ac[index] = net;
      }
    }
  }
  const annual = stages[10];
  const specific = stc ? annual / stc : null;
  const pr = stages[0] > 0 ? annual / stages[0] : null;
  const poaTotal = stc ? stages[0] / stc : 0;
  return {
    annual,
    monthly,
    ac,
    dt,
    year,
    stc,
    stages,
    specific,
    pr,
    poa: poaTotal,
    clipping: stages[7] - stages[8],
    currentModel:
      assigned && !!module.imp && !!inverter.inputImp && !!inverter.mpptImp,
    faces: faces.map(({ id, power, direct, diffuse, ground, shaded }) => ({
      id,
      power,
      direct,
      diffuse,
      ground,
      shaded,
    })),
  };
}
export type Simulation = ReturnType<typeof simulate>;
