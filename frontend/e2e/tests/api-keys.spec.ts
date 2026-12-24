import {
  fillNewKey,
  KEYS_OWNER,
  openKeys,
  revokeAll,
  servicesUrl,
  takeToken,
} from "./api-keys-helpers";
import { expect, test } from "./fixtures";
import { shot, signIn } from "./helpers";

test("una clave se crea, se usa sin cookies, se rota y se revoca", async ({
  page,
  playwright,
  baseURL,
}, testInfo) => {
  await signIn(page, KEYS_OWNER);
  const url = await servicesUrl(page);
  // Its own context: nothing of the panel session travels with the key.
  const program = await playwright.request.newContext({ baseURL });
  const call = async (token: string) =>
    (await program.get(url, { headers: { Authorization: `Bearer ${token}` } })).status();
  await revokeAll(page);

  await fillNewKey(page);
  await page.getByRole("button", { name: "Crear la clave" }).click();
  const first = await takeToken(page);
  expect(await call(first)).toBe(200);
  expect((await program.get(url)).status()).toBe(401);

  await openKeys(page);
  await expect(page.getByRole("row", { name: /Sitio web de la clínica.*hoy, / })).toBeVisible();

  await page.getByRole("button", { name: /^Rotar la clave/ }).click();
  await page.getByRole("button", { name: "Rotar la clave", exact: true }).click();
  const second = await takeToken(page);
  expect([await call(first), await call(second)]).toEqual([200, 200]);
  await expect(page.getByText("Se apaga en 7 días")).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear una clave" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await shot(page, testInfo, "claves-de-api-dos");

  await revokeAll(page);
  expect([await call(first), await call(second)]).toEqual([401, 401]);
  await program.dispose();
});
