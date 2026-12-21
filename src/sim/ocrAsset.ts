import type { Plugin } from "vite";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Tesseract resolves <language>.traineddata.gz by convention, so keep that filename.
export function ocrAsset(): Plugin {
  const resolve = createRequire(import.meta.url).resolve;
  const fileName = "ocr/eng.traineddata.gz";
  const language = resolve(
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  );
  return {
    name: "helios-local-ocr",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== server.config.base + fileName) return next();
        res.setHeader("Content-Type", "application/gzip");
        res.end(readFileSync(language));
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName,
        source: readFileSync(language),
      });
      this.emitFile({
        type: "asset",
        fileName: "ocr/APACHE-LICENSE.txt",
        source: readFileSync(resolve("tesseract.js/LICENSE.md")),
      });
    },
  };
}
