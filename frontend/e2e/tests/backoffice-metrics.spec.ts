import { expect, test } from "./fixtures";
import { shot } from "./helpers";
import { signUpOrganization } from "./organization-helpers";
import { BACKOFFICE_URL, signInStaff } from "./staff-helpers";

// The declared figure from signup to its removal, over an organization of its own. A new one has no complete week,
// so the figures themselves are covered by the request specs.
test.describe.configure({ timeout: 120_000 });

test("ausencias antes de Ceiba: en el alta, en sus métricas y al cambiarlas", async ({
  page,
}, testInfo) => {
  await signInStaff(page);
  const organization = await signUpOrganization(page, Date.now(), async (step) => {
    if (step === "alta-1-organizacion")
      await page.getByLabel("Ausencias antes de Ceiba (opcional)").fill("18");
    if (step === "alta-5-revisar")
      await expect(page.getByText("Ausencias antes de Ceiba: 18 %")).toBeVisible();
  });

  await page.getByRole("link", { name: "Ver la organización" }).click();
  await page.getByRole("link", { name: "Ver métricas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: organization.name })).toBeVisible();
  await expect(page.getByText("Todavía no hay una semana completa que mostrar")).toBeVisible();
  const absences = page.getByRole("region", { name: "Ausencias" });
  await expect(absences.getByText("18 %", { exact: true })).toBeVisible();

  const dialog = page.getByRole("alertdialog");
  await absences.getByRole("button", { name: "Cambiar" }).click();
  await dialog.getByRole("spinbutton").fill("20");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(absences.getByText("20 %", { exact: true })).toBeVisible();

  await absences.getByRole("button", { name: "Cambiar" }).click();
  await dialog.getByRole("button", { name: "Quitar el dato" }).click();
  await expect(absences.getByText("Falta el dato de antes de Ceiba")).toBeVisible();
  await shot(page, testInfo, "backoffice-metricas-sin-dato");

  await page.getByRole("link", { name: "Métricas", exact: true }).first().click();
  await expect(page).toHaveURL(`${BACKOFFICE_URL}/metricas`);
  await expect(page.getByRole("heading", { level: 1, name: "Métricas" })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Periodo" }).getByText("8 semanas").click();
  await expect(page).toHaveURL(`${BACKOFFICE_URL}/metricas?periodo=8`);
});
