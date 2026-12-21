// Optional companion for one trusted user on localhost. No environment variables
// enter the studio bundle. Static requests are restricted to the built directory.
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { join, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { request, status, answer, provider } from "./contract.ts";

const base = "/helios-solar/";
const hosts = {
  deepseek: "https://api.deepseek.com/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};
const topics = {
  geometry: "roof-plane scale and clearances",
  catalogue: "datasheet evidence and module revisions",
  layout: "geometric fit and layout trade-offs",
  inverter: "matching an inverter and string voltage limits",
  validation: "why uncertain inputs keep a PV design provisional",
  simulation: "irradiance and approximate energy yield",
  roi: "assumptions behind solar payback",
  reports: "preliminary reports and professional review",
};
const schema = z.object({
  HELIOS_PROVIDER: provider,
  HELIOS_MODEL: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_.:/-]+$/),
  HELIOS_API_KEY: z
    .string()
    .min(1)
    .max(512)
    .regex(/^[!-~]+$/),
});
async function jsonBody(stream, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > max) throw Error("Length exceeded");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** Provider requests are generated from fixed topics. Imported text is never an input. */
export function gateway(env, send = fetch) {
  const config = schema.safeParse(env);
  let next = 0,
    active = false;
  return async (raw) => {
    const input = request.safeParse(raw);
    if (!input.success) return [400, {}];
    const q = input.data;
    const name = config.success ? config.data.HELIOS_PROVIDER : null;
    if (q.op === "status") return [200, status.parse({ provider: name })];
    if (!config.success || name !== q.provider) return [503, {}];
    if (active || Date.now() < next) return [429, {}];
    next = Date.now() + 10000;
    active = true;
    try {
      const msg =
        "Explain " +
        topics[q.topic] +
        " in " +
        (q.language === "ms" ? "Bahasa Melayu" : "English") +
        " to a rooftop solar student in at most 110 words. Plain text. No URLs, numerical prescriptions, legal claims, or approval decisions. State limitations.";
      const { HELIOS_MODEL: model, HELIOS_API_KEY: key } = config.data;
      const response = await send(hosts[name], {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(18000),
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: msg }],
          max_tokens: 320,
          stream: false,
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return [502, {}];
      }
      const json = await jsonBody(response.body, 32768);
      const clean = answer.parse({
        text: json?.choices?.[0]?.message?.content,
      });
      if (clean.text.includes(key) || /https?:|www\./i.test(clean.text))
        return [502, {}];
      return [200, clean];
    } catch {
      return [502, {}];
    } finally {
      active = false;
    }
  };
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".gz": "application/gzip",
};
export function studio(env = process.env, send = fetch) {
  const handle = gateway(env, send);
  const root = fileURLToPath(new URL("../dist/", import.meta.url));
  return createServer(
    { maxHeaderSize: 8192, requestTimeout: 25000, headersTimeout: 10000 },
    async (req, res) => {
      const authority = "127.0.0.1:" + req.socket.localPort;
      const reply = (code, payload = {}) => {
        res.writeHead(code, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify(payload));
      };
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "no-referrer");
      if (req.headers.host !== authority) return reply(403);
      if (req.url === base + "api/assistant") {
        if (
          req.method !== "POST" ||
          req.headers.origin !== "http://" + authority ||
          req.headers["content-type"] !== "application/json" ||
          (req.headers["sec-fetch-site"] &&
            req.headers["sec-fetch-site"] !== "same-origin")
        )
          return reply(403);
        try {
          const body = await jsonBody(req, 256);
          return reply(...(await handle(body)));
        } catch {
          return reply(400);
        }
      }
      if (!["HEAD", "GET"].includes(req.method) || !req.url.startsWith(base))
        return reply(404);
      const file = req.url.slice(base.length).split("?")[0] || "index.html";
      if (
        !/^[\w./-]+$/.test(file) ||
        file.includes("..") ||
        file.split("/").some((x) => x.startsWith("."))
      )
        return reply(404);
      try {
        const path = await realpath(join(root, file));
        if (!path.startsWith(root) || !root.endsWith(sep)) return reply(404);
        const data = await readFile(path);
        res.writeHead(200, {
          "Content-Type": mime[extname(path)] ?? "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        res.end(req.method === "HEAD" ? undefined : data);
      } catch {
        return reply(404);
      }
    },
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  studio().listen(5187, "127.0.0.1", () =>
    console.log(
      "HELIOS private preview at http://127.0.0.1:5187/helios-solar/",
    ),
  );
}
