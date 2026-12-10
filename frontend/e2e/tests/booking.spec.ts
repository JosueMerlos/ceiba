import { expect, test, type Page } from "@playwright/test";
import { uniquePhone } from "./agenda-helpers";
import { horizontalOverflow, shot } from "./helpers";

// The public booking page on a phone, against the demo seeds. It WRITES: every run books real appointments in
// barberia-guegu with a unique customer phone, like the agenda specs do.
test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

const SLUG = "barberia-guegu";
const footerAction = (page: Page) => page.getByTestId("booking-footer-action");

/** Picks "Corte clásico" (and someone, when given) and lands on the first day of the strip that has a free time. */
async function toFirstFreeTime(page: Page, professional?: RegExp) {
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
  if (professional) await page.getByRole("button", { name: professional }).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const firstTime = page
    .locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]")
    .first();
  await expect(firstTime).toBeVisible();
  return firstTime;
}

async function fillDetails(page: Page, name: string, phone: string) {
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Nombre y apellido").fill(name);
  await page.getByLabel("Teléfono").fill(phone);
}

test("reserva con «Cualquiera» en el celular: la confirmación nombra al profesional asignado (criterios 2 y 10)", async ({
  page,
}, testInfo) => {
  const stamp = Date.now();
  const firstTime = await toFirstFreeTime(page);
  await shot(page, testInfo, "e2e-1-hora");
  await firstTime.click();
  await expect(footerAction(page)).toHaveAttribute("aria-disabled", "false");
  await footerAction(page).click();

  await fillDetails(page, "Mariela Castro", uniquePhone(stamp));
  await shot(page, testInfo, "e2e-2-datos");
  await footerAction(page).click();

  await expect(page.getByRole("heading", { name: "¡Listo, Mariela!" })).toBeVisible();
  await expect(page.getByText(/^(Don Efraín Blandón|Ramiro Salinas)$/)).toBeVisible();
  expect(await horizontalOverflow(page)).toBe(0);
  await shot(page, testInfo, "e2e-3-lista");
});

test("dos visitantes eligen la misma hora: el segundo vuelve al paso 2 con el aviso y sin esa hora (criterio 3)", async ({
  browser,
}, testInfo) => {
  const stamp = Date.now();
  const contexts = await Promise.all(
    [1, 2].map(() => browser.newContext({ viewport: { width: 360, height: 800 } })),
  );
  const [first, second] = await Promise.all(contexts.map((context) => context.newPage()));

  try {
    // One named professional: with «Cualquiera» the same time could rightly come back with someone else.
    const [timeA, timeB] = await Promise.all([
      toFirstFreeTime(first!, /^Don/),
      toFirstFreeTime(second!, /^Don/),
    ]);
    const taken = (await timeA.getAttribute("aria-label"))!;
    expect(await timeB.getAttribute("aria-label")).toBe(taken);
    for (const [page, time, offset] of [
      [first!, timeA, 0],
      [second!, timeB, 1],
    ] as const) {
      await time.click();
      await footerAction(page).click();
      await fillDetails(page, `Visitante ${offset + 1}`, uniquePhone(stamp, offset));
    }

    await footerAction(first!).click();
    await expect(first!.getByRole("heading", { name: "¡Listo, Visitante!" })).toBeVisible();
    await footerAction(second!).click();

    await expect(second!.getByRole("alert")).toContainText("Ese horario acaba de ocuparse.");
    await expect(second!.getByRole("button", { name: taken, exact: true })).toHaveCount(0);
    await shot(second!, testInfo, "e2e-4-conflicto");
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
