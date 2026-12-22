# HELIOS progress

## Foundation · 2026-12-21

Verified the isolated directory and empty private repository under ArigatoChan69. No other checkout, website or DNS resources involved. Four CPUs and 8 GiB RAM. Local Rust toolchain has wasm32-unknown-unknown and wasm-bindgen 0.2.130. Node 22.23, Chromium, Python and uv available. Inspected the installed skills and integration inventory. Selected authenticated gh, local build tools, web research and synthetic imagery. VM Computer tab with loopback only.

Initial dependency lock resolved with install scripts disabled. Production npm audit returned no known advisories. Next checkpoint is a calibrated synthetic house, editable layout, electrical screening, undo and local persistence, with simulation and reports to follow. Work in progress belongs on studio until a clean production build and browser smoke tests pass.

## Numerical checkpoint · studio

Rust geometry compiled to Wasm. Tested 18 native regressions, 4 Wasm fixtures and 6 simulation / finance tests. Factory fixture places 1,000 modules. See docs/GEOMETRY.md and validation/pvlib.json. Reproduce with npm ci --ignore-scripts, npm run wasm, cargo test --locked --manifest-path engine/Cargo.toml and npm test. Next integrate the studio, browser persistence, reports and complete browser validation.

## Integrated design studio · studio

The offline Kota Bharu sample loads 8/8 fictional 620 Wp modules, 4.96 kWp DC, 5 kW AC. The tested round trip moves an exclusion, undoes and redoes, changes quantity, refreshes, downloads a project and reopens it. The drawing, 3D model, all seven workspaces, project versions, reviewed catalogue imports, private feasibility estimates, optional AI companion and local document exports are integrated. The sample is a generated illustration aligned to synthetic dimensions.

TypeScript, 43 unit tests and native fixtures passed. Separate Chromium runs exercised reports, project changes, keyboard/touch, local PDF import and OCR on a synthetic bill, 15-minute weather and load data, Electrical and Library. Corrected test selectors for the obstacle type and narrow-screen properties sheet, then reran all three affected cases successfully. Reviewed sample PDF text and geometry, Excel and DXF with independent readers. No infrastructure changes outside the HELIOS checkout and its private remote. Next run full production browser suite, verify service worker and CI, review final limitations.

## Static build checkpoint

Commit 8246c2d passed all 14 Playwright cases in production mode, including offline reopening and lazy-loading analysis after switching Chromium offline. In one 1,000-panel UI run the interval from the factory click through the rendered count and simulation checks was 288 ms, maximum sampled frame interval 43.3 ms, browser-reported JavaScript heap 11.3 MiB. This includes test-driver overhead, excludes GPU memory and is not a T450 result. Added read-only verification CI and a manual release definition with both enable and domain checks disabled by default. No deployment requested or run.

## Delivery candidate · 2026-12-21

The previous private branch checkpoint d1e0a1e passed the [GitHub Actions build](https://github.com/ArigatoChan69/helios-solar/actions/runs/50759215156). The delivery tree adds stricter data and reviewer validation, limit-aware electrical enumeration, guardrails for hybrid dispatch and synthetic inputs, localized warnings, calibration metadata, file preflight, a static content security policy and all source notes. Eight synthetic documents under examples/redacted were reviewed for internal pricing and customer identifiers. No customer records are in the repository.

Final local verification on this tree passed 18 Rust regressions, 69 Vitest checks, strict TypeScript, a production build under /helios-solar/ and 18 Chromium tests in 38.9 s. Five pvlib 0.16.2 references regenerated with no differences. npm audit reported zero known production vulnerabilities. Vite reports large lazy library chunks. The first full offline installation caches about 14 MB, including local OCR data. There is no required external API key.

Reviewed the four requested viewport sizes, touch controls and keyboard workflow. Verified 2D drawing and calibration, a 3D shadow view with software WebGL, quantity changes, failed and cancelled searches, locks, simultaneous-tab conflict protection, version recovery, supplier review, energy and storage, bill review and all eight export actions. Mocked external search and map failures. No live provider calls with design data. The final factory run took 282.9 ms through the UI and simulation, with a 51.8 ms longest sampled frame interval and approximately 11.2 MiB browser-reported JS heap. The isolated WASM worker measurement is in docs/GEOMETRY.md. No physical integrated-GPU machine was tested.

Next independent validation is a field study with licensed orthographic plans, checked electrical data, measured weather, interval demand and an applicable tariff. The product intentionally excludes an unlicensed satellite feed, AI image inference, account hosting and automatically approved designs. The search is bounded, shading and electrical behaviour approximate, the demo rate fictional and the generated documents preliminary. See ENGINEERING.md for scope. The gateway tests use stubs. Any real AI request requires a server-side credential, opt-in and a provider account.

To resume after VM shutdown, open /workspace/helios-solar, inspect Git status, run npm run build if sources changed and then npm run preview. See README.md for installation and testing from a fresh checkout. Never run the release workflow under this implementation authorization.

## Public website authorization · 2026-12-21

After the private build the owner expressly requested a public website and a public GitHub repository. Reviewed all five commits and the synthetic exports. A clean archive of f3c51a6 produced the same 38 output files as the VM build. The account has no account-level Pages repository or custom-domain redirect. Only ArigatoChan69/helios-solar was changed to public. Its Pages API returned the exact project URL https://arigatochan69.github.io/helios-solar/ with HTTPS enforced, workflow publishing and no custom domain. Nothing requires a port on the VM or changes to DNS.

Pinned the manual deployment actions, added third-party notices for npm, Rust and OCR assets, linked notices from Projects and remapped build-machine paths in Wasm. Both release inputs stay disabled by default. Only static files are eligible for publication. The public demo is intended for non-confidential design studies. Export a private .helios backup for transfer between devices and origins. Recheck the [manual workflow](https://github.com/ArigatoChan69/helios-solar/actions/workflows/pages.yml) and verify public reachability after a release.

Local release checks passed 18 Rust tests, 69 unit checks and 18 Chromium cases after the final build. The 1,000-panel factory interaction took 308 ms in that run. The new worker caches 38 static assets. The delivery includes no imported customer data or gateway secrets.

## Satellite locator · 2026-12-22

Added a user-supplied public Mapbox token to the site dialog. Satellite tiles are opt-in. Street maps and manual coordinates remain available independently. Tapping the map or dragging the marker selects geographic coordinates without restarting the map. A changed location requires site verification. The existing roof plan remains separate from the locator.

The browser regression intercepts tile requests with a synthetic image, rejects a secret-style token, checks the XYZ request host, compares an off-centre point against an independent inverse Mercator calculation to six decimal places and verifies project and dialog token isolation. No real Mapbox account or billable token was used. Live imagery availability and real-world alignment need separate verification with the viewer's own account and landmarks.

Production verification passed 69 unit tests and 19 Chromium tests in the release build. The browser suite took 38.2 s. The 1,000-panel factory took 291 ms in the full UI on this VM.
