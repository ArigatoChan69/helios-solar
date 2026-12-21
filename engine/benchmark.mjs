/** Isolated Wasm worker benchmark with JSON marshalling. No network or browser. */
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";
import init, { solve } from "../src/wasm/helios.js";

if (isMainThread) {
  const delays = monitorEventLoopDelay({ resolution: 1 });
  delays.enable();
  const worker = new Worker(new URL(import.meta.url));
  worker.once("message", (metrics) => {
    delays.disable();
    console.table({
      ...metrics,
      mainP95TickMs: delays.percentile(95) / 1e6,
      mainMaxTickMs: delays.max / 1e6,
    });
  });
} else {
  const { memory } = await init({
    module_or_path: readFileSync(
      new URL("../src/wasm/helios_bg.wasm", import.meta.url),
    ),
  });
  const input = JSON.parse(
    readFileSync(new URL("./fixtures/factory.json", import.meta.url), "utf8"),
  );
  const timings = [];
  for (let i = 0; i < 101; i++) {
    const start = performance.now();
    const layout = JSON.parse(solve(JSON.stringify(input)));
    timings.push(performance.now() - start);
    if (layout.panels.length !== 1000 || layout.issues.length)
      throw new Error("Unexpected factory result");
  }
  const firstMs = timings.shift();
  timings.sort((a, b) => a - b);
  parentPort.postMessage({
    firstMs,
    medianMs: (timings[49] + timings[50]) / 2,
    p95Ms: timings[94],
    wasmMiB: memory.buffer.byteLength / (1024 * 1024),
  });
}
