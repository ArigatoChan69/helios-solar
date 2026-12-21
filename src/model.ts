import type { Equipment } from "./electric/core";
import type { Settings } from "./sim/core";

export type Point = { x: number; y: number };
export type Face = {
  id: string;
  name: string;
  points: Point[];
  tilt: number;
  azimuth: number;
  setback: number;
  plane: boolean;
};
export type Obstacle = {
  id: string;
  name: string;
  points: Point[];
  height: number;
  buffer: number;
  kind: string;
};
export type Panel = { faceId: string; points: Point[]; locked: boolean };
export type LayoutInput = {
  faces: Face[];
  obstacles: Obstacle[];
  width: number;
  length: number;
  gap: number;
  rowGap: number;
  rackTilt: number;
  orientation: "portrait" | "landscape" | "auto";
  target: number;
  locked: Panel[];
};
export type Layout = {
  panels: Panel[];
  usable: number;
  horizontal: number;
  surface: number;
  issues: string[];
  elapsed: number;
  regions?: { faceId: string; rings: Point[][] }[];
  rejected?: { boundary: number; obstruction: number; spacing: number };
};
export type Site = {
  name: string;
  lat: number;
  lon: number;
  source: string;
  uncertainty: number;
  verify: boolean;
  plan?: {
    image: string;
    x: number;
    y: number;
    w: number;
    h: number;
    angle: number;
    calibration?: {
      measured: number;
      pixels: number;
      checked: number | null;
      residual: number | null;
      at: string;
    };
  };
};
export type Project = {
  id: string;
  version: 2;
  name: string;
  scenario: string;
  family: string;
  revision: number;
  modified: string;
  site: Site;
  design: LayoutInput;
  equipment: Equipment;
  settings: Settings;
  objective: "fixed" | "capacity" | "budget" | "energy" | "payback";
  budget: number;
};
