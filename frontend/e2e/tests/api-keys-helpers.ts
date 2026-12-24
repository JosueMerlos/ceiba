import { expect, type Page } from "@playwright/test";

export const KEYS_OWNER = "luis@salud-estilo.ceiba.test";
const NAME = "Sitio web de la clínica";

/** The services of the first company of the organization: a route a key with read:appointments may call. */
export async function servicesUrl(page: Page) {
  const first = async (url: string) => {
    const response = await page.request.get(url);
    expect(response.status(), url).toBe(200);
    return ((await response.json()) as { data: { id: string }[] }).data[0]!.id;
  };
  const organization = await first("/api/v1/organizations");
  const company = await first(`/api/v1/organizations/${organization}/companies`);
  return `/api/v1/organizations/${organization}/companies/${company}/appointments/services`;
}

export async function openKeys(page: Page) {
  await page.goto("/claves-de-api");
  await expect(page.getByRole("heading", { name: "Claves de API", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
}

/** The limit is per organization: every run starts and ends without keys. */
export async function revokeAll(page: Page) {
  await openKeys(page);
  const revoke = page.getByRole("button", { name: /^Revocar la clave/ });
  for (let left = await revoke.count(); left > 0; left -= 1) {
    await revoke.first().click();
    await page.getByRole("button", { name: "Revocar la clave", exact: true }).click();
    await expect(revoke).toHaveCount(left - 1);
  }
  await expect(page.getByRole("heading", { name: "Todavía no hay claves" })).toBeVisible();
}

export async function fillNewKey(page: Page) {
  await page.getByRole("button", { name: "Crear una clave" }).click();
  await page.getByRole("textbox", { name: "Nombre" }).fill(NAME);
}

/** The token on screen, once; `before` runs while it is still there. */
export async function takeToken(page: Page, before?: () => Promise<void>) {
  const dialog = page.getByRole("dialog", { name: "Copie su clave ahora" });
  await expect(dialog).toBeVisible();
  const token = (await dialog.locator("code").innerText()).trim();
  expect(token).toMatch(/^cb_(live|test)_[A-Za-z0-9]{32}$/);
  await before?.();
  await dialog.getByRole("checkbox", { name: /Ya guardé la clave/ }).click();
  await dialog.getByRole("button", { name: "Listo" }).click();
  await expect(dialog).toHaveCount(0);
  return token;
}
