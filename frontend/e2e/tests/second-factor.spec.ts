import { expect, test } from "./fixtures";
import { shot, signIn } from "./helpers";

// An administrator of the demo data who has not turned the second factor on. It is never confirmed here, so the run can
// be repeated: the confirmation is covered when an invited owner takes the organization.
test("una administradora sin 2FA llega a activarlo al entrar y no al panel", async ({
  page,
}, testInfo) => {
  await signIn(page, "admin@salud-estilo.ceiba.test");

  await expect(
    page.getByRole("heading", { name: "Proteja su cuenta con un segundo paso" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /Código QR/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toHaveCount(0);
  await shot(page, testInfo, "segundo-paso-activar");

  // Without the second step there is no session, whatever the address asked for.
  await page.goto("/agenda");
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("un dueño entra con el código y puede volver atrás", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico").fill("luis@salud-estilo.ceiba.test");
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill(process.env.E2E_PASSWORD ?? "ceiba-demo-2026");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.getByRole("heading", { name: "Escriba su código" })).toBeVisible();
  await shot(page, testInfo, "segundo-paso-codigo");
  await page.getByRole("button", { name: "Entrar con otra cuenta" }).click();
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});
