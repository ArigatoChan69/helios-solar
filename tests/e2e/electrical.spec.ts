import { test, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

test("Electrical checks follow temperature, limits and selected revision", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("nav").getByRole("button", { name: "Electrical" }).click();
  const workspace = page.locator(".el");
  await expect(workspace.getByText("0.992")).toBeVisible();
  const voc = workspace
    .locator("summary")
    .filter({ hasText: "Inverter · maximum Voc" });
  await expect(voc).toContainText("420 V");
  await workspace.getByRole("button", { name: "Conditions" }).click();
  const field = workspace.getByLabel("Cold °C");
  await field.fill("0");
  await field.press("Enter");
  await workspace.getByRole("button", { name: "Checks" }).click();
  await expect(voc).toContainText("425 V");
  await workspace.getByRole("button", { name: "Compare inverters" }).click();
  const candidate = workspace
    .getByRole("row")
    .filter({ hasText: "1 × Arc G3" });
  await expect(candidate).toContainText("FAIL");
  await candidate.getByRole("button", { name: "Select" }).click();
  await expect(workspace.locator(".el-title")).toContainText("FAIL");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(workspace.getByText("0.992")).toBeVisible();
  await page.getByRole("button", { name: "English / Bahasa Melayu" }).click();
  await expect(workspace.getByText("Peta rentetan")).toBeVisible();
});

test("CSV revisions require acceptance and explicit selection. Supplier lock filters results", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("nav").getByRole("button", { name: "Library" }).click();
  const ui = page.locator(".el");
  const file = ui.locator("input[type=file]");
  const csv =
    "name,supplier,region,revision,source,width,length,wp,betaVoc\nSample-500,Example,MY,R1,Test,1.134,2.382,500,-0.25%";
  await file.setInputFiles({
    name: "example.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(ui.getByRole("spinbutton", { name: "β Voc 1/°C" })).toHaveValue(
    "-0.0025",
  );
  const save = ui.getByRole("button", { name: /Add to catalogue/ });
  await expect(save).toBeDisabled();
  await ui.getByLabel("I reviewed the records").check();
  await save.click();
  const row = ui.getByRole("row").filter({ hasText: "Sample-500" });
  await expect(row).toBeVisible();
  await expect(page.getByTestId("kwp")).toContainText("4.96");
  await ui.getByLabel("Supplier only").check();
  await expect(row).toHaveCount(0);
  await ui.getByLabel("Supplier only").uncheck();
  await row.getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("kwp")).toContainText("4.00");
  await file.setInputFiles({
    name: "untrusted.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv.replace("Sample-500", "=CMD")),
  });
  await expect(ui.getByRole("status")).toContainText("Import rejected");
});

test("PDF extraction stays local and a different numeric column is reviewed independently", async ({
  page,
}) => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const sheet = doc.addPage();
  [
    "PV example A B",
    "Pmax (W) 500 620",
    "Voc (V) 48 50",
    "Vmp (V) 39 41",
  ].forEach((line, k) =>
    sheet.drawText(line, { x: 20, y: 760 - k * 30, font, size: 12 }),
  );
  await page.goto("./");
  await page.locator("nav").getByRole("button", { name: "Library" }).click();
  const ui = page.locator(".el");
  const external: string[] = [];
  const base = new URL(page.url()).origin;
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== base)
      external.push(r.url());
  });
  await ui
    .locator("input[type=file]")
    .setInputFiles({
      name: "fixture.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
  await expect(ui.getByLabel("Pmax Wp")).toHaveValue("500", { timeout: 18000 });
  await ui.getByLabel("Numeric column").selectOption("2");
  await expect(ui.getByLabel("Pmax Wp")).toHaveValue("620");
  await expect(
    ui.getByRole("spinbutton", { name: "Voc V", exact: true }),
  ).toHaveValue("50");
  await expect(
    ui.getByRole("button", { name: /Add to catalogue/ }),
  ).toBeDisabled();
  await ui.getByRole("button", { name: "Cancel" }).click();
  expect(external).toEqual([]);
});
