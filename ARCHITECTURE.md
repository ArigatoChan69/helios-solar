# Architecture

## Repository map

| Area | Responsibility |
|---|---|
| src/main.tsx, ui.tsx, studio.css | React workspace, undo history, save state, language, responsive navigation |
| src/model.ts, project.ts | Project v2 contract, validated imports, typed local records and migrations |
| src/Canvas.tsx, Sidebar.tsx, Site.tsx, Scene.tsx | Metric SVG editing, calibration, optional MapLibre locator, Three.js shadow view |
| engine/ and src/geometry.ts | Rust geo and R-tree search, native fixtures, generated wasm-bindgen interface |
| src/calculation.ts, engine.worker.ts | Versioned worker scheduling, invalidation, optimization and yearly simulation |
| src/electric/ | Catalogue, PDF/CSV/JSON intake, MPPT checks and technical formats |
| src/sim/ | Solar, storage, tariffs, cash flows, local bill OCR, charts and accessible tables |
| src/Reports.tsx, pdf.ts | Customer projections and technical report generation |
| src/advice.ts, Assistant.tsx, gateway/ | Local tool schemas and optional private explanation server |
| validation/, tests/, .github/workflows/ | Python reference environment, fixtures, regression tests and CI |

The repository houses the npm studio, Rust library, independent Python validation environment and optional Node companion. The static bundle has no dependency on a server-side database or credentials. The compiled engine under src/wasm is regenerated from the locked Rust crate. Application code runs in strict TypeScript. The geometry and placement core runs as Wasm. Solar, electrical and financial models use TypeScript doubles.

## Project records and time

The portable .helios file is UTF-8 JSON. Version 2 embeds a site, a metric drawing, requested objective, selected equipment and alternate catalogue revisions, electrical assumptions, weather, load, tariff, battery and quote parameters. Project ID identifies a saved design. Family groups scenarios, and each has an independent revision and ISO timestamp. Site anchors keep latitude and longitude at input precision. Pixel coordinates are converted into local east/south metres. A local calibrated drawing has no survey-grade world registration. Calibration metadata retains the entered reference, pixel span, optional second check, north and date.

Module dimensions are taken from the selected catalogue entry on validation. A new calculation derives the Layout, MPPT allocations, string map, validation results, Simulation, quote and Report from the pinned inputs. Numerical results are deliberately regenerated rather than persisted as a second source of quantities. Reopening after an engine upgrade can change a result. Retain the application commit and exported report with an externally reviewed design. Model revisions, conditions, rates and verification attestations are user supplied.

An explicit v1 reader moves legacy target zero to a capacity search, fills the family and budget, then runs the current schema. Unknown versions, unknown fields, invalid shapes and out-of-bounds quantities are rejected. Imported projects receive new local IDs. The IndexedDB database helios-studio holds projects and up to 16 revisions per project. Undo and redo retain 40 edits in memory. Saving an older or competing edit fails visibly. Duplicate or export the conflicting copy before closing. Unreadable records are left intact. Browser profiles are shared storage, subject to quota and eviction. Clearing local site data without a separate backup loses projects.

## Recalculation

A version-1 job contains a request ID, the project without raster data and optionally a reusable layout. Numerical work begins after a short edit debounce. Cancelling terminates the worker including synchronous Wasm. The hook ignores old request IDs and will not display a result under a different dependency key. A one-minute timeout exposes retry. The cached layout is valid across weather and equipment changes that leave its inputs unchanged. Energy, budget and payback searches include their extra dependencies. Tariff edits reuse fixed-layout generation and update finance. Scenario comparisons request one worker for each displayed scenario, capped at six. No service worker participates in the computation.

The SVG omits interior cell lines at small scales or high counts. Three.js uses instancing, bounded texture resolution, resize observation, demand-driven redraws and a 2D fallback. The service worker uses a content-derived cache version and a closed list of built assets. It ignores API calls, third-party requests, posts and non-manifest files. The built page restricts scripts, workers, frames, images and network destinations. Do not host unrelated applications on the same origin as private customer designs.

## Privacy and untrusted inputs

Data stays in this browser unless a user chooses to export it. Optional navigation sends the selected area to OSM or Mapbox and a manually submitted public query to Photon. Mapbox Satellite requires a viewer-supplied public token. The token lives in dialog state, goes to the Mapbox raster endpoint in tile URLs and is excluded from the project schema, reports and service worker cache. Browser network tools can see those URLs. No customer material is sent to a language model. The optional companion accepts fixed explanation topics, validates payloads on both sides and keeps its provider key server-side. See [the gateway contract and operating limits](docs/ASSISTANT.md).

Project input is limited to 14 MB. A local plan accepts JPEG, PNG or static WebP, up to 8 MB and 25 MP, with encoded dimensions checked before decoding. A normalized browser raster replaces the original metadata. No SVG, document script, arbitrary URL or macro is needed. Reviewed imports have separate size and row limits. PDF processing reads page text, and OCR uses packaged local assets. Browser-decoded documents should still come from trusted sources. Strict validation cannot establish that a document is genuine.

The customer PDF projection excludes cost components and site identity. Only a fictional example or a complete reviewed design can show amounts. The private backup includes complete inputs. Drawings and technical reports can include custom labels, revisions and sources. Review these before distribution.
