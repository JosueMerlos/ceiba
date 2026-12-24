import { expect, type Page } from "@playwright/test";
import { PASSWORD } from "./helpers";
import { totpCode } from "./staff-helpers";

/** Creates the account on an open invitation page; leaves whatever step comes next. */
export async function createAccount(page: Page) {
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("checkbox", { name: /aviso de privacidad/ }).check();
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();
}

/** The second factor an owner turns on, typing the code of the key on screen. */
export async function activateOwnerFactor(
  page: Page,
  onCodes: () => Promise<void> = async () => {},
) {
  const key = page.getByText("O escriba la clave:").locator("strong");
  await expect(key).toBeVisible();
  const secret = (await key.innerText()).replace(/\s/g, "");
  await page.getByLabel("2. Escriba el código de 6 dígitos").fill(totpCode(secret));
  await page.getByRole("button", { name: "Activar y entrar al panel" }).click();
  await page.getByRole("checkbox", { name: "Guardé mis códigos en un lugar seguro" }).click();
  await onCodes();
  await page.getByRole("button", { name: "Entrar al panel" }).click();
}
