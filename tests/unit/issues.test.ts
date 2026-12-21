import { expect, test } from "vitest";
import { issueText } from "../../src/issues";

const warnings = [
  ["Check dimensions, spacing, tilt or design size.", "ukuran"],
  ["Search limit reached. Split the site into smaller designs.", "Had carian"],
  [
    "Requested quantity not reached. Review face dimensions, orientation, setbacks, exclusions and spacing.",
    "jarak tepi",
  ],
  [
    "Locked count exceeds target. Unlock modules or raise the quantity.",
    "melebihi sasaran",
  ],
  ["No in-budget array. Check costs and locks.", "bajet"],
  ["No viable payback found. Showing a capacity candidate.", "tempoh pulangan"],
  ["Engine stopped. Check geometry and local assets.", "fail tempatan"],
  ["Calculation unavailable", "Pengiraan tidak tersedia"],
];

test.each(warnings)(
  "translates worker or geometry warning %s",
  (message, phrase) => {
    expect(issueText(message, false)).toBe(message);
    expect(issueText(message, true)).toContain(phrase);
  },
);

test.each([
  ["setbacks and exclusions leave no usable area.", "Tiada ruang"],
  [
    "overlaps a previous face. Remove the overlap to include this face.",
    "bertindih",
  ],
  [
    "fix crossing edges, duplicate vertices or invalid face settings.",
    "bersilang",
  ],
  ["fix exclusion geometry or buffer before placing modules.", "penampan"],
])("preserves the full user label for %s", (detail, phrase) => {
  const name = "Blok B: Roof 01 ($1)";
  const input = name + ": " + detail;
  expect(issueText(input, false)).toBe(input);
  const output = issueText(input, true);
  expect(output.startsWith(name)).toBe(true);
  expect(output).toContain(phrase);
});

test.each([1, 17])("preserves the number of locks (%i)", (count) => {
  const input =
    count +
    " conflicting lock(s) excluded. Check dimensions, clearance and face alignment.";
  expect(issueText(input, false)).toBe(input);
  expect(issueText(input, true)).toContain(count + " panel yang dikunci");
});

test("preserves unknown diagnostics without interpreting them", () => {
  for (const message of [
    "",
    "constructor",
    "Roof: future warning",
    "Calculation unavailable (offline)",
  ]) {
    expect(issueText(message, true)).toBe(message);
  }
});
