import { expect, type Page } from "@playwright/test";
import { BACKOFFICE_URL } from "./staff-helpers";

/** Signs up an organization of its own through the guided form and leaves the page on «Listo». */
export async function signUpOrganization(
  page: Page,
  stamp: number,
  onStep: (name: string) => Promise<void> = async () => {},
) {
  const organization = { name: `Clínica E2E ${stamp}`, slug: `e2e-${stamp}` };
  const next = () => page.getByRole("button", { name: "Siguiente" }).click();

  await page.goto(`${BACKOFFICE_URL}/organizaciones/nueva`);
  await page.getByLabel("Nombre de la organización").fill(organization.name);
  await onStep("alta-1-organizacion");
  await next();
  await page.getByLabel("Nombre de la empresa").fill(organization.name);
  await page.getByLabel("Enlace de reserva").fill(organization.slug);
  await expect(page.getByText("Disponible")).toBeVisible();
  await onStep("alta-2-empresa");
  await next();
  await page.getByLabel("Nombre de la sucursal").fill("Centro");
  await onStep("alta-3-sucursal");
  await next();
  await onStep("alta-4-revisar");
  await page.getByRole("button", { name: "Crear organización" }).click();
  await expect(
    page.getByRole("heading", { name: `${organization.name} ya está en Ceiba` }),
  ).toBeVisible();
  await onStep("alta-5-listo");
  return organization;
}
