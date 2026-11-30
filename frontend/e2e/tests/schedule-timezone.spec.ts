import { expect, test, type Page } from "@playwright/test";
import { shot, signIn } from "./helpers";

// The schedule grid draws FLOATING wall-clock hours: 09:00–12:00 has to mean 09:00–12:00 in every browser, because the
// branch's week is stored as local times ("09:00"), never as instants. The calendar library reads a `Date`'s LOCAL fields
// as the wall time and hands callbacks back `Date`s whose local fields are the wall time, so a stray UTC read or a
// DST-aware conversion moves a block by whole hours. Three zones pin it down; Auckland adds a summer-time offset in
// January that no other zone of the demo has.
// Each zone gets its own branch (branches cannot be deleted, so the name carries the run) and starts from a closed week.
const ZONES = [
  { id: "America/Managua", slug: "managua", offset: "UTC-6" },
  { id: "Europe/Madrid", slug: "madrid", offset: "UTC+1" },
  { id: "Pacific/Auckland", slug: "auckland", offset: "UTC+13 (enero, horario de verano)" },
] as const;

const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const stamp = Date.now();
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const timeline = (page: Page) => page.locator('[data-slot="schedule-timeline"]');
/** The blocks on screen: the library also draws selection previews and drag ghosts with the event class. */
const blocks = (page: Page) =>
  page.locator(".ec-event:not(.ec-preview):not(.ec-ghost):not(.ec-pointer)");

/** Left edge of an hour column of the grid, in page coordinates: dragging there lands on that whole hour. */
async function hourEdge(page: Page, clock: string) {
  const column = timeline(page)
    .locator(`.ec-slots time[datetime$="T${clock}:00"]`)
    .first()
    .locator("..");
  const box = await column.boundingBox();
  if (!box) throw new Error(`the grid has no ${clock} column`);
  return box.x;
}

/** Vertical middle of one day's row. */
async function rowMiddle(page: Page, day: string) {
  const row = timeline(page).getByRole("rowheader", { name: new RegExp(`^${day}`) });
  const box = await row.boundingBox();
  if (!box) throw new Error(`the grid has no ${day} row`);
  return box.y + box.height / 2;
}

/** Creates a branch and lands on its schedule, which is where the form redirects. */
async function createBranch(page: Page, name: string) {
  await nav(page).getByRole("link", { name: "Sucursales" }).click();
  await page.getByRole("button", { name: "Nueva sucursal" }).click();
  const panel = page.getByRole("complementary", { name: "Nueva sucursal" });
  await panel.getByLabel("Nombre").fill(name);
  await panel.getByRole("button", { name: "Crear sucursal" }).click();
  await expect(page).toHaveURL(/\/branches\/[^/]+\/schedule$/);
  await expect(page.getByRole("heading", { name: `Horario de ${name}` })).toBeVisible();
}

for (const zone of ZONES) {
  test.describe(`horario con el navegador en ${zone.id} (${zone.offset})`, () => {
    test.use({ timezoneId: zone.id });

    test("la franja 9:00–12:00 se guarda y se repinta en su columna", async ({
      page,
    }, testInfo) => {
      const branchName = `e2e-tz-${zone.slug}-${stamp}`;
      await signIn(page, CLINIC_MANAGER);
      await expect(nav(page)).toBeVisible();
      await createBranch(page, branchName);
      await expect(blocks(page)).toHaveCount(0);

      // The drag is geometry only; what it means is decided by the calendar's callbacks. The selection floors its start
      // and ceils its end to the 15-minute grid, so the pointer stays just inside each hour.
      await page.getByRole("button", { name: "Editar horario" }).click();
      await expect(timeline(page).locator(".ec-slots").first()).toBeVisible();
      const y = await rowMiddle(page, "Lunes");
      const from = (await hourEdge(page, "09:00")) + 2;
      const to = (await hourEdge(page, "12:00")) - 2;
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 12 });
      await page.mouse.up();
      await expect(blocks(page)).toHaveCount(1);
      await expect(blocks(page).first()).toContainText("9:00");

      const saved = page.waitForResponse(
        (response) => response.request().method() === "PUT" && response.url().includes("/schedule"),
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
    });
  });
}
