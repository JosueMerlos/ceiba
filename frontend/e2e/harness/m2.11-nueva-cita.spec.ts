import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  DON_EFRAIN,
  RECEPTION,
  bookingDialog,
  cancelIfPresent,
  chooseCustomer,
  confirmBooking,
  freeTimes,
  nextWorkingDay,
  openAgenda,
  uniquePhone,
} from "../tests/agenda-helpers";
import { horizontalOverflow, shot, signIn } from "../tests/helpers";

// UI QA smoke for booking in a modal, next to the R-Cita-Nueva (1440 × 900) and R-Cita-Nueva-Movil (360 × 800)
// prototypes. The views read the pilot salon (`bin/rails demo:agenda_pilot`) and save nothing: categories and what each
// professional does are added to the answers, because the pilot has neither. The booking from end to end WRITES in
// Barbería: one customer and one appointment, cancelled at the end.
const PILOT_RECEPTION = "recepcion@piloto-interno.ceiba.test";
const CUSTOMER = "María José López";
const CATEGORIES: Record<string, string> = {
  "Corte de dama": "Cortes",
  "Tinte completo": "Color",
  Manicure: "Uñas",
  "Peinado de evento": "Peinado",
};
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 360, height: 800 };
const MIN_TARGET_PX = 44;

/** Monday of next week: the pilot only books the current one, so it has free hours and it is never in the past. */
function freeDay() {
  const day = new Date(
    `${new Date().toLocaleDateString("en-CA", { timeZone: "America/Managua" })}T12:00:00Z`,
  );
  do day.setUTCDate(day.getUTCDate() + 1);
  while (day.getUTCDay() !== 1);
  return day.toISOString().slice(0, 10);
}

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
  page.on("response", (response) => {
    if (response.status() === 401 && response.url().endsWith("/api/v1/auth/session")) {
      anonymousProbes += 1;
    } else if (response.status() >= 400) {
      problems.push(`http ${response.status()}: ${response.url()}`);
    }
  });
  return problems;
}

/** The pilot's catalog with the prototype's variety: categories, and Ana Gómez, who does not do color. */
async function varyCatalog(page: Page) {
  await page.route(/\/appointments\/services\?/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: { id: string; name: string }[] };
    const data = body.data.map((item) => ({ ...item, category: CATEGORIES[item.name] ?? null }));
    await route.fulfill({ response, json: { ...body, data } });
  });
  await page.route(/\/professionals\?/, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const body = (await response.json()) as {
      data: { display_name: string; service_ids: string[] }[];
    };
    // The staff arrives before the catalog does, so the id of the service is asked for here.
    const catalog = await page.request.get(
      route
        .request()
        .url()
        .replace(/professionals\?.*/, "services?limit=100"),
      { headers: route.request().headers() },
    );
    const tintId = ((await catalog.json()) as { data: { id: string; name: string }[] }).data.find(
      (item) => item.name === "Tinte completo",
    )?.id;
    const data = body.data.map((item) =>
      item.display_name === "Ana Gómez"
        ? { ...item, service_ids: item.service_ids.filter((id) => id !== tintId) }
        : item,
    );
    await route.fulfill({ response, json: { ...body, data } });
  });
}

async function openPilot(page: Page, path = `/agenda?date=${freeDay()}`) {
  await signIn(page, PILOT_RECEPTION);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await page.goto(path);
}

async function openBooking(page: Page) {
  await page.getByRole("button", { name: "Nueva cita" }).click();
  const dialog = bookingDialog(page);
  await expect(dialog.getByRole("checkbox").first()).toBeVisible();
  return dialog;
}

async function settled(page: Page, testInfo: TestInfo, name: string) {
  await page.waitForTimeout(350);
  await shot(page, testInfo, name);
}

async function fillViews(page: Page, testInfo: TestInfo, prefix: string) {
  const dialog = await openBooking(page);
  await expect(dialog.getByText("Falta: cliente, servicio, hora.")).toBeVisible();
  await settled(page, testInfo, `${prefix}-1-vacio`);

  await dialog.getByRole("searchbox").fill("Mar");
  await expect(dialog.getByRole("button", { name: new RegExp(CUSTOMER) })).toBeVisible();
  await settled(page, testInfo, `${prefix}-2-buscando`);

  await dialog.getByRole("button", { name: "Crear cliente nuevo" }).click();
  await expect(dialog.getByLabel("Nombre completo")).toBeFocused();
  await settled(page, testInfo, `${prefix}-3-creando-cliente`);
  await dialog.getByRole("button", { name: "Volver a buscar" }).click();

  await dialog.getByRole("searchbox").fill("María José");
  await dialog.getByRole("button", { name: new RegExp(CUSTOMER) }).click();
  await expect(dialog.getByText(/\+505 .+ · \d+ citas? · última visita/)).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Corte de dama" }).click();
  await dialog.getByRole("checkbox", { name: "Tinte completo" }).click();
  await expect(dialog.getByRole("radio", { name: /Ana Gómez/ })).toBeDisabled();
  await expect(dialog.getByText("No hace tinte completo")).toBeVisible();
  await freeTimes(page).nth(3).click();
  await expect(dialog.getByText(/^Falta:/)).toHaveCount(0);
  return dialog;
}

/** Books an hour that someone else has just taken and checks that the notice comes into view by itself. */
async function conflictView(page: Page, testInfo: TestInfo, prefix: string, name: string) {
  const dialog = await fillViews(page, testInfo, prefix);
  await page.route(/\/appointments$/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          json: {
            type: "about:blank",
            title: "Conflict",
            status: 409,
            code: "appointments.slot_unavailable",
            detail: "El horario ya no está disponible",
          },
        })
      : route.fallback(),
  );
  await dialog.getByRole("button", { name: "Agendar cita" }).click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText(/^El horario de las .+ ya no está/);
  await expect(dialog.getByText("Falta: hora.")).toBeVisible();
  await expect(alert).toBeInViewport({ ratio: 1 });
  await settled(page, testInfo, name);
}

const scrollTo = (locator: Locator) => locator.evaluate((node) => node.scrollIntoView());

/** Every control of the dialog narrower or shorter than a finger, counting an enlarged `::before` hit area. */
const smallTargets = (dialog: Locator) =>
  dialog.evaluate((root, min) => {
    const controls = root.querySelectorAll<HTMLElement>("button, input, textarea, a[href]");
    return [...controls]
      .filter((node) => node.checkVisibility() && !node.closest("[aria-hidden=true]"))
      .flatMap((node) => {
        const box = (
          node instanceof HTMLInputElement ? (node.closest("label") ?? node) : node
        ).getBoundingClientRect();
        const edge = getComputedStyle(node, "::before");
        const extra = edge.position === "absolute" ? -2 * (parseFloat(edge.top) || 0) : 0;
        const small = box.width < min || box.height + Math.max(extra, 0) < min;
        return small ? [`${node.textContent || node.ariaLabel} ${box.width}×${box.height}`] : [];
      });
  }, MIN_TARGET_PX);

const smallFields = (dialog: Locator) =>
  dialog.evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>("input:not([aria-hidden=true]), textarea")]
      .filter((node) => node.checkVisibility() && parseFloat(getComputedStyle(node).fontSize) < 16)
      .map((node) => node.ariaLabel ?? node.id),
  );

test.describe("escritorio, junto a R-Cita-Nueva", () => {
  test.use({ viewport: DESKTOP });

  test("vacío, buscando, creando cliente, completo y con nota", async ({ page }, testInfo) => {
    const problems = watch(page);
    await varyCatalog(page);
    await openPilot(page);
    const dialog = await fillViews(page, testInfo, "m2.11-escritorio");
    await expect.poll(async () => (await dialog.boundingBox())!.width).toBe(1040);
    const summary = dialog.getByRole("complementary", { name: "Resumen de la cita" });
    await expect(summary.getByText(/^Cualquiera → /)).toBeVisible();
    await expect(summary.getByText("Lo asigna el sistema")).toBeVisible();
    await settled(page, testInfo, "m2.11-escritorio-4-completo");
    await dialog.getByRole("button", { name: "Agregar una nota" }).click();
    await scrollTo(dialog.getByRole("textbox", { name: /Nota de la cita/ }));
    await settled(page, testInfo, "m2.11-escritorio-5-hora-y-nota");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("con 409 avisa, quita la hora y conserva lo demás", async ({ page }, testInfo) => {
    await varyCatalog(page);
    await openPilot(page);
    await conflictView(page, testInfo, "m2.11-409", "m2.11-escritorio-6-conflicto");
  });

  test("desde un hueco de la agenda trae profesional, día y hora", async ({ page }, testInfo) => {
    await openPilot(page);
    await expect(
      page
        .getByText(/11\sa\.\sm\./)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    const column = (await page.getByRole("group", { name: "Luis Pérez" }).boundingBox())!;
    await page.mouse.click(column.x + column.width / 2, column.y + column.height + 200);
    const dialog = bookingDialog(page);
    await expect(dialog.getByText(/^Desde la agenda: Luis Pérez, \d/)).toBeVisible();
    await expect(dialog.getByRole("radio", { name: /Luis Pérez/ })).toBeChecked();
    await dialog.getByRole("checkbox", { name: "Manicure" }).click();
    await expect(dialog.getByText("Falta: cliente.")).toBeVisible();
    await settled(page, testInfo, "m2.11-escritorio-7-desde-un-hueco");
  });

  test("desde la ficha del cliente trae al cliente y limpia la URL", async ({ page }, testInfo) => {
    await openPilot(page, "/customers");
    await page.getByRole("link", { name: CUSTOMER }).click();
    await page.getByRole("link", { name: "Nueva cita" }).click();
    const dialog = bookingDialog(page);
    await expect(dialog.getByRole("button", { name: "Cambiar" })).toBeVisible();
    await expect(dialog.getByText(CUSTOMER).first()).toBeVisible();
    await expect(page).not.toHaveURL(/customer=/);
    await settled(page, testInfo, "m2.11-escritorio-8-desde-la-ficha");
  });

  test("la consulta de 7 días con «Cualquiera» responde a tiempo", async ({ page }, testInfo) => {
    await openPilot(page);
    const dialog = await openBooking(page);
    const times: number[] = [];
    page.on("requestfinished", (request) => {
      if (/\/availability\?/.test(request.url())) times.push(request.timing().responseEnd);
    });
    for (const service of Object.keys(CATEGORIES)) {
      await dialog.getByRole("checkbox", { name: service }).click();
      await expect(dialog.getByText("Buscando horas libres…")).toHaveCount(0);
      await page.waitForTimeout(300);
    }
    console.warn(`disponibilidad de 7 días (ms): ${times.map(Math.round).join(", ")}`);
    testInfo.annotations.push({ type: "disponibilidad-7-dias-ms", description: times.join(", ") });
    expect(times.length, "una consulta por combinación").toBe(Object.keys(CATEGORIES).length);
  });
});

test.describe("celular, junto a R-Cita-Nueva-Movil", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("vacío, buscando, creando cliente y completo", async ({ page }, testInfo) => {
    const problems = watch(page);
    await varyCatalog(page);
    await openPilot(page);
    const dialog = await fillViews(page, testInfo, "m2.11-celular");
    await scrollTo(dialog.getByRole("heading", { name: "Cliente" }));
    await settled(page, testInfo, "m2.11-celular-4-completo");
    await scrollTo(dialog.getByRole("radiogroup", { name: "Profesional" }));
    await settled(page, testInfo, "m2.11-celular-5-profesional-y-hora");
    await dialog.getByRole("button", { name: "Agregar una nota" }).click();
    await scrollTo(dialog.getByRole("region", { name: "Resumen de la cita" }));
    await settled(page, testInfo, "m2.11-celular-6-nota-y-resumen");
    expect(problems).toEqual([]);
  });

  test("con 409 el aviso queda a la vista", async ({ page }, testInfo) => {
    await varyCatalog(page);
    await openPilot(page);
    await conflictView(page, testInfo, "m2.11-celular-409", "m2.11-celular-8-conflicto");
  });

  test("agenda de punta a punta: pantalla completa, sin scroll de lado, barra fija y objetivos de 44 px", async ({
    page,
  }, testInfo) => {
    const stamp = Date.now();
    const customer = `qa-m211-${stamp}`;
    const day = nextWorkingDay();
    await openAgenda(page, RECEPTION, day);
    try {
      const dialog = await openBooking(page);
      // Once the opening animation ends.
      await expect.poll(() => dialog.boundingBox()).toEqual({ x: 0, y: 0, ...PHONE });
      const confirm = dialog.getByRole("button", { name: "Agendar cita" });

      await dialog.getByRole("button", { name: "Crear cliente nuevo" }).click();
      expect(await smallTargets(dialog)).toEqual([]);
      expect(await smallFields(dialog)).toEqual([]);
      await dialog.getByLabel("Nombre completo").fill(customer);
      await dialog.getByLabel("Teléfono", { exact: true }).fill(uniquePhone(stamp, 211));
      await dialog.getByRole("button", { name: "Crear y usar en la cita" }).click();
      await dialog.getByRole("button", { name: "Cambiar" }).click();
      await chooseCustomer(page, customer, uniquePhone(stamp, 211));
      await dialog.getByRole("checkbox", { name: "Corte clásico" }).click();
      await dialog.getByRole("radio", { name: DON_EFRAIN }).click();
      await freeTimes(page).first().click();
      await dialog.getByRole("button", { name: "Agregar una nota" }).click();

      expect(await smallTargets(dialog)).toEqual([]);
      expect(await smallFields(dialog)).toEqual([]);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      // Only the rows of categories, people and days scroll sideways, never the form.
      const form = dialog.getByRole("region", { name: "Servicios" }).locator("..");
      expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
      await expect(confirm).toBeInViewport({ ratio: 1 });
      const booked = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" && /\/appointments$/.test(response.url()),
      );
      await confirmBooking(page);
      expect((await booked).status()).toBe(201);
      await expect(page.getByText(new RegExp(`^Cita agendada: ${customer}, `))).toBeVisible();
      await expect(page.getByRole("button", { name: "Agendar otra" })).toBeVisible();
      await settled(page, testInfo, "m2.11-celular-7-agendada");
    } finally {
      // The detail and its menu are easier to reach on a wide screen.
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`/agenda?date=${day}`);
      await cancelIfPresent(page, customer);
    }
  });
});
