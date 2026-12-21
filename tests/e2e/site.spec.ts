import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const ready = async (page: Page) => {
  await expect(page.locator("footer .fresh")).toContainText(
    "Simulation current",
  );
  await expect(page.locator("header .saved")).toContainText("Saved locally");
};
async function backup(page: Page) {
  await page.getByRole("button", { name: "Export" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByText("Download project", { exact: false }).click(),
  ]);
  return readFile(await file.path());
}
test("offline calibration, measurement residual and north survive edits and backup", async ({
  page,
}) => {
  await page.goto("./");
  await ready(page);
  await page.locator(".siteButton").click();
  await page.getByLabel("Latitude").fill("6° 7′ 31.44″ N");
  await page.getByLabel("Longitude").fill("102° 14′ 17.16″ E");
  await page.getByText("Import aerial image or plan").click();
  await page
    .locator("dialog input[type=file]")
    .setInputFiles("public/sample.webp");
  const drawing = page.locator("dialog svg[viewBox]:has(image)");
  await expect(drawing).toBeVisible();
  for (const [x, y] of [
    [30, 80],
    [230, 80],
    [80, 120],
    [80, 220],
  ])
    await drawing.click({ position: { x, y } });
  await expect(page.locator("dialog")).toContainText(/Δ -?0.000 m/);
  await page.getByLabel("North clockwise from top").fill("15");
  await page.keyboard.press("Enter");
  await page.getByLabel(/I confirm rights/).check();
  await page.getByText("Apply site settings").click();
  await ready(page);
  await expect(page.locator(".drawing image")).toHaveAttribute(
    "transform",
    /rotate\(-15 /,
  );
  await page.keyboard.press("r");
  const svg = page.locator(".drawing");
  await svg.click({ position: { x: 330, y: 220 } });
  await svg.click({ position: { x: 520, y: 410 } });
  await ready(page);
  await page.getByRole("button", { name: "+", exact: true }).click();
  const before = await page.locator(".drawing image").getAttribute("width");
  await page.getByLabel("Tilt", { exact: true }).fill("20");
  await page.keyboard.press("Enter");
  await ready(page);
  expect(await page.locator(".drawing image").getAttribute("width")).toBe(
    before,
  );
  const file = await backup(page);
  const model = JSON.parse(file.toString());
  expect(model.site.plan.calibration.measured).toBe(10);
  expect(model.design.faces[0].tilt).toBe(20);
  expect(model.site.lat).toBeCloseTo(6.1254);
  await page.locator("nav").getByText("Projects").click();
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "plan.helios",
      mimeType: "application/json",
      buffer: file,
    });
  await expect(page.locator(".drawing")).toBeVisible();
  await ready(page);
  await expect(page.getByLabel("Tilt", { exact: true })).toHaveValue("20");
});
test("user-initiated public address search, local DMS fallback and map errors", async ({
  page,
}) => {
  let count = 0;
  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.abort(),
  );
  await page.route("https://photon.komoot.io/**", (route) => {
    count++;
    return route.fulfill({
      json: {
        features: [
          {
            properties: { name: "Example public landmark" },
            geometry: { coordinates: [101.1234, 3.1234] },
          },
        ],
      },
    });
  });
  await page.goto("./");
  await ready(page);
  await page.locator(".siteButton").click();
  await page.getByText("Locate on map").click();
  await page.getByText("Allow map & search").click();
  await page.getByPlaceholder("Public address or place").fill("Landmark");
  expect(count).toBe(0);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByText("Example public landmark").click();
  expect(count).toBe(1);
  await expect(page.getByLabel("Latitude")).toHaveValue("3.1234");
  await expect(
    page.getByText("Map unavailable. Use coordinates."),
  ).toBeVisible();
  await page.getByText("Apply site settings").click();
  await ready(page);
  await expect(page.locator(".siteButton")).toContainText("101.1234");
});
test("worker cancels superseded searches and locks stay pinned", async ({
  page,
}) => {
  await page.goto("./");
  await ready(page);
  const first = page.locator('.drawing g[data-id="#0"]');
  const before = await first.getAttribute("transform");
  await first.click();
  await page.getByText("Lock panel", { exact: true }).click();
  await ready(page);
  const objective = page.getByRole("combobox", { name: "Objective" });
  await objective.selectOption("payback");
  await objective.selectOption("energy");
  await objective.selectOption("capacity");
  await ready(page);
  expect(await first.getAttribute("transform")).toEqual(before);
  await objective.selectOption("budget");
  await page.getByLabel("Budget", { exact: true }).fill("100");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("kwp")).toHaveText("0.00 kWp");
  await expect(page.getByText(/No in-budget/)).toBeVisible();
  await objective.selectOption("fixed");
  await ready(page);
  await expect(page.getByTestId("kwp")).toHaveText("4.96 kWp");
});
test("conflicting browser tabs cannot silently replace a saved revision", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await ready(page);
  const tab = await context.newPage();
  await tab.goto("./");
  await ready(tab);
  await page.getByLabel("Panel quantity").fill("7");
  await page.keyboard.press("Control+s");
  await ready(page);
  await tab.getByLabel("Panel quantity").fill("9");
  await tab.keyboard.press("Enter");
  await expect(tab.locator("header .saved")).toContainText("Save failed");
  await tab.close();
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("kwp")).toHaveText("4.34 kWp");
});
