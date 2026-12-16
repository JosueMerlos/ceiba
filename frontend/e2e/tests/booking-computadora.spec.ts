import { expect, test, type Locator, type Page } from "@playwright/test";
import { uniquePhone } from "./agenda-helpers";
import { shot } from "./helpers";

// The public booking page on a computer, against the demo seeds. It WRITES: every run books real appointments in
// barberia-guegu with a unique customer phone, like booking.spec.ts does on the phone.
const VIEWPORT = { width: 1280, height: 800 };
test.use({ viewport: VIEWPORT });

const SLUG = "barberia-guegu";
const action = (page: Page) => page.getByTestId("booking-footer-action");
const card = (page: Page) => page.getByRole("complementary", { name: "Su cita" });

/** The demo branch has no phone; the board shows one, so the page's answer gets the board's number. */
async function withBranchPhone(page: Page) {
  await page.route(`**/api/public/v1/c/${SLUG}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: { branches: Record<string, unknown>[] } };
    body.data.branches = body.data.branches.map((branch) => ({
      ...branch,
      phone_e164: "+50522701234",
    }));
    await route.fulfill({ response, json: body });
  });
}

/**
 * From step 2, a time in the strip's second week (picked by index among its open days): the phone's specs book the first
 * free time, and public availability is cached for 30 s, so sharing their slot would read as taken.
 */
async function nextWeekTimes(page: Page, dayIndex: number, professional?: RegExp) {
  await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
  if (professional) await page.getByRole("button", { name: professional }).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
  await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(page.getByText(/^Próxima semana · /)).toBeVisible();
  await page
    .locator("section[aria-labelledby='booking-h-day'] button[aria-disabled='false']")
    .nth(dayIndex)
    .click();
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  return times;
}

const anyOf = async (times: Locator) =>
  times.nth(Math.floor(Math.random() * (await times.count())));

async function toNextWeekTime(page: Page, dayIndex: number, professional?: RegExp) {
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await action(page).click();
  return nextWeekTimes(page, dayIndex, professional);
}

async function fillDetails(page: Page, name: string, phone: string) {
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Nombre y apellido").fill(name);
  await page.getByLabel("Teléfono").fill(phone);
}

const inViewport = async (page: Page) => {
  const box = (await card(page).boundingBox())!;
  return box.y >= 0 && box.y + box.height <= VIEWPORT.height;
};

test("reserva en la computadora: cabecera ancha, «Su cita» fija y la cita reservada en una columna (criterios 1 a 5 y 7)", async ({
  page,
}, testInfo) => {
  const stamp = Date.now();
  await page.goto(`/c/${SLUG}`);
  await expect(page.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeVisible();
  const header = (await page.getByRole("banner").boundingBox())!;
  expect(header.width).toBe(VIEWPORT.width);
  await expect(page.getByTestId("booking-footer")).toHaveCount(0);
  await expect(page.locator("[aria-current='step']")).toHaveText(/Servicios/);

  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await expect(card(page)).toContainText("Corte clásico");
  await expect(card(page)).toContainText("C$200.00");
  await expect(action(page)).toHaveText("Continuar");
  await expect(page.locator("[aria-live]")).toHaveCount(1);
  await shot(page, testInfo, "computadora-1-servicios");

  await action(page).click();
  await (await anyOf(await nextWeekTimes(page, 1))).click();
  const who = card(page).getByText(/^(Don Efraín Blandón|Ramiro Salinas)$/);
  await expect(who).toBeVisible();
  await expect(card(page)).toContainText(
    /\d{1,2}:\d{2}\s*[ap]\.\s*m\. a \d{1,2}:\d{2}\s*[ap]\.\s*m\./,
  );
  const when = await card(page)
    .getByText(/\d{1,2}:\d{2}\s*[ap]\.\s*m\. a /)
    .textContent();
  await page.getByRole("button", { name: "Semana anterior" }).click();
  await expect(page.getByText(/^Esta semana · /)).toBeVisible();
  await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(card(page).getByText(when!)).toBeVisible();
  await expect(action(page)).toHaveAttribute("aria-disabled", "false");
  // Criterion 2: the page scrolls inside main; the card stays in view.
  await page.getByRole("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
  expect(await page.getByRole("main").evaluate((main) => main.scrollTop)).toBeGreaterThan(0);
  expect(await inViewport(page)).toBe(true);
  await shot(page, testInfo, "computadora-2-hora");

  await action(page).click();
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Teléfono").fill(uniquePhone(stamp));
  await expect(card(page)).toContainText("Falta: su nombre");
  await expect(action(page)).toHaveAttribute("aria-disabled", "true");
  // A disabled-looking button still receives clicks; this one must not book.
  await action(page).dispatchEvent("click");
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await fillDetails(page, "Mariela Castro", uniquePhone(stamp));
  await shot(page, testInfo, "computadora-3-datos");
  await action(page).click();

  await expect(page.getByRole("heading", { name: "¡Listo, Mariela!" })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  const column = (await page.getByTestId("booking-column").boundingBox())!;
  expect(column.width).toBeLessThanOrEqual(760);
  expect(Math.round(column.x * 2 + column.width)).toBe(VIEWPORT.width);
  await shot(page, testInfo, "computadora-4-lista");
});

test("las hojas se abren como diálogo centrado, con el foco atrapado y cierre con Escape (tarea 6)", async ({
  page,
}, testInfo) => {
  await withBranchPhone(page);
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /^Llamar o escribir a .*2270 1234$/ }).click();

  const dialog = page.getByRole("dialog", { name: /^Comuníquese con / });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - VIEWPORT.width / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height / 2 - VIEWPORT.height / 2)).toBeLessThanOrEqual(1);
  // A modal dialog makes the page inert: Tab cycles through the dialog and the browser's own UI (where the document's
  // active element is the body), never through the page behind it.
  const visited = new Set<string>();
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body) return "browser";
      return active.closest("dialog[open]") ? `dialog:${active.textContent}` : "page";
    });
    visited.add(where);
  }
  expect(visited.has("page")).toBe(false);
  expect([...visited].filter((where) => where.startsWith("dialog:")).length).toBeGreaterThan(1);
  await shot(page, testInfo, "computadora-5-contacto");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("dos visitantes eligen la misma hora en la computadora: el segundo vuelve al paso 2 con el aviso y la tarjeta (criterio 3 de M3.02)", async ({
  browser,
}, testInfo) => {
  const stamp = Date.now();
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ viewport: VIEWPORT })));
  const [first, second] = await Promise.all(contexts.map((context) => context.newPage()));

  try {
    // One named professional: with «Cualquiera» the same time could rightly come back with someone else.
    const [timesA] = await Promise.all([
      toNextWeekTime(first!, 3, /^Don/),
      toNextWeekTime(second!, 3, /^Don/),
    ]);
    const timeA = await anyOf(timesA);
    const taken = (await timeA.getAttribute("aria-label"))!;
    const timeB = second!.getByRole("button", { name: taken, exact: true });
    for (const [page, time, offset] of [
      [first!, timeA, 0],
      [second!, timeB, 1],
    ] as const) {
      await time.click();
      await action(page).click();
      await fillDetails(page, `Visitante ${offset + 1}`, uniquePhone(stamp, offset));
    }

    await action(first!).click();
    await expect(first!.getByRole("heading", { name: "¡Listo, Visitante!" })).toBeVisible();
    await action(second!).click();

    await expect(second!.getByRole("alert")).toContainText("Ese horario acaba de ocuparse.");
    await expect(second!.getByRole("button", { name: taken, exact: true })).toHaveCount(0);
    await expect(second!.locator("[aria-current='step']")).toHaveText(/Con quién y cuándo/);
    await expect(card(second!)).toContainText("Elija día y hora");
    await shot(second!, testInfo, "computadora-6-conflicto");
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
