import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("simulation ledger, imported quarter-hour weather, load and local persistence", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("nav").getByRole("button", { name: "Simulation" }).click();
  await expect(page.getByText("Annual output")).toContainText("kWh");
  await page.getByRole("button", { name: /Beam shade/ }).click();
  await expect(page.getByText(/Unshaded fraction/)).toBeVisible();
  await page.getByLabel("Simulation mode").selectOption("quick");
  await expect(page.getByText(/one representative day/)).toBeVisible();
  await page.getByLabel("Simulation mode").selectOption("hourly");
  await expect(
    page.getByText(/Synthetic weather for design studies/),
  ).toBeVisible();
  await page.getByText("Import weather CSV").click();
  const supply = page.getByLabel("Source and revision");
  const file = page.getByLabel("Import local CSV");
  await supply.fill("Generated 2025 fixture");
  await file.setInputFiles({
    name: "gap.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "local_time,ghi_Wm2,dni_Wm2,dhi_Wm2,temp_C,estimated\n2025-01-01T00:00,0,0,0,25,0",
    ),
  });
  await expect(page.getByText(/Invalid file/)).toBeVisible();
  await page.getByLabel("Template interval").selectOption("0.25");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Synthetic CSV template/ }).click(),
  ]);
  await file.setInputFiles({
    name: "weather.csv",
    mimeType: "text/csv",
    buffer: await readFile(await download.path()),
  });
  await expect(page.getByText(/35040 estimated intervals/)).toBeVisible();
  await page.getByText("Local time and AC power").click();
  await expect(page.getByText("00:15", { exact: true })).toBeVisible();
  await page.locator("nav").getByRole("button", { name: "Finance" }).click();
  await page.getByText("Interval load CSV").click();
  await supply.fill("Generated quarter hourly load");
  const [load] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Synthetic CSV template/ }).click(),
  ]);
  await file.setInputFiles({
    name: "load.csv",
    mimeType: "text/csv",
    buffer: await readFile(await load.path()),
  });
  await expect(
    page.getByText(/Generated quarter hourly load/).first(),
  ).toBeVisible();
  await expect(page.getByLabel("Jan kWh")).toHaveCount(0);
  await expect(page.locator("header .saved")).toContainText("Saved locally");
  await page.reload();
  await page.locator("nav").getByRole("button", { name: "Simulation" }).click();
  await expect(page.getByText(/35040 estimated intervals/)).toBeVisible();
});

test("mobile OCR asks for review, applies kWh locally, undo and hybrid remain usable", async ({
  page,
  baseURL,
}) => {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin) {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("./");
  await page.locator("nav").getByRole("button", { name: "Finance" }).click();
  await page.getByText(/Scan a bill locally/).click();
  const img = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 900, 240);
    ctx.fillStyle = "black";
    ctx.font = "60px sans-serif";
    ctx.fillText("Usage 743 kWh", 100, 150);
    return canvas.toDataURL().split(",")[1];
  });
  await page
    .locator('input[accept="image/png,image/jpeg"]')
    .setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(img, "base64"),
    });
  const review = page.getByLabel("Reviewed usage (kWh)");
  await expect(review).toHaveValue("743", { timeout: 30000 });
  await expect(page.getByLabel("Jan kWh")).toHaveValue("650");
  await review.fill("741");
  await page.getByRole("button", { name: /Apply to Jan/ }).click();
  await expect(page.getByLabel("Jan kWh")).toHaveValue("741");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Jan kWh")).toHaveValue("650");
  await page.getByLabel("Hybrid").check();
  await expect(page.getByLabel("Battery cost RM")).toBeVisible();
  await expect(
    page.locator("tr").filter({ hasText: "Battery losses" }).locator("td"),
  ).not.toHaveText("0");
  await page.getByRole("button", { name: "English / Bahasa Melayu" }).click();
  await expect(page.getByText("Ekonomi projek")).toBeVisible();
  expect(
    await page
      .locator(".workspace")
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  ).toBeTruthy();
  expect(external).toEqual([]);
});
