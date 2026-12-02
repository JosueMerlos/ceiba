import { expect, test, type Page } from "@playwright/test";
import {
  DON_EFRAIN,
  RECEPTION,
  cancelIfPresent,
  freeTimes,
  nextWorkingDay,
  sidePanel,
  startBooking,
  uniquePhone,
} from "../tests/agenda-helpers";
import { shot, signIn } from "../tests/helpers";
import { blocks, closeWeek, dragHours, openBranch, timeline } from "../tests/schedule-grid";

// UI QA smoke: the week drawn as blocks (real drag, popover and copy), the customer profile with its figures and tabs,
// and the "varies in N branches" label of the catalog. It reuses two e2e branches of Clínica Sonrisa (created on the first
// run only) and leaves them as found: the week closed again and the per-branch price removed. It books (then cancels)
// one appointment in Barbería. The salon is not usable here: it has two branches but no appointments module, so its seeded
// override is invisible (no "Servicios" in its menu).
const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const stamp = Date.now();
const branchName = "e2e-horario-bloques";
const overrideBranch = "e2e-variacion-sucursal";
const customerName = `qa-m208-${stamp}`;
const customerPhone = uniquePhone(stamp);
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const ALL_BRANCHES = "Todas las sucursales";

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

/** The service whose variation the catalog shows, as its table row and its price cell (name, duration, price). */
const serviceRow = (page: Page) =>
  page.getByRole("row").filter({ has: page.getByRole("button", { name: "Ver Limpieza dental" }) });
const variationTag = (page: Page) =>
  serviceRow(page)
    .getByRole("cell")
    .nth(2)
    .getByRole("button", { name: /^varía en/ });
const variationLabel = (count: number) =>
  count === 1 ? "varía en 1 sucursal" : `varía en ${count} sucursales`;

/** How many branches charge their own price for the service: another run may have left one behind. */
async function variationCount(page: Page) {
  await expect(serviceRow(page)).toBeVisible();
  const tag = variationTag(page);
  if ((await tag.count()) === 0) return 0;
  const label = (await tag.first().textContent()) ?? "";
  const number = label.match(/(\d+)/);
  if (!number) throw new Error(`unexpected variation label: ${label}`);
  return Number(number[1]);
}

/** Switches the working context to one branch (or back to every branch) from the global selector. */
async function switchBranch(page: Page, name: string) {
  const option = page.getByRole("menuitemradio", { name, exact: true });
  await page.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).click();
  await option.click();
  // The menu closes on pick; what the pick changed is asserted by each caller against its own data.
  await expect(option).toHaveCount(0);
}

test.describe.configure({ mode: "serial" });

test("AC1/AC3: el gerente dibuja el lunes, lo ajusta en el popover, lo copia y guarda la semana", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();
  await openBranch(page, branchName);
  await closeWeek(page);
  try {
    await expect(
      page.getByRole("heading", {
        name: "Configure el horario: la sucursal está cerrada hasta entonces",
      }),
    ).toBeVisible();
    await expect(blocks(page)).toHaveCount(0);

    // The real thing: drag over the empty Monday row, from 9:00 to 12:00.
    await page.getByRole("button", { name: "Editar horario" }).click();
    await dragHours(page, "Lunes", "09:00", "12:00");

    await expect(blocks(page)).toHaveCount(1);
    await expect(blocks(page).first()).toContainText("9:00");
    await shot(page, testInfo, "m2.08-01-horario-drag");

    // The block opens its popover, which is also the way to fix the end without dragging again.
    await blocks(page).first().click();
    const popover = page.getByRole("dialog", { name: "Editar franja" });
    await expect(popover.getByLabel("Desde")).toHaveValue(/^9:00/);
    await popover.getByLabel("Hasta").fill("13:00");
    await popover.getByRole("button", { name: "Listo" }).click();
    await expect(popover).toHaveCount(0);
    await expect(blocks(page).first()).toContainText("1:00");

    // Monday's hours to the rest of the working week.
    await timeline(page)
      .getByRole("group", { name: "Lunes" })
      .getByRole("button", { name: "Copiar lunes a otros días" })
      .click();
    const copy = page.getByRole("dialog", { name: "Copiar lunes a otros días" });
    for (const day of ["Martes", "Miércoles", "Jueves", "Viernes"]) {
      await copy.getByRole("checkbox", { name: day }).check();
    }
    await copy.getByRole("button", { name: "Copiar", exact: true }).click();
    await expect(copy).toHaveCount(0);
    await expect(blocks(page)).toHaveCount(5);
    await shot(page, testInfo, "m2.08-02-horario-semana-editada");

    const saved = page.waitForResponse(
      (response) => response.request().method() === "PUT" && response.url().includes("/schedule"),
    );
    await page.getByRole("button", { name: "Guardar horario" }).click();
    const response = await saved;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({
      slots: [1, 2, 3, 4, 5].map((weekday) => ({
        weekday,
        starts_at_local: "09:00",
        ends_at_local: "13:00",
      })),
    });

    // Saved: back to reading, with the five blocks in place.
    await expect(page.getByText("Horario guardado.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar horario" })).toBeVisible();
    await expect(blocks(page)).toHaveCount(5);
    await expect(page.getByText("5 días · 20 h por semana")).toBeVisible();
    await shot(page, testInfo, "m2.08-03-horario-guardado");
    expect(problems).toEqual([]);
  } finally {
    await closeWeek(page);
  }
});

test("AC6: la ficha del cliente nuevo invita a agendar, sin cifras ni segmentado; con una cita, las cifras la cuentan", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  const day = nextWorkingDay();
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();

  // A brand new customer: created from the list, which opens the profile.
  await nav(page).getByRole("link", { name: "Clientes" }).click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo cliente" });
  await dialog.getByLabel("Nombre completo").fill(customerName);
  await dialog.getByLabel("Teléfono").fill(customerPhone);
  await dialog.getByRole("button", { name: "Guardar cliente" }).click();

  await expect(page.getByRole("heading", { level: 1, name: customerName })).toBeVisible();
  // No appointments yet: no figures to sum up and no tabs to filter, but an invitation to book the first one.
  const history = page.getByRole("region", { name: "Citas", exact: true });
  await expect(history.getByText("Ninguna todavía en Sucursal Centro")).toBeVisible();
  await expect(history.getByText("Agende su primera cita")).toBeVisible();
  await expect(history.getByRole("link", { name: "Agendar cita" })).toBeVisible();
  await expect(history.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Resumen de citas" })).toHaveCount(0);
  await expect(page.getByText("Nuevo", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Creado hoy, /)).toBeVisible();
  await expect(page.getByRole("region", { name: "Notas del negocio" })).toBeVisible();
  await shot(page, testInfo, "m2.08-04-ficha-cliente-nuevo");

  try {
    // One appointment for that same customer: the figures count it and the profile opens on the upcoming tab.
    await page.goto(`/agenda?date=${day}`);
    await expect(page.getByRole("heading", { level: 1, name: /Agenda del/ })).toBeVisible();
    const booking = await startBooking(page, DON_EFRAIN, "Corte clásico");
    await freeTimes(page).first().click();
    await booking.getByLabel("Buscar cliente").fill(customerPhone);
    await booking.getByRole("button", { name: new RegExp(customerName) }).click();
    await sidePanel(page, "Nueva cita").getByRole("button", { name: "Confirmar cita" }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(customerName) }).first(),
    ).toBeVisible();

    await nav(page).getByRole("link", { name: "Clientes" }).click();
    await page.getByRole("searchbox", { name: "Buscar clientes" }).fill(customerPhone);
    await page.getByRole("link", { name: customerName }).click();
    await expect(page.getByRole("heading", { level: 1, name: customerName })).toBeVisible();

    const stats = page.getByRole("region", { name: "Resumen de citas" });
    /** A figure is a term and its definition: the definition of the term with that label. */
    const stat = (label: string) =>
      stats
        .locator("div")
        .filter({ has: page.getByRole("term").getByText(label, { exact: true }) })
        .getByRole("definition");
    const next = page.getByRole("region", { name: "Próxima cita" });
    await expect(next).toContainText("Corte clásico");
    await expect(next).toContainText(DON_EFRAIN);
    await expect(stat("Citas")).toContainText("1");
    // The upcoming visit has no outcome yet, so it does not count in "attended of those with one".
    await expect(stat("Asistió")).toContainText("0 de 0");
    await expect(stat("No asistió")).toContainText("0");
    await expect(stat("Última visita")).toContainText("—");
    await expect(page.getByRole("tab", { name: "Próximas · 1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(history.getByRole("listitem")).toHaveCount(1);
    await expect(history).toContainText("Corte clásico");
    await page.getByRole("tab", { name: "Pasadas · 0" }).click();
    await expect(page.getByText("Sin citas pasadas.")).toBeVisible();
    await shot(page, testInfo, "m2.08-05-ficha-cliente-con-cita");
    expect(problems).toEqual([]);
  } finally {
    await page.goto(`/agenda?date=${day}`);
    await cancelIfPresent(page, customerName);
  }
});

test("AC8: «Todas las sucursales» marca «varía en 1 sucursal» y el modal muestra el valor propio con el base tachado", async ({
  page,
}, testInfo) => {
  // Three screens (branches, the service of one branch, the company-wide catalog) and three context switches: more than
  // the default budget of one page.
  test.setTimeout(90_000);
  const problems = watch(page);
  await signIn(page, CLINIC_MANAGER);
  await expect(nav(page)).toBeVisible();

  // A branch of its own, so "All branches" exists and the override belongs to this smoke.
  await openBranch(page, overrideBranch);

  // Branches that already charge their own price: the label must count one more after this run.
  await switchBranch(page, ALL_BRANCHES);
  await nav(page).getByRole("link", { name: "Servicios" }).click();
  const before = await variationCount(page);

  // The branch charges its own price for the service: that is what "varies" means.
  await switchBranch(page, overrideBranch);
  await nav(page).getByRole("link", { name: "Servicios" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Servicios" })).toBeVisible();
  await page.getByRole("button", { name: "Ver Limpieza dental" }).click();
  const own = page.getByRole("region", { name: `En ${overrideBranch}` });
  await own.getByLabel(/Precio en esta sucursal/).fill("55");
  const put = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().includes("/override"),
  );
  await own.getByRole("button", { name: "Guardar para esta sucursal" }).click();
  expect((await put).status()).toBe(200);
  await page.getByRole("button", { name: "Cerrar el panel" }).click();

  try {
    // Under "All branches" the table keeps the company's price and says where it changes.
    await switchBranch(page, ALL_BRANCHES);
    await expect(variationTag(page)).toHaveAccessibleName(variationLabel(before + 1));
    await expect(serviceRow(page)).toContainText("US$ 40.00");

    await variationTag(page).click();
    const dialog = page.getByRole("dialog", { name: "Limpieza dental por sucursal" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Valor base de la empresa: 45 min · US$ 40.00");

    // The branch's own value stands out; the company's base follows struck through (<del>).
    const central = dialog.getByRole("row", { name: /Clínica Sonrisa Central/ });
    await expect(central.getByText("US$ 40.00")).toBeVisible();
    await expect(central.locator("del")).toHaveCount(0);
    const modified = dialog.getByRole("row", { name: new RegExp(overrideBranch) });
    await expect(modified.getByText("US$ 55.00")).toBeVisible();
    await expect(modified.locator("del")).toHaveText("US$ 40.00");

    // Read-only for everyone: the overrides are still edited in the service of each branch.
    await expect(dialog.getByRole("button", { name: /Editar|Guardar|Quitar/ })).toHaveCount(0);
    await shot(page, testInfo, "m2.08-06-variacion-por-sucursal");

    await dialog.getByRole("button", { name: "Listo" }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    // Leaves the demo as found: back to the company's price, so the label counts one less again.
    await switchBranch(page, overrideBranch);
    await nav(page).getByRole("link", { name: "Servicios" }).click();
    await page.getByRole("button", { name: "Ver Limpieza dental" }).click();
    await page
      .getByRole("region", { name: `En ${overrideBranch}` })
      .getByRole("button", { name: "Quitar personalización" })
      .click();
    await expect(
      page.getByText("La sucursal vuelve a usar los valores del servicio."),
    ).toBeVisible();
    await switchBranch(page, ALL_BRANCHES);
    if (before === 0) await expect(variationTag(page)).toHaveCount(0);
    else await expect(variationTag(page)).toHaveAccessibleName(variationLabel(before));
  }
  expect(problems).toEqual([]);
});
