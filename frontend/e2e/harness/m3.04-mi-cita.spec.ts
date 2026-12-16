import { expect, test, type Page } from "@playwright/test";
import { uniquePhone } from "../tests/agenda-helpers";
import { horizontalOverflow, shot } from "../tests/helpers";

// UI QA smoke for "Mi cita", at 360 × 800 and 1280 × 800: each board of the approved design against the dev server.
// The link of a real booking opens the page; the states the seeds cannot produce on demand (outside the change window,
// a link sent by message with its reminders) are answered by rewriting that one GET.
// It WRITES: one real booking per viewport in barberia-guegu, each with a unique customer phone.
const SLUG = "barberia-guegu";
const footerAction = (page: Page) => page.getByTestId("booking-footer-action");

async function bookAndOpen(page: Page, stamp: number) {
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
  await page
    .locator("section[aria-labelledby='booking-h-day'] button[aria-disabled='false']")
    .nth(5)
    .click();
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await footerAction(page).click();
  await page.getByLabel("Nombre y apellido").fill("Mariela Castro");
  await page.getByLabel("Teléfono").fill(uniquePhone(stamp));
  await footerAction(page).click();
  await page.getByRole("link", { name: "Ver o cambiar mi cita" }).click();
  await expect(page.getByRole("button", { name: "Cambiar día u hora" })).toBeVisible();
  return page.url();
}

/** Serves the appointment's GET with `change` applied, as if the server had answered so. */
async function rewrite(page: Page, change: Record<string, unknown>) {
  await page.route(/\/api\/public\/v1\/c\/[^/]+\/manage\/[^/]+$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: Record<string, unknown> };
    await route.fulfill({ response, json: { data: { ...body.data, ...change } } });
  });
}

for (const width of [360, 1280]) {
  test.describe(`Mi cita a ${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("tableros: ver, recordatorios, fuera de la ventana, reprogramar, cancelar", async ({
      page,
    }, testInfo) => {
      const link = await bookAndOpen(page, Date.now());
      await shot(page, testInfo, `m304-${width}-ver`);

      await rewrite(page, {
        status: "confirmed",
        reminders: {
          phone: "+505 •••• 2210",
          offsets_minutes: [1440, 120],
          channels: [
            { channel: "whatsapp", enabled: true },
            { channel: "email", enabled: false },
          ],
        },
      });
      await page.goto(link);
      await expect(page.getByRole("region", { name: "Recordatorios por WhatsApp" })).toContainText(
        "Activados para el +505 •••• 2210: un día antes y 2 horas antes.",
      );
      await expect(page.getByText("Confirmada")).toBeVisible();
      await shot(page, testInfo, `m304-${width}-recordatorios`);

      await page.unrouteAll();
      await rewrite(page, { can_cancel: false, can_reschedule: false });
      await page.goto(link);
      await expect(page.getByRole("note")).toContainText("Faltan menos de");
      await expect(page.getByRole("button", { name: "Cancelar la cita" })).toHaveCount(0);
      await shot(page, testInfo, `m304-${width}-fuera`);

      await page.unrouteAll();
      await page.goto(link);
      await page.getByRole("button", { name: "Cambiar día u hora" }).click();
      await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
      await expect(page.getByTestId("manage-footer-status")).toContainText(
        "Elija un día y una hora",
      );
      expect(await horizontalOverflow(page)).toBe(0);
      await shot(page, testInfo, `m304-${width}-reprogramar`);

      await page.getByRole("button", { name: "Volver a mi cita" }).click();
      await page.getByRole("button", { name: "Cancelar la cita" }).click();
      await expect(page.getByRole("alertdialog", { name: "¿Cancelar su cita?" })).toBeVisible();
      await shot(page, testInfo, `m304-${width}-cancelar`);
      await page.getByRole("button", { name: "Sí, cancelar la cita" }).click();
      await expect(page.getByRole("heading", { name: "Su cita fue cancelada" })).toBeVisible();
      await shot(page, testInfo, `m304-${width}-cancelada`);
    });
  });
}
