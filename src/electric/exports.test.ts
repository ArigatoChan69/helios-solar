import { it, expect, describe } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { sample, rect, empty } from "../project";
import { singleLine, bom, dxf, schedule } from "./exports";
import { writeFileSync } from "node:fs";

describe("Technical exports", () => {
  const p = sample();
  p.name = "Private project";
  p.site.name = "Private address";
  p.equipment.module.price = 987654;
  p.equipment.inverter.price = 123456;
  p.equipment.inverters[0].name = "unselected model";
  p.settings.cash.markup = 0.456123;
  const l = {
    ...empty,
    panels: Array.from({ length: 8 }, (_, j) => ({
      faceId: "roof",
      locked: false,
      points: rect(1 + (j % 4) * 1.2, 1 + Math.floor(j / 4) * 2.5, 1.134, 2.3),
    })),
  };
  const csv = schedule(p, l, false),
    svg = singleLine(p, l, false),
    cad = dxf(p, l, false),
    xlsx = bom(p, l, false);
  const files = unzipSync(xlsx);
  const workbook = Object.values(files)
    .map((x) => strFromU8(x))
    .join("\n");
  it("marks documents preliminary and omits prices, unused variants, customer information and markup", () => {
    for (const body of [csv, svg, cad, workbook]) {
      expect(body).toContain("PRELIMINARY");
      expect(body).toContain("UNVERIFIED");
      expect(body).toContain("DEMO-01");
      expect(body).not.toMatch(/Private|987654|123456|456123|unselected model/);
    }
    if (process.env.HELIOS_FIXTURES === "1") {
      for (const [ext, s] of Object.entries({ csv, svg, dxf: cad, xlsx }))
        writeFileSync(".local/redacted." + ext, s);
    }
  });
  it("preserves source axes with positive north and annotates dimensions", () => {
    expect(cad).toContain("$INSUNITS\r\n70\r\n6\r\n");
    expect(cad).toContain("10\r\n10\r\n20\r\n-7");
    expect(cad).toContain("10 m");
    expect(cad.split("LWPOLYLINE")).toHaveLength(12);
  });
  it("contains a workbook with BOM, string allocation, checks and numeric quantities", () => {
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Review"');
    expect(strFromU8(files["xl/worksheets/sheet1.xml"])).toContain(
      'r="C2" s="2"><v>8</v>',
    );
    expect(strFromU8(files["xl/worksheets/sheet2.xml"])).toContain(
      "P1 P2 P3 P4 P5 P6 P7 P8",
    );
    expect(strFromU8(files["xl/worksheets/sheet3.xml"])).toContain(
      "maximum Voc",
    );
  });
  it("prevents spreadsheet formulas, active SVG and DXF control-group injection", () => {
    const unsafe = structuredClone(p);
    unsafe.equipment.module.name = " =SUM(1,2)";
    unsafe.equipment.inverter.name = "</text><script>alert(1)</script>";
    unsafe.site.source = "\r\n0\r\nENDSEC\r\n";
    expect(schedule(unsafe, l, true)).toContain("'=SUM(1,2)");
    expect(singleLine(unsafe, l, true)).not.toContain("<script>");
    expect(dxf(unsafe, l, true).split("\r\nENDSEC\r\n")).toHaveLength(4);
    const xml = Object.values(unzipSync(bom(unsafe, l, true)))
      .map((b) => strFromU8(b))
      .join("");
    expect(xml).not.toMatch(/<f>|<script>/);
  });
});
