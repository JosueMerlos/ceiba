import { expect, type Page } from "@playwright/test";
import { brandSession } from "./helpers";

// The weekly schedule grid shared by the schedule smokes: where its hours and days are on screen, and a branch to draw
// on that every run reuses and leaves closed again (branches cannot be deleted, so creating one per run would pile up).

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

export const timeline = (page: Page) => page.locator('[data-slot="schedule-timeline"]');

/** The blocks on screen: the library also draws selection previews and drag ghosts with the event class. */
export const blocks = (page: Page) =>
  timeline(page).locator(".ec-event:not(.ec-preview):not(.ec-ghost):not(.ec-pointer)");

/** Left edge of a whole hour on the grid's axis, in page coordinates: dragging there lands on that hour. */
export async function hourEdge(page: Page, clock: string) {
  const hour = Number(clock.split(":")[0]);
  const box = await timeline(page).locator(`[data-hour="${hour}"]`).boundingBox();
  if (!box) throw new Error(`the grid has no ${clock} mark`);
  return box.x;
}

/** Vertical middle of one day's row (its day cell is as tall as the row). */
export async function rowMiddle(page: Page, day: string) {
  const row = timeline(page).getByRole("group", { name: day, exact: true });
  const box = await row.boundingBox();
  if (!box) throw new Error(`the grid has no ${day} row`);
  return box.y + box.height / 2;
}

/** Drags across one day's row from one hour's edge to another's, offset by a few pixels from each edge. */
export async function dragHours(
  page: Page,
  day: string,
  from: string,
  to: string,
  { startInset = 4, endInset = 4 } = {},
) {
  await expect(timeline(page).locator("[data-hour]").first()).toBeVisible();
  const y = await rowMiddle(page, day);
  await page.mouse.move((await hourEdge(page, from)) + startInset, y);
  await page.mouse.down();
  await page.mouse.move((await hourEdge(page, to)) + endInset, y, { steps: 12 });
  await page.mouse.up();
}

/** Opens the branch's page in the list; creates it the first time only. Ends on its schedule. */
export async function openBranch(page: Page, name: string) {
  await nav(page).getByRole("link", { name: "Sucursales" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sucursales" })).toBeVisible();
  const existing = page.getByRole("link", { name: `Horario de ${name}`, exact: true });
  if ((await existing.count()) > 0) {
    await existing.click();
  } else {
    await page.getByRole("button", { name: "Nueva sucursal" }).click();
    const panel = page.getByRole("complementary", { name: "Nueva sucursal" });
    await panel.getByLabel("Nombre").fill(name);
    await panel.getByRole("button", { name: "Crear sucursal" }).click();
  }
  await expect(page).toHaveURL(/\/branches\/[^/]+\/schedule$/);
  await expect(page.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta" })).toContainText(name);
}

/** Leaves the branch on screen closed (no slots), through the API: the way a run starts and ends. */
export async function closeWeek(page: Page) {
  const branchId = /\/branches\/([^/]+)\/schedule$/.exec(new URL(page.url()).pathname)?.[1];
  if (!branchId) throw new Error(`not on a branch schedule: ${page.url()}`);
  const session = await brandSession(page);
  const response = await page.request.put(
    `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}/appointments/branches/${branchId}/schedule`,
    { headers: { "X-CSRF-Token": session.csrf }, data: { slots: [] } },
  );
  expect(response.ok(), `closing the week answered ${response.status()}`).toBe(true);
  await page.reload();
}
