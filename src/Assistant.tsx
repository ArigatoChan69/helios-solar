import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowUpRight, Check, ShieldCheck } from "lucide-react";
import { Dialog, tr, type Editor } from "./ui";
import { accept, labels, review, type Topic } from "./advice";
import { request, status, answer } from "../gateway/contract";
import type { z } from "zod";

function PrivateExplanation({ topic, bm }: { topic: Topic; bm: boolean }) {
  const [provider, setProvider] =
    useState<z.infer<typeof status>["provider"]>();
  const [consent, allow] = useState(false),
    [working, busy] = useState(false),
    [message, say] = useState("");
  const t = tr(bm);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function ask() {
    if (active.current) return;
    const ctl = new AbortController();
    active.current = ctl;
    busy(true);
    say("");
    try {
      const data = request.parse(
        provider
          ? {
              op: "explain",
              topic,
              language: bm ? "ms" : "en",
              provider,
              consent,
            }
          : { op: "status" },
      );
      const r = await fetch(import.meta.env.BASE_URL + "api/assistant", {
        method: "POST",
        mode: "same-origin",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(22000)]),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (
        !r.ok ||
        !r.headers.get("content-type")?.startsWith("application/json")
      )
        throw Error();
      const value = await r.json();
      if (data.op === "status") setProvider(status.parse(value).provider);
      else say(answer.parse(value).text);
    } catch {
      if (!provider) setProvider(null);
      else
        say(
          t(
            "Explanation unavailable. Continue with local results.",
            "Penerangan tidak tersedia. Gunakan hasil tempatan.",
          ),
        );
    } finally {
      active.current = null;
      busy(false);
      allow(false);
    }
  }
  return (
    <details>
      <summary style={{ cursor: "pointer" }}>
        {t("Optional AI explanation", "Penerangan AI pilihan")}
      </summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <p>
          {t(
            "Requires a private local gateway. AI cannot change the design or certify safety.",
            "Memerlukan gerbang tempatan peribadi. AI tidak boleh mengubah reka bentuk atau mengesahkan keselamatan.",
          )}
        </p>
        {provider === null && (
          <strong role="status">
            {t(
              "No configured gateway. Local rules remain available.",
              "Tiada gerbang tersedia. Peraturan tempatan kekal tersedia.",
            )}
          </strong>
        )}
        {provider && (
          <label
            style={{ display: "flex", alignItems: "start", lineHeight: 1.5 }}
          >
            <input
              type="checkbox"
              disabled={working}
              checked={consent}
              onChange={(e) => allow(e.target.checked)}
            />
            {t(
              "Send only this fixed topic and language to ",
              "Hantar topik tetap dan bahasa sahaja kepada ",
            )}
            {provider} ({topic}, {bm ? "ms" : "en"}).{" "}
            {t(
              "No project data. Provider fees may apply.",
              "Tiada data projek. Caj pembekal mungkin dikenakan.",
            )}
          </label>
        )}
        <button disabled={working || (!!provider && !consent)} onClick={ask}>
          {working
            ? t("Waiting…", "Menunggu…")
            : provider
              ? t("Request explanation", "Minta penerangan")
              : t("Check local gateway", "Semak gerbang tempatan")}
        </button>
        {message && (
          <p
            role="status"
            style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            {message}
          </p>
        )}
      </div>
    </details>
  );
}
export default function Assistant(props: Editor & { close: () => void }) {
  const { project, layout, sim, bm, close, go, update, notify } = props,
    t = tr(bm);
  const [topic, set] = useState<Topic>("layout"),
    [filter, search] = useState("");
  const selection = { topic, bm, filter: topic === "catalogue" ? filter : "" };
  const info = useMemo(() => {
    try {
      return review(selection, { project, layout, sim });
    } catch {
      return null;
    }
  }, [project, layout, sim, bm, topic, filter]);
  function apply() {
    if (!info?.change) return;
    try {
      update(accept(selection, { project, layout, sim }, info.change));
      close();
      notify(
        t(
          "Design updated. Undo is available.",
          "Reka bentuk dikemas kini. Boleh buat asal.",
        ),
      );
    } catch {
      notify(
        t(
          "Review the latest results before applying.",
          "Semak hasil terkini sebelum menerapkan perubahan.",
        ),
      );
    }
  }
  return (
    <Dialog title={t("Design assistant", "Pembantu reka bentuk")} close={close}>
      <div className="stack" style={{ overflowWrap: "anywhere" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            color: "#236b52",
          }}
        >
          <ShieldCheck size={17} />
          {t(
            "Local rules · Project data stays on this device",
            "Peraturan tempatan · Data projek kekal pada peranti ini",
          )}
        </div>
        <label>
          {t("Review", "Semakan")}
          <select value={topic} onChange={(e) => set(e.target.value as Topic)}>
            {Object.entries(labels).map(([key, value]) => (
              <option key={key} value={key}>
                {t(...value)}
              </option>
            ))}
          </select>
        </label>
        {topic === "catalogue" && (
          <label>
            {t(
              "Model, supplier, region or revision",
              "Model, pembekal, rantau atau semakan",
            )}
            <input
              type="search"
              maxLength={80}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        )}
        {!info ? (
          <p role="alert">
            {t(
              "Check the inputs and wait for the current calculation.",
              "Semak input dan tunggu pengiraan semasa.",
            )}
          </p>
        ) : (
          <>
            <div aria-live="polite" style={{ lineHeight: 1.55 }}>
              <strong style={{ fontSize: 17 }}>{info.summary}</strong>
              <ul style={{ paddingLeft: 20 }}>
                {info.details.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
            {info.change && (
              <div
                className="stack"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: "#f2f5f7",
                  gap: 10,
                }}
              >
                <strong>{t("Proposed change", "Cadangan perubahan")}</strong>
                <p>{info.change.preview}</p>
                <button className="primary" onClick={apply}>
                  <Check />
                  {t("Apply change", "Gunakan perubahan")}
                </button>
              </div>
            )}
            <button onClick={() => go(info.tab)}>
              {t("Open workspace", "Buka ruang kerja")}
              <ArrowUpRight />
            </button>
          </>
        )}
        <PrivateExplanation key={topic} topic={topic} bm={bm} />
      </div>
    </Dialog>
  );
}
