import { expect, test } from "@playwright/test";
import { signUpOrganization } from "./organization-helpers";
import { shot } from "./helpers";
import { BACKOFFICE_URL, signInStaff } from "./staff-helpers";

// The operator's whole cycle over an organization of its own: a seeded one is never suspended.
test.describe.configure({ timeout: 120_000 });

test("alta guiada, módulos, suspender y reactivar", async ({ page, baseURL }, testInfo) => {
  await signInStaff(page);
  const organization = await signUpOrganization(page, Date.now());
  const publicPage = () =>
    page.request.get(`${baseURL}/api/public/v1/c/${organization.slug}`).then((r) => r.status());

  await page.getByRole("link", { name: "Ver la organización" }).click();
  const heading = page.getByRole("heading", { level: 1, name: new RegExp(organization.name) });
  await expect(heading).toContainText("Activa");

  const appointments = page.getByRole("switch", { name: /Módulo de/ });
  await expect(appointments).toBeChecked();
  await appointments.click();
  await expect(appointments).not.toBeChecked();
  await page.reload();
  await expect(appointments).not.toBeChecked();
  await appointments.click();
  await expect(appointments).toBeChecked();
  await expect.poll(publicPage).toBe(200);

  await page.getByRole("button", { name: "Suspender" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Motivo").fill("Prueba E2E de suspensión.");
  await dialog.getByRole("button", { name: /Suspender/ }).click();
  await expect(heading).toContainText("Suspendida");
  await expect(page.getByRole("button", { name: "Entrar como soporte" })).toBeDisabled();
  expect(await publicPage()).toBe(404);
  await shot(page, testInfo, "backoffice-organizacion-suspendida");

  await page.getByRole("button", { name: "Reactivar" }).click();
  await expect(heading).toContainText("Activa");
  await expect.poll(publicPage).toBe(200);

  await page.goto(`${BACKOFFICE_URL}/organizaciones`);
  await page.getByRole("searchbox", { name: "Buscar organizaciones" }).fill(organization.name);
  await expect(page.getByRole("link", { name: organization.name, exact: true })).toBeVisible();
});
