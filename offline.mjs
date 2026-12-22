// Only cache immutable application resources identified by this exact build.
// No project images, API responses, external map tiles or search queries.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const supplement = readFileSync("notices/supplement.txt", "utf8");
const txt = (file) => readFileSync(file, "utf8").trim();
const notices = ["HELIOS · third-party acknowledgements", supplement];
function collect(label, path, files, license) {
  if (!files.length && !supplement.includes(label + "\n"))
    throw new Error("Missing third-party notice for " + label);
  notices.push(
    [
      label + " · " + license,
      ...files.sort().map((f) => txt(join(path, f))),
    ].join("\n"),
  );
}
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || pkg.optional) continue;
  const name = path.split("node_modules/").pop();
  const files = readdirSync(path).filter((f) =>
    /^(licen[sc]e(-mit)?|notice|copying|copyrightnotice)(\.(md|txt))?$/i.test(
      f,
    ),
  );
  if (name === "echarts") files.push("licenses/LICENSE-d3");
  if (name === "murmurhash-js") files.push("README.md");
  collect(name + " " + pkg.version, path, files, pkg.license || "See package");
}
const workerNotice = "worker.min.js.LICENSE.txt";
writeFileSync(
  "dist/assets/" + workerNotice,
  readFileSync("node_modules/tesseract.js/dist/" + workerNotice),
);
const metadata = JSON.parse(
  execFileSync(
    "cargo",
    [
      "metadata",
      "--manifest-path",
      "engine/Cargo.toml",
      "--format-version",
      "1",
      "--filter-platform",
      "wasm32-unknown-unknown",
      "--locked",
    ],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  ),
);
notices.push(
  "Rust standard library · Copyright the Rust Project Contributors · MIT or Apache-2.0. https://www.rust-lang.org/policies/licenses",
);
for (const pkg of metadata.packages) {
  if (!pkg.source) continue;
  const dir = dirname(pkg.manifest_path);
  const files = readdirSync(dir).filter((f) =>
    /^(license(-mit|-unicode)?(\.txt)?|copyright|notice)$/i.test(f),
  );
  collect(pkg.name + " " + pkg.version, dir, files, pkg.license);
}
writeFileSync(
  "dist/THIRD-PARTY.txt",
  notices.join("\n\n====================\n\n"),
);
const policy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' blob: data: https://photon.komoot.io https://tile.openstreetmap.org https://api.mapbox.com",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://api.mapbox.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
const html = readFileSync("dist/index.html", "utf8");
writeFileSync(
  "dist/index.html",
  html.replace(
    "<head>",
    '<head><meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '">',
  ),
);
const entries = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== "sw.js")
  .map((e) => (e.parentPath + "/" + e.name).slice(5))
  .sort();
const hash = createHash("sha256");
for (const name of entries)
  hash.update(name).update(readFileSync("dist/" + name));
const version = "helios-static-" + hash.digest("hex").slice(0, 16);
writeFileSync(
  "dist/sw.js",
  `
const name=${JSON.stringify(version)}, urls=${JSON.stringify(entries)}.map(path=>new URL(path,self.registration.scope).href)
self.addEventListener('install',event=>event.waitUntil(caches.open(name).then(c=>c.addAll(urls))))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key!==name&&key.startsWith('helios-static-'))await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET')return
 const url=req.url===self.registration.scope?self.registration.scope+'index.html':req.url
 if(!urls.includes(url))return
 event.respondWith(caches.open(name).then(c=>c.match(url)).then(hit=>hit||fetch(req)))
})
`,
);
console.log("Offline manifest", version, entries.length, "files");
