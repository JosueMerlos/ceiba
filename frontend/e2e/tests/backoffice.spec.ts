import { expect, test } from "@playwright/test";
import { shot, signIn } from "./helpers";
import { BACKOFFICE_URL, signInStaff } from "./staff-helpers";

const TOOL_PATHS = ["/sidekiq", "/flipper/features"];

test.describe.configure({ mode: "serial", timeout: 90_000 });

test("el operador entra con dos pasos, ve los trabajos en cola y las funciones, y al salir los pierde", async ({
  page,
}, testInfo) => {
  await signInStaff(page);
  await shot(page, testInfo, "backoffice-portada");

  const navigation = page.getByRole("navigation", { name: "Secciones de la plataforma" });
  await navigation.getByRole("link", { name: "Trabajos en cola" }).click();
  await expect(page).toHaveURL(`${BACKOFFICE_URL}/sidekiq`);
  await expect(page.locator("body")).toContainText("Sidekiq");
  await shot(page, testInfo, "backoffice-sidekiq");

  await page.goto(BACKOFFICE_URL);
  await navigation.getByRole("link", { name: "Funciones activas" }).click();
  await expect(page).toHaveURL(/\/flipper\/features$/);
  await expect(page.locator("body")).toContainText("Features");
  await shot(page, testInfo, "backoffice-flipper");

  await page.goto(BACKOFFICE_URL);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByRole("heading", { name: "Entrar a la plataforma" })).toBeVisible();
  for (const path of TOOL_PATHS) {
    expect((await page.goto(`${BACKOFFICE_URL}${path}`))?.status()).toBe(404);
  }
});

test("un usuario del panel con sesión no llega a Sidekiq ni a Flipper en ningún host", async ({
  page,
  baseURL,
}) => {
  await signIn(page, "rosa@barberia-guegu.ceiba.test");
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();

  for (const origin of [baseURL!, BACKOFFICE_URL]) {
    for (const path of TOOL_PATHS) {
      expect((await page.request.get(`${origin}${path}`)).status(), `${origin}${path}`).toBe(404);
    }
  }
});
