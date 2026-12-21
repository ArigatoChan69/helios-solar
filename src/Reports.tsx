import { useState } from "react";
import { download, kwp } from "./project";
import { bom, dxf, singleLine, schedule } from "./electric/exports";
import { electrical } from "./electric/core";
import type { Simulation } from "./sim/core";
import { type Editor, tr } from "./ui";
import { Download, FileText } from "lucide-react";

export default function Reports({
  project: p,
  layout: l,
  sim,
  bm,
  backup,
  notify,
}: Editor & { sim: Simulation; backup: () => void }) {
  const t = tr(bm),
    [busy, B] = useState(false);
  const docs = [
    t("Customer proposal", "Cadangan pelanggan"),
    t("Quotation", "Sebut harga"),
    t("Technical calculations", "Pengiraan teknikal"),
    t("Roof layout", "Pelan bumbung"),
    t("CAD drawing", "Lukisan CAD"),
    t("Single-line diagram", "Gambar rajah satu garisan"),
    t("String schedule", "Jadual rentetan"),
    t("Bill of materials", "Senarai bahan"),
  ];
  const names = [
    "proposal.pdf",
    "quotation.pdf",
    "calculations.pdf",
    "layout.pdf",
    "roof.dxf",
    "single-line.svg",
    "strings.csv",
    "bom.xlsx",
  ];
  const get = async (i: number) => {
    B(true);
    try {
      const mime = [
        "application/dxf",
        "image/svg+xml",
        "text/csv;charset=utf-8",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ];
      const data =
        i < 4
          ? await (await import("./pdf")).makePdf(p, l, sim, i, bm)
          : [dxf, singleLine, schedule, bom][i - 4](p, l, bm);
      download(
        "HELIOS-r" + p.revision + "-" + names[i],
        data,
        i < 4 ? "application/pdf" : mime[i - 4],
      );
    } catch {
      notify(
        t("Export failed. Check the input data.", "Eksport gagal. Semak data."),
      );
    } finally {
      B(false);
    }
  };
  const checks = electrical(p, l, bm).checks.filter((c) => c.status !== "PASS");
  return (
    <div className="stack">
      <div className="row wrap">
        <h2>{t("Reports & drawings", "Laporan dan lukisan")}</h2>
        <button onClick={backup}>
          <Download />
          .helios · {t("Private backup", "Sandaran peribadi")}
        </button>
      </div>
      <section className="stack">
        <h3>
          {p.name} · {p.scenario} · r{p.revision}
        </h3>
        <p>
          {t("Preliminary", "Awal")} · {kwp(p, l).toFixed(2)} kWp ·{" "}
          {checks.length + l.issues.length}{" "}
          {t("items to review", "perkara untuk disemak")}.{" "}
          {t(
            "Customer PDFs omit supplier prices, margins, address, plan image and load records. Check all labels before sharing.",
            "PDF pelanggan mengecualikan harga pembekal, margin, alamat, imej pelan dan rekod beban. Semak semua label sebelum berkongsi.",
          )}
        </p>
        {docs.map((name, i) => (
          <div className="row" key={i}>
            <strong>
              <FileText />
              {name}
            </strong>
            <button aria-label={name} disabled={busy} onClick={() => get(i)}>
              <Download />
              {names[i].split(".")[1].toUpperCase()}
            </button>
          </div>
        ))}
      </section>
      <section>
        <h3>{t("Review before use", "Semak sebelum guna")}</h3>
        {[...l.issues, ...checks.map((c) => c.name + " · " + c.status)].map(
          (a, i) => (
            <p key={i}>{a}</p>
          ),
        )}
      </section>
    </div>
  );
}
