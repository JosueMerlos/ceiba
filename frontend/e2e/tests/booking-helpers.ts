import { expect, type Page, type Route } from "@playwright/test";
import { uniquePhone } from "./agenda-helpers";

// The public booking page's steps, shared by the specs and the UI smokes that walk it against the demo seeds.
export const SLUG = "barberia-guegu";
export const PAGE_API = `**/api/public/v1/c/${SLUG}`;
export const footerAction = (page: Page) => page.getByTestId("booking-footer-action");
/** The days that can be picked in the visible row (the week arrows carry no aria-pressed). */
export const OPEN_DAYS =
  "section[aria-labelledby='booking-h-day'] button[aria-pressed][aria-disabled='false']";

/** Where a smoke picks its time: the first week (the phone's specs) or the second (the computer's, to keep apart). */
type When = { nextWeek?: boolean };

// The demo branches have no phone; the boards show one (call, WhatsApp), so the page's answer gets the board's number.
type PagePatch = (data: Record<string, unknown>) => Record<string, unknown>;
export async function patchPage(page: Page, patch: PagePatch = (data) => data) {
  await page.route(new RegExp(`/api/public/v1/c/${SLUG}$`), async (route) => {
    try {
      const response = await route.fetch();
      const { data } = (await response.json()) as {
        data: { branches: Array<Record<string, unknown>> };
      };
      const branches = data.branches.map((branch) => ({
        ...branch,
        phone_e164: branch.phone_e164 ?? "+50522701234",
      }));
      await route.fulfill({ response, json: { data: patch({ ...data, branches }) } });
    } catch (error) {
      // In development StrictMode runs the page's effect twice; the second request can still be in flight when the test
      // ends and its page closes. Only that late answer is let go.
      if (!page.isClosed() && !/disposed|closed/i.test(String(error))) throw error;
    }
  });
}

/** Answers the booking POST with an error, as the API would at the last second; every other request goes through. */
export const answer = (status: number, code: string) => (route: Route) =>
  route.request().method() === "POST"
    ? route.fulfill({ status, json: { status, code } })
    : route.fallback();

export async function toSchedule(
  page: Page,
  { origin = "", professional }: { origin?: string; professional?: RegExp } = {},
) {
  await page.goto(`${origin}/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByRole("heading", { name: "¿A qué hora?" })).toBeVisible();
  if (professional) await page.getByRole("button", { name: professional }).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
}

/**
 * Picks one of the day's free times at random: free times are cached for 30 s, so always taking the first one would
 * collide with what the previous test or run just booked.
 */
export async function pickTime(page: Page, { nextWeek = false }: When = {}) {
  if (nextWeek) {
    // The arrows only move the row; the day is what moves the times.
    const following = page.getByRole("button", { name: "Semana siguiente" });
    // After a conflict the row already shows the second week, and its arrow is off.
    if ((await following.getAttribute("aria-disabled")) !== "true") await following.click();
    const open = page.locator(OPEN_DAYS);
    await open.nth(Math.floor(Math.random() * (await open.count()))).click();
  }
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await expect(footerAction(page)).toHaveAttribute("aria-disabled", "false");
}

export async function toDetails(
  page: Page,
  { origin = "", name, ...when }: { origin?: string; name: string } & When,
) {
  await toSchedule(page, { origin });
  await pickTime(page, when);
  await footerAction(page).click();
  await expect(page.getByRole("heading", { name: "Sus datos" })).toBeVisible();
  await page.getByLabel("Nombre y apellido").fill(name);
  await page.getByLabel("Teléfono").fill(uniquePhone(Date.now()));
}

/**
 * Confirms and waits for "¡Listo, <name>!". Free slots are cached for 30 s, so a time an earlier test (or run) just
 * booked can still be offered: the page must recover from that conflict, and here it does it for real.
 */
export async function confirmBooking(page: Page, { name, ...when }: { name: string } & When) {
  const done = page.getByRole("heading", { name: `¡Listo, ${name.split(" ")[0]}!` });
  const conflict = page.getByText("Ese horario acaba de ocuparse.");
  await footerAction(page).click();
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(done.or(conflict)).toBeVisible();
    if (await done.isVisible()) return;
    await pickTime(page, when);
    await footerAction(page).click();
    await footerAction(page).click();
  }
  await expect(done).toBeVisible();
}
