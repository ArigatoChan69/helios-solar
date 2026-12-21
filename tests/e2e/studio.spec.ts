import { test, expect, type Page } from "@playwright/test";
import { readFile, stat } from "node:fs/promises";
const wait = async (page: Page) => {
  await expect(page.locator("footer .fresh")).toHaveText("Simulation current");
  await expect(page.locator("header .saved")).toHaveText("Saved locally");
};
const start = async (page: Page) => {
  await page.goto("./");
  await wait(page);
  await expect(page.getByTestId("kwp")).toHaveText("4.96 kWp");
};
test("move obstruction, resize, undo, restore, export and re-import", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await start(page);
  const tank = page.locator('g[data-id="tank"]');
  const before = await tank.boundingBox();
  const x = before!.x + before!.width / 2,
    y = before!.y + before!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 160, y + 100, { steps: 10 });
  await page.mouse.up();
  await wait(page);
  expect((await tank.boundingBox())!.x).toBeLessThan(before!.x - 90);
  await page.keyboard.press("Control+z");
  await wait(page);
  expect((await tank.boundingBox())!.x).toBeCloseTo(before!.x, 0);
  await page.keyboard.press("Control+Shift+z");
  await wait(page);
  expect((await tank.boundingBox())!.x).toBeLessThan(before!.x - 90);
  await page.getByLabel("Panel quantity").fill("6");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("kwp")).toHaveText("3.72 kWp");
  await wait(page);
  await page.reload();
  await wait(page);
  await expect(page.getByTestId("kwp")).toHaveText("3.72 kWp");
  await page.getByRole("button", { name: "Export" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Download project", { exact: false }).click(),
  ]);
  const buffer = await readFile(await file.path());
  const data = JSON.parse(buffer.toString());
  expect(data.design.target).toBe(6);
  await page.getByRole("navigation").getByText("Projects").click();
  await page.getByText("Version history").click();
  await page.getByText("Restore r1", { exact: true }).click();
  await expect(page.getByTestId("kwp")).toHaveText("4.96 kWp");
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "restore.helios",
      mimeType: "application/json",
      buffer,
    });
  await expect(page.getByTestId("kwp")).toHaveText("3.72 kWp");
  await page.getByRole("navigation").getByText("Projects").click();
  await page.getByText("Hybrid", { exact: true }).click();
  await page.locator(".scenario select").selectOption({ label: "Base design" });
  await wait(page);
  expect(errors).toEqual([]);
});
test("trace a roof, draw a tank, reject a crossing and inspect 3D", async ({
  page,
}) => {
  await start(page);
  await page.getByRole("navigation").getByText("Projects").click();
  await page.getByText("New project").click();
  const canvas = page.locator("svg.drawing");
  await expect(canvas).toBeVisible();
  const draw = async (path: number[][]) => {
    for (const [x, y] of path) await canvas.click({ position: { x, y } });
    await page.keyboard.press("Enter");
  };
  await page.keyboard.press("d");
  await draw([
    [140, 110],
    [700, 500],
    [700, 110],
    [140, 500],
  ]);
  await expect(page.getByRole("alert")).toContainText("Invalid outline");
  await page.keyboard.press("Escape");
  await page.keyboard.press("d");
  await draw([
    [125, 105],
    [680, 105],
    [680, 520],
    [125, 520],
  ]);
  await expect(page.getByTestId("kwp")).toHaveText("4.96 kWp");
  await page.getByLabel("Exclusion", { exact: true }).click();
  await draw([
    [525, 180],
    [600, 180],
    [600, 260],
    [525, 260],
  ]);
  await page
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("tank");
  await wait(page);
  await expect(page.locator('.drawing circle[fill="url(#tank)"]')).toHaveCount(
    1,
  );
  await page.keyboard.press("f");
  await page.getByRole("button", { name: "3D", exact: true }).click();
  await expect(
    page.locator('canvas[aria-label="3D site model"]'),
  ).toBeVisible();
  await page.locator(".sunlight input").last().fill("17");
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".local/model.png" });
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await expect(canvas).toBeVisible();
});
test("report exports use all eight file formats and readable PDFs", async ({
  page,
}) => {
  await start(page);
  await page.getByRole("navigation").getByText("Reports").click();
  await expect(page.locator(".workspace section button")).toHaveCount(8);
  for (const b of await page.locator(".workspace section button").all()) {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      b.click(),
    ]);
    await file.saveAs(".local/" + file.suggestedFilename());
    expect((await stat(await file.path())).size).toBeGreaterThan(180);
  }
});
test("factory interaction and render benchmark", async ({ page }) => {
  await start(page);
  await page.locator("nav").getByText("Projects").click();
  const factory = page.getByRole("button", { name: /Factory/ });
  await expect(factory).toBeVisible();
  await page.evaluate(() => {
    let last = performance.now();
    const s = ((window as any).bench = { start: last, delta: 0, n: 0 });
    function frame() {
      const now = performance.now();
      s.delta = Math.max(s.delta, now - last);
      last = now;
      s.n++;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await factory.click();
  await expect(page.getByTestId("kwp")).toHaveText("620.00 kWp");
  await wait(page);
  await expect(page.locator('g[data-id^="#"]')).toHaveCount(1000);
  console.log(
    "1000 module full UI",
    await page.evaluate(() => {
      const { start, delta, n } = (window as any).bench;
      return {
        ms: performance.now() - start,
        maxFrameMs: delta,
        frames: n,
        heapMiB: (performance as any).memory?.usedJSHeapSize / 1048576,
      };
    }),
  );
  await page.screenshot({ path: ".local/factory.png" });
});
for (const [width, height] of [
  [1366, 768],
  [1920, 1080],
  [390, 844],
  [360, 800],
]) {
  test.describe(width + "px", () => {
    test.use({ viewport: { width, height }, hasTouch: width < 500 });
    test("workspace, keyboard and touch", async ({ page }) => {
      await start(page);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: ".local/desktop-" + width + ".png" });
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      ).toBe(true);
      if (width < 500) {
        await page
          .locator(".mobileBar")
          .getByText("Properties", { exact: true })
          .tap();
        await page.locator(".inspector").getByLabel("Increase").tap();
        await expect(page.getByTestId("kwp")).toHaveText("5.58 kWp");
        await page.screenshot({ path: ".local/sheet-" + width + ".png" });
        await page.locator(".scrim").tap({ position: { x: 30, y: 10 } });
        await page.locator(".mobileBar").getByText("Layers").tap();
        await expect(page.locator(".tree")).toBeVisible();
      } else {
        await page.keyboard.press("d");
        await expect(page.locator(".finish")).toBeVisible();
        await page.keyboard.press("Escape");
        await page.keyboard.press("f");
        await page.getByText("Explain calculation").click();
        await expect(page.getByText("0.9920")).toBeVisible();
      }
    });
  });
}
test("production cache reopens offline and lazy loads workspaces", async ({
  page,
  context,
}) => {
  test.skip(!process.env.STATIC, "Run with STATIC=1 after a production build");
  await start(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((r) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => r(),
          { once: true },
        ),
      );
  });
  await context.setOffline(true);
  await page.reload();
  await wait(page);
  await expect(page.getByTestId("kwp")).toHaveText("4.96 kWp");
  await page.locator("nav").getByText("Simulation").click();
  await expect(page.getByText("Annual output")).toContainText("kWh");
});
