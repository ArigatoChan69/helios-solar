# Design assistant

The default assistant uses deterministic local rules. Open **Design assistant** from the layer tree. Choose a review topic. English and Bahasa Melayu are supported. Local operation requires neither an account nor an API key.

| Topic | Local evidence and actions |
|---|---|
| Roof geometry | Horizontal, inclined and usable areas, lost area and source uncertainty |
| Panel layout | Placed quantity, DC nameplate, proposals to try automatic orientation or revise a missed fixed target |
| Catalogue search | Local model, supplier, revision and region matching with the current supplier lock |
| Inverter matching | Checks for the exact selected variant, including alternative counts and DC/AC ratio |
| Electrical checks | Unresolved checks and corrective actions |
| Energy yield | Current AC energy, clipping and weather source, option to change quick estimates to hourly calculation |
| Return on investment | Indicative payback, cost completeness and load data assumptions |
| Report readiness | Unresolved layout and electrical concerns, entry to the report workspace |

The query, project, numerical inputs used, output and proposed actions are schema checked. The tool reads the studio's current calculation. Changes are shown before application. **Apply change** recomputes and checks the current proposal, project ID and revision before applying a limited patch through normal history. Undo restores the prior design. A suggestion is provisional and requires human review. When a recommendation changes placement, inspect the recomputed electrical results.

## Optional explanation gateway

The gateway only requests a general explanation of a fixed topic. The request cannot contain a prompt, an address, coordinates, bills, a project, a document, an image, model names or prices from the design. There is no AI roof tracing. The studio never gives a provider permission to select or execute tools. AI text is untrusted, rendered as text and excluded from project history and reports.

1. Use Node 22.23 or a compatible release that supports direct type stripping. Run `npm run build` at the repository root.
2. The optional server reads three server-only environment variables. Supply them through a trusted local secret mechanism before launching. Never place secrets in a client setting, a Vite-prefixed variable, a project file, a command-line argument or version control.
   - `HELIOS_PROVIDER` accepts `deepseek` or `openrouter`.
   - `HELIOS_MODEL` must be a valid chat model identifier for that provider.
   - `HELIOS_API_KEY` must be a valid provider credential. Check provider pricing and usage limits first.
3. Run `node gateway/server.mjs` and open `http://127.0.0.1:5187/helios-solar/` inside the VM. This serves the compiled studio and optional API on one loopback origin. A different port has a different IndexedDB store. Export and import a private project if needed. The ordinary static studio works without the gateway.
4. Under **Optional AI explanation**, choose **Check local gateway**. This sends a local status query. If configured, read the provider, fixed topic and language, then opt in and request one explanation. The gateway turns the topic into a fixed prompt. The provider also receives normal service metadata such as model ID and the gateway's source IP. Consent resets after each request.

The loopback gateway is for one trusted local user. Other processes on the same VM could reach it. It does not implement multi-user authentication and must not be exposed or forwarded as a public service. Requests require an exact host, origin, path, JSON content type and schema. Input is capped at 256 bytes. The provider endpoints are fixed, with no redirects, a single request in flight, a ten-second minimum interval between starts, an 18-second timeout and bounded output. API replies use no-store. The server does not log request bodies, secrets or provider errors.

The tests in tests/unit/advice.test.ts and tests/unit/gateway.test.mjs exercise both languages, the proposal boundary, stale results, supplier filters, provider allowlisting, consent, response validation and loopback request checks. Provider responses are stubbed. No live paid service was tested.
