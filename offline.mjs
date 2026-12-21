// Only cache immutable application resources identified by this exact build.
// No project images, API responses, external map tiles or search queries.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const notices = [];
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev || pkg.optional) continue;
  const name = path.split("node_modules/").pop();
  const files = readdirSync(path).filter((f) =>
    /^(license|notice|copying)(\.(md|txt))?$/i.test(f),
  );
  notices.push(
    [
      name + " " + pkg.version + " · " + (pkg.license || "See package"),
      ...files.map((f) => readFileSync(path + "/" + f, "utf8")),
    ].join("\n"),
  );
}
writeFileSync(
  "dist/THIRD-PARTY.txt",
  notices.join("\n\n====================\n\n"),
);
const policy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' blob: data: https://photon.komoot.io https://tile.openstreetmap.org",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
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
