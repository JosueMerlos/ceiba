import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";
import { blocks, closeWeek, dragHours, hourEdge, openBranch } from "./schedule-grid";

// The schedule grid draws FLOATING wall-clock hours: 09:00–12:00 has to mean 09:00–12:00 in every browser, because the
// branch's week is stored as local times ("09:00"), never as instants. The calendar library reads a `Date`'s LOCAL fields
// as the wall time and hands callbacks back `Date`s whose local fields are the wall time, so a stray UTC read or a
// DST-aware conversion moves a block by whole hours. Three zones pin it down; Auckland adds a summer-time offset in
// January that no other zone of the demo has.
// Each zone has its own e2e branch (created on the first run only), starts from a closed week and leaves it closed.
const ZONES = [
  { id: "America/Managua", slug: "managua", offset: "UTC-6" },
  { id: "Europe/Madrid", slug: "madrid", offset: "UTC+1" },
  { id: "Pacific/Auckland", slug: "auckland", offset: "UTC+13 (enero, horario de verano)" },
] as const;

const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

for (const zone of ZONES) {
  test.describe(`horario con el navegador en ${zone.id} (${zone.offset})`, () => {
    test.use({ timezoneId: zone.id });

    test("la franja 9:00–12:00 se guarda y se repinta en su columna", async ({
      page,
    }, testInfo) => {
      await signIn(page, CLINIC_MANAGER);
      await expect(nav(page)).toBeVisible();
      await openBranch(page, `e2e-tz-${zone.slug}`);
      await closeWeek(page);
      try {
        await expect(blocks(page)).toHaveCount(0);

        await page.getByRole("button", { name: "Editar horario" }).click();
        // The drag is geometry only; what it means is decided by the calendar's callbacks. The selection floors its start
        // and ceils its end to the 15-minute grid, so the pointer stays just inside each hour.
        await dragHours(page, "Lunes", "09:00", "12:00", { startInset: 2, endInset: -2 });
        await expect(blocks(page)).toHaveCount(1);
        await expect(blocks(page).first()).toContainText("9:00");

        const saved = page.waitForResponse(
          (response) =>
            response.request().method() === "PUT" && response.url().includes("/schedule"),
        );
        await page.getByRole("button", { name: "Guardar horario" }).click();
        const response = await saved;
        expect(response.status()).toBe(200);
        // The contract carries wall times: the browser's zone must not leak into them.
        expect(response.request().postDataJSON()).toEqual({
          slots: [{ weekday: 1, starts_at_local: "09:00", ends_at_local: "12:00" }],
        });

        // Reloaded from the API, the block must still sit on its two columns.
        await page.reload();
        await expect(blocks(page)).toHaveCount(1);
        const block = blocks(page).first();
        await expect(block).toContainText("9:00");
        await expect(block).toContainText("12:00");
        const box = await block.boundingBox();
        if (!box) throw new Error("the saved block has no box");
        const nine = await hourEdge(page, "09:00");
        const twelve = await hourEdge(page, "12:00");
        expect(Math.abs(box.x - nine)).toBeLessThanOrEqual(3);
        expect(Math.abs(box.width - (twelve - nine))).toBeLessThanOrEqual(4);
        await shot(page, testInfo, `m2.08-horario-${zone.slug}`);
      } finally {
        await closeWeek(page);
      }
    });
  });
}
