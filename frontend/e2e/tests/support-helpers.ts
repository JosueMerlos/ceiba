import { expect, type Page } from "@playwright/test";
import { confirmBooking, toDetails } from "./booking-helpers";
import { BACKOFFICE_URL } from "./staff-helpers";

export const DEMO_ORGANIZATION = "Barbería El Güegüense";
export const REASON = "Prueba E2E: el negocio reporta que no ve sus citas.";

/** A customer of the demo business, made the way any customer arrives: by booking. */
export async function bookCustomer(page: Page, stamp: number) {
  const name = `Soporte ${stamp}`;
  await toDetails(page, { name });
  await confirmBooking(page, { name });
  return name;
}

export async function openOrganization(page: Page, name: string) {
  await page.goto(`${BACKOFFICE_URL}/organizaciones`);
  await page.getByRole("searchbox", { name: "Buscar organizaciones" }).fill(name);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(name) })).toBeVisible();
}

/** Asks for access from the organization's page and returns the tab that opens, with the code it redeemed. */
export async function enterSupport(page: Page, onDialog: () => Promise<void> = async () => {}) {
  await page.getByRole("button", { name: "Entrar como soporte" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motivo").fill(REASON);
  await onDialog();
  const redeem = page
    .context()
    .waitForEvent(
      "request",
      (request) => request.method() === "POST" && request.url().endsWith("/api/v1/support/session"),
    );
  const [tab] = await Promise.all([
    page.waitForEvent("popup"),
    dialog.getByRole("button", { name: "Entrar como soporte" }).click(),
  ]);
  const { handoff_token: token } = (await redeem).postDataJSON() as { handoff_token: string };
  await expect(tab.getByRole("region", { name: "Modo soporte" })).toBeVisible();
  return { tab, token };
}

export async function toCustomers(tab: Page) {
  await tab.getByRole("link", { name: "Clientes" }).first().click();
  await expect(tab.getByRole("heading", { level: 1, name: "Clientes" })).toBeVisible();
}
