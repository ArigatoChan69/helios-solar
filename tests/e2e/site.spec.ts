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
  await page.locator("input[type=file]").setInputFiles({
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

test("Mapbox opt-in, Mercator point accuracy and token isolation", async ({
  page,
}) => {
  const key = "pk.synthetic.fixture";
  const tiles: string[] = [];
  await page.route("https://api.mapbox.com/**", async (route) => {
    tiles.push(route.request().url());
    await route.fulfill({
      path: "public/sample.webp",
      contentType: "image/webp",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await page.goto("./");
  await ready(page);
  await page.locator(".siteButton").click();
  await page.getByText("Locate on map").click();
  await page.getByLabel("Latitude").fill("6");
  await page.getByLabel("Longitude").fill("102");
  const input = page.getByPlaceholder("pk.…");
  await input.fill("sk.not.allowed");
  await page.getByText("Load satellite").click();
  await expect(page.getByText(/Use a public Mapbox/)).toBeVisible();
  expect(tiles.length).toBe(0);
  await input.fill(key);
  await page.getByText("Load satellite").click();
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  expect(
    tiles.every(
      (url) =>
        url.startsWith("https://api.mapbox.com/v4/mapbox.satellite/") &&
        new URL(url).searchParams.get("access_token") === key,
    ),
  ).toBe(true);
  const map = page.locator(".maplibregl-canvas");
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  const x = Math.round(box.x + box.width / 2 + 73),
    y = Math.round(box.y + box.height / 2 + 45);
  await page.mouse.click(x, y);
  const scale = 512 * 2 ** 18;
  const lon = 102 + ((x - box.x - box.width / 2) * 360) / scale;
  const lat =
    (Math.atan(
      Math.sinh(
        Math.asinh(Math.tan((6 * Math.PI) / 180)) -
          ((y - box.y - box.height / 2) * 2 * Math.PI) / scale,
      ),
    ) *
      180) /
    Math.PI;
  await expect
    .poll(async () => Number(await page.getByLabel("Longitude").inputValue()))
    .toBeCloseTo(lon, 6);
  await expect
    .poll(async () => Number(await page.getByLabel("Latitude").inputValue()))
    .toBeCloseTo(lat, 6);
  await page.getByText("Apply site settings").click();
  await ready(page);
  const data = (await backup(page)).toString();
  expect(data).not.toContain(key);
  expect(JSON.parse(data).site.lon).toBeCloseTo(lon, 6);
  await page.locator(".siteButton").click();
  await page.getByText("Locate on map").click();
  await expect(input).toHaveValue("");
});
