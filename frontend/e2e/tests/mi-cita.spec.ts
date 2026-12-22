import { expect, test, type Page } from "@playwright/test";
import { uniquePhone } from "./agenda-helpers";
import { confirmBooking } from "./booking-helpers";
import { horizontalOverflow, shot } from "./helpers";

// "Mi cita" from the button of the booked screen, against the demo seeds, on a phone and on a computer. It WRITES:
// every run books, moves and cancels real appointments in barberia-guegu with a unique customer phone.
const SLUG = "barberia-guegu";
const footerAction = (page: Page) => page.getByTestId("booking-footer-action");

/** Books "Corte clásico" a few days ahead, beyond any change window, and opens its "Mi cita" page. */
async function bookAndOpen(page: Page, stamp: number) {
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
  await page
    .locator("section[aria-labelledby='booking-h-day'] button[aria-disabled='false']")
    .nth(4)
    .click();
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await footerAction(page).click();
  await page.getByLabel("Nombre y apellido").fill("Mariela Castro");
  await page.getByLabel("Teléfono").fill(uniquePhone(stamp));
  await confirmBooking(page, { name: "Mariela Castro" });
  await page.getByRole("link", { name: "Ver o cambiar mi cita" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${SLUG}/manage/[A-Za-z0-9_-]{43}$`));
  await expect(page.getByRole("button", { name: "Cambiar día u hora" })).toBeVisible();
}

for (const viewport of [
  { width: 360, height: 800, name: "celular" },
  { width: 1280, height: 800, name: "computadora" },
]) {
  test.describe(`Mi cita en ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("cambia la hora con un enlace nuevo, el anterior deja de servir, y cancela", async ({
      page,
    }, testInfo) => {
      await bookAndOpen(page, Date.now());
      const firstLink = page.url();
      expect(await horizontalOverflow(page)).toBe(0);
      if (viewport.width >= 1024) {
        // Two columns up to 1160 px: the appointment on the left, «Qué puede hacer» fixed on the right.
        const wide = (await page.getByTestId("booking-wide-page").boundingBox())!;
        expect(wide.width).toBeLessThanOrEqual(1160);
        expect(Math.round(wide.x * 2 + wide.width)).toBe(viewport.width);
        const card = page.getByRole("complementary", { name: "Qué puede hacer" });
        const side = (await card.boundingBox())!;
        const date = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
        expect(side.x).toBeGreaterThan(date.x + date.width);
        expect(await card.evaluate((element) => getComputedStyle(element).position)).toBe("sticky");
        await expect(card.getByRole("button", { name: "Cambiar día u hora" })).toBeVisible();
      } else {
        await expect(page.getByRole("complementary")).toHaveCount(0);
        const column = (await page.getByTestId("booking-column").boundingBox())!;
        expect(column.width).toBeLessThanOrEqual(448);
      }
      await shot(page, testInfo, `mi-cita-${viewport.width}-1-ver`);

      await page.getByRole("button", { name: "Cambiar día u hora" }).click();
      await expect(page.getByRole("heading", { name: "Elija la nueva hora" })).toBeVisible();
      await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
      const nextDay = page.getByRole("button", { name: /^Ver el / });
      if (await nextDay.isVisible()) await nextDay.click();
      const times = page.locator("section[aria-labelledby='manage-h-time'] button[aria-pressed]");
      await times.nth(Math.floor(Math.random() * (await times.count()))).click();
      await expect(page.getByTestId("manage-footer-status")).toContainText(
        /Nueva:? ?\S+ \d+ \S+ · /,
      );
      await shot(page, testInfo, `mi-cita-${viewport.width}-2-reprogramar`);
      await page.getByRole("button", { name: "Confirmar el cambio" }).click();

      await expect(page.getByText(/Su cita cambió\./)).toBeVisible();
      expect(page.url()).not.toBe(firstLink);
      await shot(page, testInfo, `mi-cita-${viewport.width}-3-cambiada`);

      await page.getByRole("button", { name: "Cancelar la cita" }).click();
      const sheet = page.getByRole("alertdialog", { name: "¿Cancelar su cita?" });
      await expect(sheet).toBeVisible();
      // The phone's sheet rises from the bottom edge; from 1024 px the same dialog opens centered.
      const box = (await sheet.boundingBox())!;
      if (viewport.width >= 1024) {
        expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(1);
      } else {
        expect(Math.round(box.y + box.height)).toBe(viewport.height);
      }
      await shot(page, testInfo, `mi-cita-${viewport.width}-4-cancelar`);
      await sheet.getByRole("button", { name: "Sí, cancelar la cita" }).click();
      await expect(page.getByRole("heading", { name: "Su cita fue cancelada" })).toBeVisible();
      await shot(page, testInfo, `mi-cita-${viewport.width}-5-cancelada`);

      await page.goto(firstLink);
      await expect(
        page.getByRole("heading", { name: "Este enlace ya no es válido" }),
      ).toBeVisible();
      expect(await horizontalOverflow(page)).toBe(0);
      await shot(page, testInfo, `mi-cita-${viewport.width}-6-invalido`);
    });

    test("vuelve a la reserva desde la cabecera y con «Reservar otra cita», sin llevar el enlace", async ({
      page,
    }, testInfo) => {
      await bookAndOpen(page, Date.now());
      const link = page.url();
      const header = page.getByRole("link", { name: /^Ir a la reserva de / });
      const again = page.getByRole("link", { name: "Reservar otra cita" });

      // The logo and both lines of text lead there, as one comfortable touch target; the empty rest of the bar does not.
      const bar = (await page.getByRole("banner").boundingBox())!;
      const block = (await header.locator("xpath=ancestor::div[1]").boundingBox())!;
      expect(block.height).toBeGreaterThanOrEqual(44);
      expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const leadsAway = (x: number) =>
        page.evaluate(
          ([left, top]) => document.elementFromPoint(left!, top!)?.closest("a") != null,
          [x, bar.y + bar.height / 2],
        );
      expect(await leadsAway(block.x + block.width - 2)).toBe(true);
      expect(await leadsAway(bar.x + bar.width - 8)).toBe(false);
      await header.focus();
      await shot(page, testInfo, `mi-cita-${viewport.width}-7-volver`);

      const leave = async (act: () => Promise<void>) => {
        const navigation = page.waitForRequest((request) => request.isNavigationRequest());
        await act();
        const request = await navigation;
        await expect(page.getByRole("button", { name: /Corte clásico/ })).toBeVisible();
        expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(`/c/${SLUG}`);
        expect((await request.allHeaders()).referer).toBeUndefined();
        expect(await page.evaluate(() => document.referrer)).toBe("");
        // A fresh booking: the first step with nothing chosen.
        await expect(page.getByRole("button", { name: /Corte clásico/ })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      };

      // On the initials: the whole block is the link.
      await leave(() => page.mouse.click(block.x + 16, bar.y + bar.height / 2));
      await page.goto(link);
      await leave(() => again.click());

      // Leaves the hour free for the next run.
      await page.goto(link);
      await page.getByRole("button", { name: "Cancelar la cita" }).click();
      await page.getByRole("button", { name: "Sí, cancelar la cita" }).click();
      await expect(page.getByRole("heading", { name: "Su cita fue cancelada" })).toBeVisible();
    });
  });
}
