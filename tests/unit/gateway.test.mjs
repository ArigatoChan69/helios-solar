import { expect, test, vi } from "vitest";
import { gateway, studio } from "../../gateway/server.mjs";
import { once } from "node:events";

const options = {
  HELIOS_PROVIDER: "deepseek",
  HELIOS_MODEL: "test-model",
  HELIOS_API_KEY: "fixture-only",
};
const q = {
  op: "explain",
  topic: "roi",
  language: "ms",
  provider: "deepseek",
  consent: true,
};

test("disabled and mismatched providers do not call a remote API", async () => {
  const send = vi.fn();
  const off = gateway({}, send);
  expect(await off({ op: "status" })).toEqual([200, { provider: null }]);
  expect((await off(q))[0]).toBe(503);
  const on = gateway(options, send);
  expect((await on({ ...q, provider: "openrouter" }))[0]).toBe(503);
  expect((await on({ ...q, evil: true }))[0]).toBe(400);
  expect(send).not.toHaveBeenCalled();
});
test("stub provider receives fixed prompt once and yields inert text", async () => {
  const send = vi.fn(async () =>
    Response.json({ choices: [{ message: { content: "Ujian." } }] }),
  );
  const on = gateway(options, send);
  expect(await on(q)).toEqual([200, { text: "Ujian." }]);
  expect((await on(q))[0]).toBe(429);
  expect(send).toHaveBeenCalledOnce();
  const [url, config] = send.mock.calls[0];
  expect(url).toEqual("https://api.deepseek.com/chat/completions");
  expect(config.body).toContain("Bahasa Melayu");
  expect(config.body).not.toContain(options.HELIOS_API_KEY);
});
test("invalid, oversized and secret-containing responses return generic errors", async () => {
  for (const content of [
    "<script>",
    options.HELIOS_API_KEY,
    "x".repeat(40000),
    "https://example.invalid",
  ]) {
    const on = gateway(options, async () =>
      Response.json({ choices: [{ message: { content } }] }),
    );
    expect(await on(q)).toEqual([502, {}]);
  }
});
test("loopback accepts only same-origin JSON and exact routes", async () => {
  const send = vi.fn();
  const server = studio({}, send).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const url = origin + "/helios-solar/api/assistant";
    const payload = {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ op: "status" }),
    };
    expect(await (await fetch(url, payload)).json()).toEqual({
      provider: null,
    });
    expect(
      (
        await fetch(url, {
          ...payload,
          headers: { ...payload.headers, origin: "null" },
        })
      ).status,
    ).toBe(403);
    expect((await fetch(url + "?query", payload)).status).toBe(404);
    expect(
      (await fetch(url, { ...payload, body: "x".repeat(500) })).status,
    ).toBe(400);
    expect(
      (await fetch(origin + "/helios-solar/%2F.github/secret")).status,
    ).toBe(404);
    expect(send).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
