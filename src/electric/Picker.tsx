import type { Equipment, Inverter, Module } from "./core";
export function choose(
  e: Equipment,
  kind: "inverter" | "module",
  record: Inverter | Module,
): Equipment {
  if (e[kind] === record) return e;
  if (kind === "module")
    return {
      ...e,
      module: record as Module,
      modules: [e.module, ...e.modules.filter((r) => r !== record)],
    };
  return {
    ...e,
    inverter: record as Inverter,
    inverters: [e.inverter, ...e.inverters.filter((r) => r !== record)],
  };
}
export function RecordSelect({
  e,
  bm,
  kind,
  change,
}: {
  e: Equipment;
  bm: boolean;
  kind: "inverter" | "module";
  change: (e: Equipment) => void;
}) {
  const choices = [
    e[kind],
    ...(kind === "module" ? e.modules : e.inverters),
  ].filter((x) => !e.supplierOnly || x.supplier === e.supplierOnly);
  return (
    <label>
      {kind === "module"
        ? bm
          ? "Modul"
          : "Module"
        : bm
          ? "Penyongsang"
          : "Inverter"}
      <select
        value={0}
        onChange={(ev) => change(choose(e, kind, choices[+ev.target.value]))}
      >
        {choices.map((r, j) => (
          <option value={j} key={j}>
            {r.name} · {"kw" in r ? r.kw + " kW" : r.wp + " Wp"} · {r.revision}{" "}
            · {r.supplier} · {r.region} {r.demo ? "(demo)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
