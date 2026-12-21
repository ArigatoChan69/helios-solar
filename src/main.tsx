import { issueText } from "./issues";
import { useMemo, useEffect, useState, lazy, Suspense, useRef } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/index.css";
import "./studio.css";
import {
  Folder,
  Map,
  Undo2,
  Redo2,
  Download,
  ChevronDown,
  PanelsTopLeft,
  Sun,
  Wallet,
  BookOpen,
  FileText,
  TriangleAlert,
  Layers,
  SlidersHorizontal,
  Zap,
  ChartNoAxesCombined,
  Spline,
  Save,
  ArrowUpRight,
  Grid2X2,
  MapPin,
  PanelLeftOpen,
  LoaderCircle,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import {
  allProjects,
  save,
  sample,
  parseProject,
  now,
  empty,
  ac,
  kwp,
  download,
} from "./project";
import type { Project } from "./model";
import { Canvas } from "./Canvas";
import { useEngine } from "./calculation";
import { electrical } from "./electric/core";
import { Tree, Inspector, Explanation } from "./Sidebar";
import { Dialog, tr } from "./ui";
import Projects from "./Projects";
import SiteDialog from "./Site";
const Electrical = lazy(() =>
  import("./electric/Views").then((m) => ({ default: m.ElectricalView })),
);
const Library = lazy(() =>
  import("./electric/Views").then((m) => ({ default: m.LibraryView })),
);
const Simulation = lazy(() =>
  import("./sim/Views").then((m) => ({ default: m.SimulationView })),
);
const Finance = lazy(() =>
  import("./sim/Views").then((m) => ({ default: m.FinanceView })),
);
const Reports = lazy(() => import("./Reports"));
const Assistant = lazy(() => import("./Assistant"));
function Studio({
  initial,
  projects,
  skipped,
}: {
  initial: Project;
  projects: Project[];
  skipped: number;
}) {
  const [project, set] = useState(initial),
    [list, L] = useState(projects);
  const [tab, tabTo] = useState(1),
    [bm, lang] = useState(localStorage.getItem("helios:lang") === "ms");
  const [past, U] = useState<Project[]>([]),
    [future, R] = useState<Project[]>([]);
  const [status, stamp] = useState(""),
    [selected, select] = useState(project.design.faces[0]?.id ?? "layout");
  const [panel, show] = useState(""),
    [collapsed, collapse] = useState(false),
    [modal, display] = useState("");
  const [message, notify] = useState(""),
    timer = useRef(0);
  const t = tr(bm),
    p = project,
    d = p.design;
  const latest = useRef(p);
  latest.current = p;
  const { layout: current, sim, error: reason, retry } = useEngine(p),
    error = reason ? issueText(reason, bm) : null,
    layout = useMemo(
      () =>
        current && bm
          ? { ...current, issues: current.issues.map((s) => issueText(s, bm)) }
          : (current ?? empty),
      [current, bm],
    );
  const tabs = [
    t("Projects", "Projek"),
    t("Site designer", "Reka bentuk"),
    t("Electrical", "Elektrik"),
    t("Simulation", "Simulasi"),
    t("Finance", "Kewangan"),
    t("Reports", "Laporan"),
    t("Library", "Pustaka"),
  ];
  const icons = [
    Folder,
    Map,
    Zap,
    ChartNoAxesCombined,
    Wallet,
    FileText,
    BookOpen,
  ];
  const go = (n: number) => {
    tabTo(n);
    show("");
    display("");
  };
  const close = () => display("");
  const isSaved = status === p.id + p.revision;
  useEffect(() => {
    const reveal = () =>
      document
        .querySelector("nav .current")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [tab, bm]);
  useEffect(() => {
    if (skipped)
      notify(
        t(
          "Some local records could not be opened. Existing data was preserved.",
          "Sesetengah rekod tidak dapat dibuka. Data asal dikekalkan.",
        ),
      );
  }, [skipped]);
  const saveNow = () =>
    save(p)
      .then(() => stamp(p.id + p.revision))
      .catch(() => stamp("error"));
  useEffect(() => {
    let current = true;
    save(p)
      .then(() => {
        if (current) stamp(p.id + p.revision);
      })
      .catch(() => {
        if (current) {
          stamp("error");
          notify(
            t(
              "Save failed. Another tab may have edited this project. Export a backup or duplicate it in Projects.",
              "Simpanan gagal. Eksport sandaran atau salin projek ini.",
            ),
          );
        }
      });
    L((old) => [p, ...old.filter((a) => a.id !== p.id)]);
    return () => {
      current = false;
    };
  }, [p]);
  useEffect(() => {
    localStorage.setItem("helios:lang", bm ? "ms" : "en");
    document.documentElement.lang = bm ? "ms" : "en";
  }, [bm]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (message) timer.current = window.setTimeout(() => notify(""), 4800);
  }, [message]);
  const bad = () =>
    notify(
      t(
        "Check the input, name or geometry. No changes saved.",
        "Semak input, nama atau geometri. Tiada perubahan disimpan.",
      ),
    );
  function open(a: Project) {
    try {
      set(parseProject(a));
      U([]);
      R([]);
      select(a.design.faces[0]?.id ?? "layout");
      go(1);
    } catch {
      bad();
    }
  }
  const revise = (a: Project) => ({
    ...a,
    modified: now(),
    revision: p.revision + 1,
  });
  function update(patch: Partial<Project>) {
    if (latest.current !== p) return bad();
    try {
      const next = parseProject({ ...p, ...patch });
      if (
        !patch.design &&
        next.design.width === p.design.width &&
        next.design.length === p.design.length
      )
        next.design = p.design;
      if (!patch.equipment) next.equipment = p.equipment;
      if (!patch.settings) next.settings = p.settings;
      if (!patch.site) next.site = p.site;
      if (JSON.stringify(next) === JSON.stringify(p)) return;
      if (
        selected.startsWith("#") &&
        (patch.design || patch.equipment || patch.objective)
      )
        select("layout");
      U([...past.slice(-39), p]);
      R([]);
      set(revise(next));
    } catch {
      bad();
    }
  }
  function undo() {
    const a = past.at(-1);
    if (a) {
      if (selected.startsWith("#")) select("layout");
      R([p, ...future]);
      U(past.slice(0, -1));
      set(revise(a));
    }
  }
  function redo() {
    const a = future[0];
    if (a) {
      if (selected.startsWith("#")) select("layout");
      U([...past, p]);
      R(future.slice(1));
      set(revise(a));
    }
  }
  function remove() {
    if ([...d.faces, ...d.obstacles].some((a) => a.id === selected))
      display("delete");
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (modal || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        if (
          document.activeElement instanceof HTMLElement &&
          document.activeElement.matches("input,textarea")
        )
          document.activeElement.blur();
        else void saveNow();
      }
      if ((e.target as Element)?.closest("input,textarea,[contenteditable]"))
        return;
      if (["y", "z"].includes(k)) {
        e.preventDefault();
        if (k === "y" || e.shiftKey) redo();
        else undo();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  const props = {
    project,
    layout,
    sim,
    bm,
    update,
    select,
    go,
    selected,
    notify,
  };
  const listNow = [p, ...list.filter((a) => a.id !== p.id)];
  const siblings = listNow.filter((a) => a.family === p.family);
  const saveFile = () => {
    download(
      "design-r" + p.revision + ".helios",
      JSON.stringify(p),
      "application/json",
    );
    close();
  };
  const warnings =
    layout.issues.length +
    electrical(p, layout).checks.filter((c) => c.status !== "PASS").length;
  const count = layout.panels.length,
    requested = p.objective === "fixed" ? d.target : count;
  const loading = (
    <div className="loading">
      <LoaderCircle />
      {error || t("Calculating…", "Mengira…")}
    </div>
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <header>
          <button
            title="HELIOS by Marzuki"
            className="brand"
            onClick={() => go(0)}
          >
            <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
            HELIOS
          </button>
          <input
            key={p.id + p.name}
            className="projectName"
            defaultValue={p.name}
            aria-label={t("Project name", "Nama projek")}
            onBlur={(e) => {
              update({ name: e.target.value });
              e.target.value = p.name;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <div className="scenario">
            <Spline />
            <select
              aria-label={t("Scenario", "Senario")}
              value={p.id}
              onChange={(e) => {
                const a = siblings.find((a) => a.id === e.target.value);
                a ? open(a) : go(0);
              }}
            >
              {siblings.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.scenario}
                </option>
              ))}
              <option value="+">
                + {t("Manage scenarios", "Urus senario")}
              </option>
            </select>
            <ChevronDown />
          </div>
          <div className="spacer" />
          <button
            title={t("Undo", "Buat asal")}
            aria-label="Undo"
            disabled={!past.length}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            title={t("Redo", "Buat semula")}
            aria-label="Redo"
            disabled={!future.length}
            onClick={redo}
          >
            <Redo2 />
          </button>
          <button
            className={"saved " + (status === "error" ? "failed" : "")}
            onClick={saveNow}
            title="Ctrl+S"
          >
            <Save />
            <span>
              {isSaved
                ? t("Saved locally", "Disimpan")
                : status === "error"
                  ? t("Save failed", "Gagal simpan")
                  : t("Saving…", "Menyimpan…")}
            </span>
          </button>
          <button
            className="language"
            aria-label="English / Bahasa Melayu"
            onClick={() => lang(!bm)}
          >
            {bm ? "BM" : "EN"}
            <ChevronDown />
          </button>
          <button
            className="primary export"
            aria-label={t("Export", "Eksport")}
            onClick={() => display("export")}
          >
            <Download />
            <span>{t("Export", "Eksport")}</span>
          </button>
        </header>
        <nav>
          {tabs.map((name, i) => {
            const I = icons[i];
            return (
              <button
                key={i}
                className={tab === i ? "current" : ""}
                aria-current={tab === i ? "page" : undefined}
                onClick={(e) => {
                  go(i);
                  e.currentTarget.scrollIntoView({
                    block: "nearest",
                    inline: "nearest",
                  });
                }}
              >
                <I />
                {name}
                {tab === i && (
                  <motion.span
                    layoutId="current"
                    transition={{ duration: 0.18 }}
                  />
                )}
              </button>
            );
          })}
        </nav>
        <main>
          <div
            className={"studio " + (collapsed ? "collapsed " : "") + panel}
            hidden={tab !== 1}
          >
            <Tree
              {...props}
              collapse={() => {
                if (innerWidth > 900) collapse(true);
                show("");
              }}
              site={() => display("site")}
              assistant={() => display("assistant")}
            />
            <div className="central">
              {collapsed && (
                <button
                  className="restore"
                  aria-label="Show layers"
                  onClick={() => collapse(false)}
                >
                  <PanelLeftOpen />
                </button>
              )}
              <Canvas key={p.id} {...props} remove={remove} />
              <div className="mobileBar">
                <button
                  onClick={() => show(panel === "layers" ? "" : "layers")}
                >
                  <Layers />
                  {t("Layers", "Lapisan")}
                </button>
                <button onClick={() => display("site")}>
                  <MapPin />
                  {t("Site", "Tapak")}
                </button>
                <button
                  onClick={() =>
                    show(panel === "properties" ? "" : "properties")
                  }
                >
                  <SlidersHorizontal />
                  {t("Properties", "Sifat")}
                </button>
              </div>
            </div>
            {panel && (
              <button
                aria-label="Close sheet"
                className="scrim"
                onClick={() => show("")}
              />
            )}
            <Inspector
              {...props}
              remove={remove}
              explain={() => display("explain")}
            />
          </div>
          {tab !== 1 && (
            <div className="workspace" key={tab}>
              <div className="limit">
                <Suspense fallback={loading}>
                  {tab === 0 ? (
                    <Projects {...props} list={listNow} open={open} />
                  ) : tab === 6 ? (
                    <Library {...props} />
                  ) : tab === 2 && current ? (
                    <Electrical {...props} />
                  ) : sim ? (
                    tab === 3 ? (
                      <Simulation {...props} sim={sim} />
                    ) : tab === 4 ? (
                      <Finance {...props} sim={sim} />
                    ) : (
                      <Reports
                        {...props}
                        sim={sim}
                        backup={() => display("export")}
                      />
                    )
                  ) : (
                    loading
                  )}
                </Suspense>
              </div>
            </div>
          )}
        </main>
        <footer>
          <button onClick={() => display("explain")}>
            <PanelsTopLeft />
            <span>{t("Usable area", "Luas guna")}</span>
            <b>{current ? layout.usable.toFixed(2) : "—"} m²</b>
          </button>
          <button onClick={() => go(1)}>
            <Grid2X2 />
            <span>{t("Panels", "Panel")}</span>
            <b>
              {current ? count : "—"} / {requested}
            </b>
          </button>
          <button onClick={() => display("explain")}>
            <Sun />
            <span>DC</span>
            <b data-testid="kwp">
              {current ? kwp(p, layout).toFixed(2) : "—"} kWp
            </b>
          </button>
          <button onClick={() => go(2)}>
            <Zap />
            <span>AC</span>
            <b>{ac(p).toFixed(2)} kW</b>
          </button>
          <button className="warning" onClick={() => go(2)}>
            <TriangleAlert />
            {warnings} <span>{t("to review", "semakan")}</span>
          </button>
          <button className="fresh" onClick={() => go(3)}>
            <i className={sim ? "green" : ""} />
            {sim
              ? t("Simulation current", "Simulasi terkini")
              : error
                ? t("Check inputs", "Semak input")
                : t("Calculating…", "Mengira…")}
          </button>
        </footer>
        {modal === "site" && <SiteDialog {...props} close={close} />}
        {modal === "assistant" && (
          <Suspense fallback={loading}>
            <Assistant {...props} close={close} />
          </Suspense>
        )}
        {modal === "explain" && (
          <Dialog
            title={t("Calculation details", "Butiran pengiraan")}
            close={close}
          >
            {sim ? <Explanation {...props} /> : loading}
            <button onClick={() => go(2)}>
              {t("Review electrical checks", "Semakan elektrik")}
              <ArrowUpRight />
            </button>
          </Dialog>
        )}
        {modal === "delete" && (
          <Dialog
            title={t("Delete selected object?", "Padam objek dipilih?")}
            close={close}
          >
            <button
              className="primary"
              onClick={() => {
                update({
                  design: {
                    ...d,
                    faces: d.faces.filter((f) => f.id !== selected),
                    obstacles: d.obstacles.filter((o) => o.id !== selected),
                    locked: d.locked.filter((o) => o.faceId !== selected),
                  },
                });
                select("layout");
                close();
              }}
            >
              {t("Delete", "Padam")}
            </button>
          </Dialog>
        )}
        {modal === "export" && (
          <Dialog
            title={t("Export design", "Eksport reka bentuk")}
            close={close}
          >
            <div className="stack">
              <p>
                {t(
                  "Private project backup includes the site, local plan, load, catalogue and internal costs. Keep this file private.",
                  "Sandaran peribadi termasuk tapak, pelan, beban, katalog dan kos dalaman. Simpan secara sulit.",
                )}
              </p>
              <button className="primary" onClick={saveFile}>
                <Download />
                {t("Download project", "Muat turun projek")} · .helios
              </button>
              <button onClick={() => go(5)}>
                <FileText />
                {t(
                  "Reports, drawings & customer PDFs",
                  "Laporan, lukisan dan PDF pelanggan",
                )}
              </button>
            </div>
          </Dialog>
        )}
        {(message || error) && (
          <button
            role="alert"
            className="toast"
            onClick={() => {
              notify("");
              if (error) retry();
            }}
          >
            {message || error + " · " + t("Retry", "Cuba lagi")}
          </button>
        )}
      </div>
    </MotionConfig>
  );
}
async function start() {
  const { items: list, skipped } = await allProjects().catch(() => ({
    items: [] as Project[],
    skipped: 1,
  }));
  const initial =
    list.find((p) => p.id === localStorage.getItem("helios:last")) ??
    list[0] ??
    sample();
  createRoot(document.getElementById("root")!).render(
    <Studio initial={initial} projects={list} skipped={skipped} />,
  );
  if (import.meta.env.PROD && "serviceWorker" in navigator)
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js");
}
void start();
