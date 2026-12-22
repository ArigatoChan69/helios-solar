# HELIOS by Marzuki

**[Open HELIOS in your browser](https://arigatochan69.github.io/helios-solar/)** · [Build checks](https://github.com/ArigatoChan69/helios-solar/actions/workflows/ci.yml) · [Third-party notices](https://arigatochan69.github.io/helios-solar/THIRD-PARTY.txt)

An offline-capable rooftop PV design studio for Malaysian studies. The first project is a fictional Kota Bharu house. It has a scaled 10 × 7 m horizontal trace, a 15° roof, a water tank, eight 620 Wp modules and an illustrative 5 kW inverter. No account or API key is needed for the core workflow. All results are preliminary.

Start with the sample in **Site Designer**. Change the module count or drag the water tank. Use **Electrical** to inspect limits, then **Simulation** and **Finance** to compare scenarios. The sample equipment, weather and tariff are fictional.

**Your projects stay in this browser.** Save a private .helios export to move a design between the VM, the public site and another device. Open **Projects → Import .helios** in the destination browser. The public demo shares a web origin with other project sites under the same GitHub account. Keep confidential customer files in a dedicated local installation. Never post a project backup, address, bill or private plan in a public issue.

## Locate a site with satellite imagery

1. Select **Map & satellite** in the left panel, or **Site** on mobile. Open **Locate on map · Mapbox Satellite**.
2. Enter coordinates or start from the displayed location. Paste your own [public Mapbox token](https://console.mapbox.com/account/access-tokens/) beginning with `pk.` and choose **Load satellite**. Restrict the token to the site origin `https://arigatochan69.github.io` where possible. Never use a secret token. Mapbox may charge for requests.
3. Search for a public place, pan and zoom, then tap a point or drag the orange pin. Check the WGS84 latitude and longitude and select **Apply site settings**. The coordinates feed the solar model. Images can be offset. Check the point against a known reference.
4. For roof dimensions import your own licensed plan and calibrate it. Selecting a location leaves existing drawings unchanged.

The token is held only while the dialog is open. Browser network tools can see public tile URLs. The app excludes tokens and satellite tiles from project backups, offline manifests and reports.

## Run the studio

The VM checkout is `/workspace/helios-solar`. Start in the repository root. The tested toolchain is Node 22.23.3, npm 10.9, Rust 1.99.0 and wasm-bindgen-cli 0.2.130. The CLI must match engine/Cargo.lock. If the target or CLI is missing, install the wasm32-unknown-unknown target for your Rust toolchain and the pinned CLI. For a project-local CLI installation use the ignored .local directory.

```sh
rustup target add wasm32-unknown-unknown
cargo install --root "$PWD/.local" wasm-bindgen-cli --version 0.2.130 --locked
export PATH="$PWD/.local/bin:$PATH"
```

On the prepared VM both are already available. For a new checkout run

```sh
npm ci --ignore-scripts
npm run build
npm run preview
```

Open [HELIOS](http://127.0.0.1:5186/helios-solar/) inside the VM. The server listens on loopback only. The production service worker stores the application after the first successful online load. Allow that initial installation to finish before disconnecting. The same browser profile and origin are needed for local data. The static app also works with the computer disconnected while the local server is running. `npm run dev` runs Vite on the same port for editing. Stop preview first and use a fresh browser profile or remove the HELIOS service worker for development.

## First design

1. Open **Site designer**. The roof boundary, edge setback, water tank clearance and actual placed panels are separate. Drag the tank onto the grid. The displayed count and DC capacity follow the feasible result. Undo restores the previous geometry.
2. Select a roof to edit slope, compass azimuth, setbacks and projection. Click a panel to lock it, or drag it to request a new locked position. The optimizer checks clearances again. Review conflicts and clear obsolete locks in the inspector.
3. For another roof, use **Projects → New project**. Click the site location in the layer tree. Set coordinates or opt into public place lookup. Import an orthographic image you have rights to use, mark a reference length, enter metres, check a second distance and enter the clockwise bearing of north from the top of the original image. Applying a new plan clears the active drawing with undo available. Trace the roof, then draw exclusions. Change the type to a tank, opening, tree, building or parapet. Include height and clearance.
4. In **Library**, enter or review equipment before selecting it. Open **Electrical** to inspect strings, limits, alternatives and cable estimates. Check design temperatures and all missing inputs. The example models are fictional.
5. In **Simulation**, use synthetic weather or a complete hourly or quarter-hour CSV. Review staged losses and the annual heatmap. In **Finance**, enter metered demand or monthly usage, select a compatible battery and review a dated tariff. **Projects** can copy a scenario and compare recent variants.
6. **Reports** generates customer PDFs, a calculation report, DXF, preliminary single-line SVG, CSV and Excel. **Export → Download project** creates a private editable backup. It can contain the site image, usage history, equipment prices and internal costing. Never use that file as a customer proposal.

| Action | Control |
|---|---|
| Select or cancel | V or Escape |
| Trace a polygon | D, click vertices, then Enter, Finish or the first point |
| Rectangle | R, then two opposite corners |
| Remove last sketch point | Backspace |
| Delete a selected shape | Delete, then confirm |
| Fit, pan, zoom | F, drag empty space or use the hand tool, wheel or pinch |
| Undo, redo, save | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y, Ctrl/Cmd+S |

On narrow displays use **Layers**, **Site** and **Properties** below the drawing. Scroll the workspace tabs horizontally. The language switch changes the interface between English and Bahasa Melayu. Custom names remain as entered.

## Verification

```sh
cargo test --manifest-path engine/Cargo.toml --locked
npm run build
npm test
node engine/benchmark.mjs
INSTABOX_HEADLESS=1 STATIC=1 npm run e2e
```

Playwright uses installed Chromium on this VM, or its managed Chromium on CI. On a fresh machine with no Chromium run `npx playwright install chromium` first. The suite starts preview if port 5186 is free. Avoid running against Vite development mode with STATIC enabled. The optional [pvlib environment](docs/SIMULATION.md#reproducible-checks) is separate from the site. No customer data is used in tests.

## Documentation

- [Progress, QA results and continuation](PROGRESS.md)
- [Architecture, local persistence and trust boundaries](ARCHITECTURE.md)
- [Engineering assumptions and limitations](ENGINEERING.md)
- [Sources, permissions and attribution](DATA-SOURCES.md)
- [Build, preview and release controls](DEPLOYMENT.md)
- [Optional private assistant](docs/ASSISTANT.md)

Validate every real site with competent professionals before any electrical, structural, fire, protection or interconnection decision.

[Browse the eight synthetic sample exports](examples/redacted). These files contain the fictional example only. The [proposal](examples/redacted/HELIOS-r1-proposal.pdf) shows estimated totals. The [technical report](examples/redacted/HELIOS-r1-calculations.pdf) records the supporting checks.
