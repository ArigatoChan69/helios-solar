import { useEffect, useState } from "react";
import {
  Plus,
  Copy,
  FolderOpen,
  Upload,
  History,
  House,
  Factory,
} from "lucide-react";
import { checkPlan } from "./raster";
import { calculate } from "./calculation";
import { finance } from "./sim/core";
import { fork, historyFor, sample, parseProject, kwp } from "./project";
import type { Project } from "./model";
import { tr, type Editor } from "./ui";

function Comparison({ p, bm }: { p: Project; bm: boolean }) {
  const [values, V] = useState<string[]>([]);
  useEffect(
    () =>
      calculate({ v: 1, id: 1, project: p }, (r) => {
        if ("error" in r) {
          V([r.error ?? "—"]);
          return;
        }
        const f = finance(p, r.layout, r.sim);
        V([
          kwp(p, r.layout).toFixed(2),
          r.sim.annual.toFixed(),
          f.complete ? f.price.toFixed(2) : "—",
          f.complete ? f.savings.toFixed(2) : "—",
          f.payback?.toFixed(2) ?? "—",
        ]);
      }),
    [p],
  );
  return (
    <tr>
      <td>
        {p.scenario}{" "}
        {p.settings.battery.enabled ? " · " + (bm ? "Bateri" : "Battery") : ""}
      </td>
      {values.length ? values.map((v, i) => <td key={i}>{v}</td>) : <td>…</td>}
    </tr>
  );
}
type P = Editor & { list: Project[]; open: (p: Project) => void };
export default function Projects({
  list,
  open,
  project: p,
  update,
  bm,
  notify,
}: P) {
  const [versions, V] = useState<Project[]>([]),
    [title, S] = useState(""),
    [show, H] = useState(false);
  const t = tr(bm);
  const variants = list.filter((a) => a.family === p.family);
  const add = (name: string, hybrid = false, expanded = false) => {
    const a = fork(p, name.trim());
    if (hybrid)
      a.settings = {
        ...a.settings,
        battery: { ...a.settings.battery, enabled: true },
      };
    if (expanded) a.objective = "capacity";
    open(a);
  };
  async function upload(file: File) {
    try {
      if (file.size > 14e6 || !file.name.toLowerCase().endsWith(".helios"))
        throw Error();
      const a = parseProject(JSON.parse(await file.text()));
      if (a.site.plan) await checkPlan(a.site.plan.image);
      open({ ...fork(a), name: a.name });
    } catch {
      notify(
        t(
          "Invalid or oversized .helios file.",
          "Fail .helios tidak sah atau terlalu besar.",
        ),
      );
    }
  }
  return (
    <div className="stack projects">
      <div className="row wrap">
        <h2>{t("Local projects", "Projek tempatan")}</h2>
        <div className="actions">
          <label className="fileButton">
            <Upload />
            {t("Import", "Import")} .helios
            <input
              type="file"
              accept=".helios"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
              }}
            />
          </label>
          <button onClick={() => open(sample("house"))}>
            <House />
            Kota Bharu
          </button>
          <button onClick={() => open(sample("factory"))}>
            <Factory />
            {t("Factory", "Kilang")} · 1,000
          </button>
          <button className="primary" onClick={() => open(sample("blank"))}>
            <Plus />
            {t("New project", "Projek baharu")}
          </button>
        </div>
      </div>
      <p>
        {t(
          "Stored on this browser profile. Other people using it can access these projects. Export a private backup before clearing browser data.",
          "Disimpan dalam profil pelayar ini. Pengguna lain boleh mengakses projek. Eksport salinan sebelum memadam data.",
        )}
      </p>
      <section>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("Project", "Projek"),
                  t("Scenario", "Senario"),
                  t("Revision", "Semakan"),
                  t("Saved", "Disimpan"),
                  "",
                ].map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td>
                    <b>{a.name}</b>
                  </td>
                  <td>{a.scenario}</td>
                  <td>r{a.revision}</td>
                  <td>
                    {new Date(a.modified).toLocaleString(
                      bm ? "ms-MY" : "en-GB",
                      { timeZone: "Asia/Kuala_Lumpur" },
                    )}{" "}
                    MYT
                  </td>
                  <td>
                    <div className="actions">
                      <button onClick={() => open(a)}>
                        <FolderOpen />
                        {t("Open", "Buka")}
                      </button>
                      <button
                        title={t("Duplicate", "Salin")}
                        onClick={() => open(fork(a))}
                      >
                        <Copy />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <div className="row wrap">
          <h3>
            {p.name} · {t("Compare scenarios", "Banding senario")}
          </h3>
          <button
            onClick={async () => {
              V(await historyFor(p.id));
              H(!show);
            }}
          >
            <History />
            {t("Version history", "Sejarah versi")}
          </button>
        </div>
        {show && (
          <div className="actions">
            {versions.map((a) => (
              <button
                key={a.revision}
                disabled={a.revision === p.revision}
                onClick={() => {
                  update(a);
                  H(false);
                }}
              >
                {t("Restore", "Pulihkan")} r{a.revision}
              </button>
            ))}
          </div>
        )}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("Scenario", "Senario"),
                  "kWp",
                  t("kWh / year", "kWh / tahun"),
                  t("Total RM", "Jumlah RM"),
                  t("Net savings RM", "Penjimatan RM"),
                  t("Payback (y)", "Pulangan (thn)"),
                ].map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {variants.slice(0, 6).map((a) => (
                <Comparison p={a} key={a.id} bm={bm} />
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {t(
            "Preliminary estimates · up to six most recent designs. Each copy keeps its own component and tariff revisions.",
            "Anggaran awal · sehingga enam reka bentuk terkini. Setiap salinan menyimpan semakan komponen dan tarif sendiri.",
          )}
        </p>
        <div className="actions">
          <input
            placeholder={t("New scenario name", "Nama senario")}
            maxLength={80}
            value={title}
            onChange={(e) => S(e.target.value)}
          />
          <button disabled={!title.trim()} onClick={() => add(title)}>
            <Plus />
            {t("Copy scenario", "Salin senario")}
          </button>
          <button onClick={() => add(t("Hybrid", "Hibrid"), true)}>
            <Plus />
            {t("Hybrid", "Hibrid")}
          </button>
          <button onClick={() => add(t("Expanded", "Diperluas"), false, true)}>
            <Plus />
            {t("Expanded", "Diperluas")}
          </button>
        </div>
      </section>
      {import.meta.env.PROD && (
        <p>
          <a
            href={import.meta.env.BASE_URL + "THIRD-PARTY.txt"}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("Third-party notices", "Notis pihak ketiga")}
          </a>
        </p>
      )}
    </div>
  );
}
