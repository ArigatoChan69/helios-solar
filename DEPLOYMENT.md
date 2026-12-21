# Build and release controls

[HELIOS on GitHub Pages](https://arigatochan69.github.io/helios-solar/) is the public static project site for [ArigatoChan69/helios-solar](https://github.com/ArigatoChan69/helios-solar). The owner explicitly authorized both public source and website access after the initial private build. The repository uses the workflow source, enforced HTTPS and no custom domain. This does not expose an InstaBox port, any local projects or the optional gateway.

The public example is for study. GitHub delivers the static files. A first visit needs internet access and about 14 MB of cache. The site works offline after the service worker finishes installing. Keep a private project backup. Browser clearing, incognito sessions or storage eviction can remove designs. Other project sites at the same scheme, host and port share an origin and may have access to browser data. Use a dedicated local origin and browser profile for confidential work. See [GitHub Pages data collection](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection).

## Local preview

Use the commands in [README](README.md). Vite uses the exact base /helios-solar/ for static resources, worker entry points and Wasm. Open http://127.0.0.1:5186/helios-solar/ from a browser inside the running InstaBox VM or use the thread's secure environment-port preview. The VM Computer tab is a viewer for the VM browser. A loopback address entered on a separate computer refers to that computer. Never create a tunnel for this project.

The development and built servers share port 5186 and cannot run together. A stopped VM retains files, and the loopback process must be started again. After a build update, close earlier studio tabs so the browser can activate the new service worker. Projects live in IndexedDB for that browser origin. A different host or port uses a separate store.

## Verification

The CI workflow runs native tests, a locked Rust/wasm-bindgen build, TypeScript checks, the Vite static build, unit tests, the isolated engine benchmark and Playwright Chromium tests. It needs read access to repository contents. It has no deployment step. The static output is generated under dist and is ignored by Git. Local fixtures and logs are in ignored .local directories. The separate [private gateway](docs/ASSISTANT.md) is entirely optional and is never deployed with the static build.

## Manual publication

The separate Pages definition has only a manual workflow_dispatch trigger. Enable and domain confirmation are both false by default. It is restricted to main in the authorized repository. The release job grants only Pages write and an identity token. See [GitHub's custom workflow guidance](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

Publication requires explicit authorization. Changing repository visibility or pushing to main does not trigger this workflow. First confirm the hosting plan supports the desired visibility and access, evaluate inherited account-level custom domains, and demonstrate that the resulting URL will not be under the portfolio domain. If inheritance would occur or is unclear, leave the workflow disabled. No other repository or DNS setting should be adjusted to work around it.

Before an authorized release, repeat the tests against the built subpath, check redistribution licenses and provider terms, review offline cache behavior, confirm the contents of dist, and exclude all private information. Hosted static pages do not provide account isolation or an authenticated customer database.


For each release check the Pages API for this repository. Require the exact HTTPS project URL, a null custom domain, HTTPS enforcement and workflow publishing. Check the user site for inherited redirects. In the manual release workflow select main, then confirm both inputs only after these checks. Inspect the deployment result and verify the URL anonymously. Check the worker, Wasm, offline refresh and the eight-panel sample. A source push alone leaves the current site unchanged.

For rollback, revert the faulty change in the HELIOS repository, verify the corrected tree and repeat the manual workflow. Close previous tabs before confirming a changed offline cache. Do not change account-level settings, domains or other projects.
