import { expect, test, type Page } from "@playwright/test";
import { horizontalOverflow, shot, signIn } from "../tests/helpers";

// UI QA smoke for the catalog panel (services are created in a modal since the catalog moved to modals). It complements tests/catalog.spec.ts (AC1/AC2/AC6) with AC3, AC4, AC5, the shell
// (sidebar, ContextPanel) and a 360 px pass. It CREATES data in Clínica Sonrisa: services are archived at the end and
// the branch (not deletable) is named e2e-smoke-<ts>.
const COMPANY_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const stamp = Date.now();
const branchName = `e2e-smoke-${stamp}`;
const serviceName = `e2e-smoke-servicio-${stamp}`;
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

/** Records console errors and failed requests for the whole test; asserted at the end. */
function watch(page: Page) {
  const problems: string[] = [];
  // The anonymous session probe before login answers 401 by design (and Chrome logs it as a console error).
  let anonymousProbes = 0;
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/status of 401/.test(message.text()) && anonymousProbes-- > 0) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  // A full navigation (page.goto) aborts the requests still in flight: that is not a failure of the app.
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "";
    if (reason !== "net::ERR_ABORTED")
      problems.push(`requestfailed: ${request.method()} ${request.url()} (${reason})`);
  });
  page.on("response", (response) => {
    if (response.status() === 401 && response.url().endsWith("/api/v1/auth/session")) {
      anonymousProbes += 1;
      return;
    }
    if (response.status() >= 400)
      problems.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

async function createService(page: Page, name: string) {
  await nav(page).getByRole("link", { name: "Servicios" }).click();
  await page.getByRole("button", { name: "Nuevo servicio" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo servicio" });
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("Precio (USD)").fill("99");
  await dialog.getByRole("button", { name: "Crear servicio" }).click();
  await expect(page.getByRole("button", { name: `Ver ${name}` })).toBeVisible();
}

async function noHorizontalOverflow(page: Page) {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
}

/** The blocks of the week, by role: their names are their hours ("9:00 a. m. – 1:00 p. m."), the day buttons have none. */
const scheduleBlocks = (page: Page) =>
  page.locator('[data-slot="schedule-timeline"]').getByRole("button", { name: /–/ });
// The block starts with the resizer of its start edge, whose markup carries a blank before the text.
const morningBlock = (page: Page) => scheduleBlocks(page).filter({ hasText: /^\s*9:00/ });

test.describe.configure({ mode: "serial" });

let branchScheduleUrl = "";

test("AC5: crear una sucursal aterriza en su horario con el estado vacío de cerrada", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, COMPANY_MANAGER);
  await nav(page).getByRole("link", { name: "Sucursales" }).click();
  await page.getByRole("button", { name: "Nueva sucursal" }).click();
  const panel = page.getByRole("complementary", { name: "Nueva sucursal" });
  await panel.getByLabel("Nombre").fill(branchName);
  await panel.getByRole("button", { name: "Crear sucursal" }).click();

  await expect(page).toHaveURL(/\/branches\/[^/]+\/schedule$/);
  branchScheduleUrl = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta" })).toContainText(branchName);
  await expect(
    page.getByRole("heading", {
      name: "Configure el horario: la sucursal está cerrada hasta entonces",
    }),
  ).toBeVisible();
  await shot(page, testInfo, "20-ac5-sucursal-cerrada-hasta-configurar");
  expect(problems).toEqual([]);
});

test("AC3: franjas que se cruzan se marcan antes de enviar y no se dispara el PUT", async ({
  page,
}, testInfo) => {
  test.skip(!branchScheduleUrl, "requires the branch from AC5");
  const problems = watch(page);
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT") puts.push(request.url());
  });
  await signIn(page, COMPANY_MANAGER);
  await expect(nav(page)).toBeVisible();
  await page.goto(branchScheduleUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta" })).toContainText(branchName);

  await page.getByRole("button", { name: "Editar horario" }).click();
  // Two slots in a row: the second one starts where the first one ends (09:00–13:00 and 13:00–17:00).
  const monday = page.getByRole("group", { name: "Lunes" });
  // The keyboard's way to add a slot: it only shows while focused (the pointer drags one instead).
  await monday.getByRole("button", { name: "Agregar franja" }).press("Enter");
  await monday.getByRole("button", { name: "Agregar franja" }).press("Enter");

  // Stretching the first block over the second one is the overlap: the popover commits it, the save refuses it.
  await morningBlock(page).click();
  const popover = page.getByRole("dialog", { name: "Editar franja" });
  await popover.getByLabel("Hasta").fill("14:00");
  await popover.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("button", { name: "Guardar horario" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Esta franja se cruza con otra del mismo día.",
  );
  // Each block says it is wrong, not only with its color.
  await expect(scheduleBlocks(page).first()).toHaveAttribute("aria-invalid", "true");
  await expect(scheduleBlocks(page).nth(1)).toHaveAttribute("aria-invalid", "true");
  await shot(page, testInfo, "21-ac3-franjas-cruzadas");
  expect(puts, "no PUT while the slots overlap").toEqual([]);

  // Fixing the overlap lets the save through (and leaves the branch with a real schedule).
  await morningBlock(page).click();
  await popover.getByLabel("Hasta").fill("13:00");
  await popover.getByRole("button", { name: "Listo" }).click();
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().includes("schedule"),
  );
  await page.getByRole("button", { name: "Guardar horario" }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText("Horario guardado.")).toBeVisible();
  await expect(scheduleBlocks(page)).toHaveCount(2);
  expect(problems).toEqual([]);
});

test("AC4: un servicio archivado sale de Activos y se restaura desde Archivados", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, COMPANY_MANAGER);
  await createService(page, serviceName);
  try {
    await page.getByRole("button", { name: `Archivar ${serviceName}` }).click();
    await expect(page.getByRole("button", { name: `Ver ${serviceName}` })).toHaveCount(0);

    const filters = page.getByRole("group", { name: "Estado de los servicios" });
    await filters.getByRole("button", { name: "Archivados" }).click();
    await expect(page.getByText(serviceName)).toBeVisible();
    await shot(page, testInfo, "22-ac4-archivados");
    await page.getByRole("button", { name: `Restaurar ${serviceName}` }).click();
    await expect(page.getByText(serviceName)).toHaveCount(0);

    await filters.getByRole("button", { name: "Activos" }).click();
    await expect(page.getByRole("button", { name: `Ver ${serviceName}` })).toBeVisible();
    await shot(page, testInfo, "23-ac4-restaurado-en-activos");
  } finally {
    // Leave it archived (from the Activos list, wherever the flow stopped).
    await page
      .getByRole("group", { name: "Estado de los servicios" })
      .getByRole("button", { name: "Activos" })
      .click();
    const archive = page.getByRole("button", { name: `Archivar ${serviceName}` });
    if (await archive.isVisible().catch(() => false)) await archive.click();
    await expect(page.getByRole("button", { name: `Ver ${serviceName}` })).toHaveCount(0);
  }
  expect(problems).toEqual([]);
});

test("shell: menú lateral contraíble y ContextPanel con aria-expanded/aria-controls", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, COMPANY_MANAGER);
  await nav(page).getByRole("link", { name: "Servicios" }).click();

  const collapse = page.getByRole("button", { name: "Contraer menú" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  const sidebarId = await collapse.getAttribute("aria-controls");
  expect(sidebarId).toBeTruthy();
  await expect(page.locator(`#${sidebarId}`)).toBeVisible();
  await collapse.click();

  const expand = page.getByRole("button", { name: "Expandir menú" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("[data-slot=app-frame]")).toHaveAttribute("data-collapsed", "true");
  // In the rail the links keep their name through aria-label.
  for (const name of ["Servicios", "Profesionales", "Recursos", "Sucursales"]) {
    await expect(nav(page).getByRole("link", { name })).toHaveAttribute("aria-label", name);
  }
  await shot(page, testInfo, "24-shell-menu-contraido");
  await expand.click();
  await expect(page.getByRole("button", { name: "Contraer menú" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  // ContextPanel: a row opens its read-only detail.
  const row = page.getByRole("button", { name: /^Ver / }).first();
  const rowName = ((await row.getAttribute("aria-label")) ?? "").replace(/^Ver /, "");
  await row.click();
  const panel = page.getByRole("complementary", { name: rowName });
  await expect(panel).toBeVisible();
  const close = panel.getByRole("button", { name: "Cerrar el panel" });
  await expect(close).toHaveAttribute("aria-expanded", "true");
  await expect(close).toHaveAttribute("aria-controls", (await panel.getAttribute("id")) ?? "");
  await shot(page, testInfo, "25-shell-context-panel-abierto");
  await close.click();
  await expect(panel).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("360 px: servicios y panel sin desborde horizontal", async ({ page }, testInfo) => {
  test.skip(!branchScheduleUrl, "requires the branch from AC5");
  const problems = watch(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, COMPANY_MANAGER);
  await expect(nav(page)).toBeVisible();

  await nav(page).getByRole("link", { name: "Servicios" }).click();
  await expect(page.getByRole("heading", { name: "Servicios", level: 1 })).toBeVisible();
  await noHorizontalOverflow(page);
  await shot(page, testInfo, "30-360-servicios");

  await page.getByRole("button", { name: "Nuevo servicio" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo servicio" });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 360).toBe(true);
  await noHorizontalOverflow(page);
  await shot(page, testInfo, "31-360-modal-nuevo-servicio");
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  expect(problems).toEqual([]);
});

test("360 px: horario semanal con franjas sin desborde horizontal", async ({ page }, testInfo) => {
  test.skip(!branchScheduleUrl, "requires the branch from AC5");
  const problems = watch(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, COMPANY_MANAGER);
  await expect(nav(page)).toBeVisible();
  await page.goto(branchScheduleUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta" })).toContainText(branchName);
  // The two saved slots of AC3, drawn as blocks of the Monday row.
  await expect(scheduleBlocks(page)).toHaveCount(2);
  await shot(page, testInfo, "32-360-horario-sucursal-desborde");
  await noHorizontalOverflow(page);
  expect(problems).toEqual([]);
});
