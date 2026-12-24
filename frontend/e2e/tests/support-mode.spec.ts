import { expect, test } from "@playwright/test";
import { shot } from "./helpers";
import { signInStaff } from "./staff-helpers";
import {
  bookCustomer,
  DEMO_ORGANIZATION,
  enterSupport,
  openOrganization,
  toCustomers,
} from "./support-helpers";

// Support mode across the two origins, over the demo business: it only reads it.
test.describe.configure({ timeout: 150_000 });

test("solo lectura con datos enmascarados, y el acceso se corta al revocarlo o salir", async ({
  page,
  baseURL,
}, testInfo) => {
  const stamp = Date.now();
  const customer = await bookCustomer(page, stamp);
  await signInStaff(page);
  await openOrganization(page, DEMO_ORGANIZATION);
  const { tab, token } = await enterSupport(page);
  expect(new URL(tab.url()).hash).toBe("");

  await toCustomers(tab);
  const search = tab.getByRole("searchbox", { name: "Buscar por nombre" });
  await search.fill("8812");
  await expect(tab.getByText(/no se puede buscar por teléfono/)).toBeVisible();
  await search.fill(customer);
  await tab.getByRole("link", { name: customer }).click();
  await expect(tab.getByText("Las notas del cliente no se muestran")).toBeVisible();
  await expect(tab.locator('a[href^="tel:"]')).toHaveCount(0);
  const reveal = tab.getByRole("button", { name: "Mostrar teléfono" });
  await reveal.click();
  await expect(reveal).toHaveCount(0);
  await expect(tab.getByText(/\+505 \d{4} \d{4}/)).toBeVisible();
  await shot(tab, testInfo, "soporte-ficha");

  const reused = await page.context().newPage();
  await reused.goto(`${baseURL}/soporte#${token}`);
  await expect(reused.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await reused.close();

  await page.reload();
  // Earlier runs may have left grants open over the demo business: revoke every one of them.
  const revoke = page.getByRole("button", { name: /Revocar el acceso de/ });
  await expect(revoke.first()).toBeVisible();
  for (let open = await revoke.count(); open > 0; open--) {
    await revoke.first().click();
    await expect(revoke).toHaveCount(open - 1);
  }
  await tab.getByRole("link", { name: "Clientes" }).first().click();
  await expect(tab.getByRole("alertdialog", { name: "Su acceso de soporte venció" })).toBeVisible();
  await expect(tab.getByText(customer)).toHaveCount(0);
  await shot(tab, testInfo, "soporte-vencido");
  await tab.close();

  const second = await enterSupport(page);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("heading", { name: "Entrar a la plataforma" })).toBeVisible();
  await second.tab.reload();
  await expect(
    second.tab.getByRole("heading", { name: "Su acceso de soporte venció" }),
  ).toBeVisible();
});
