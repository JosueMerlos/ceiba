// UI QA smoke for the sign-in and password reset screens, one capture per board at its width.
// The states the demo data cannot reach on demand (a lock, a breached password, fresh backup codes) answer from the test.
// It confirms nothing and changes no account.
import { expect, test, type Page, type Route, type TestInfo } from "@playwright/test";
import { horizontalOverflow, PASSWORD, shot } from "../tests/helpers";
import { passwordResetPath } from "../tests/mailpit-helpers";

const AUTH = "**/api/v1/auth";
const OWNER = "luis@salud-estilo.ceiba.test";
const ADMIN = "admin@salud-estilo.ceiba.test";
const CODES = ["7KQ2M-9MXD4", "P4TA8-3RJWC", "H8CNF-6VLE2", "Z2YBK-5GSU7"].flatMap((code) => [
  code.toLowerCase(),
  code.split("-").reverse().join("-").toLowerCase(),
]);

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
  // Colours change with a transition: a capture taken halfway shows one that does not exist.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  expect(await horizontalOverflow(page), name).toBeLessThanOrEqual(0);
  await shot(page, testInfo, name);
}

const problem = (route: Route, status: number, code: string, headers = {}) =>
  route.fulfill({
    status,
    contentType: "application/problem+json",
    headers,
    body: JSON.stringify({ type: `urn:ceiba:error:${code}`, title: code, status, code }),
  });

async function typePassword(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
}

for (const width of [1440, 390]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: width === 1440 ? 900 : 844 } });

    test("el ingreso, el código y el respaldo", async ({ page }, testInfo) => {
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-ingreso`);

      await typePassword(page, OWNER);
      await expect(page.getByRole("heading", { name: "Escriba su código" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-codigo`);
      await page.getByRole("button", { name: /código de respaldo/ }).click();
      await capture(page, testInfo, `p6-${width}-respaldo`);
    });

    test("la cuenta bloqueada", async ({ page }, testInfo) => {
      await page.route(`${AUTH}/login`, (route) =>
        problem(route, 429, "auth.locked", { "Retry-After": "300" }),
      );
      await typePassword(page, OWNER);
      await expect(page.getByText("Demasiados intentos.")).toBeVisible();
      await capture(page, testInfo, `p6-${width}-bloqueado`);
    });

    test("activar y guardar los códigos", async ({ page }, testInfo) => {
      await typePassword(page, ADMIN);
      await expect(page.getByRole("img", { name: /Código QR/ })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-activar`);

      await page.route(`${AUTH}/second-factor/enrollment/confirmation`, (route) =>
        route.fulfill({ json: { data: { csrf_token: "x" } } }),
      );
      await page.route(`${AUTH}/second-factor/enrollment`, (route) =>
        route.fulfill({
          json: {
            data: { enabled: false, qr_svg: "<svg/>", secret_key: "KZXW", backup_codes: CODES },
          },
        }),
      );
      await typePassword(page, ADMIN);
      await page.getByLabel("2. Escriba el código de 6 dígitos").fill("123456");
      await page.getByRole("button", { name: "Activar" }).click();
      await expect(page.getByRole("button", { name: "Entrar al panel" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-codigos`);
    });

    test("restablecer la contraseña", async ({ page }, testInfo) => {
      await page.route(`${AUTH}/password-resets`, (route) => route.fulfill({ status: 202 }));
      await page.goto("/restablecer/solicitar");
      await page.getByLabel("Correo electrónico").fill("ramiro@sonrisa.com.ni");
      await capture(page, testInfo, `p6-${width}-pedir`);
      await page.getByRole("button", { name: "Enviar el enlace" }).click();
      await expect(page.getByRole("heading", { name: "Revise su correo" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-enviado`);

      await page.route(`${AUTH}/password-resets/lookup`, (route) =>
        route.fulfill({ json: { data: { email: "ramiro@sonrisa.com.ni" } } }),
      );
      await page.goto("/restablecer#muestra");
      await page.getByLabel("Contraseña nueva").fill("sombra-de-ceiba");
      await capture(page, testInfo, `p6-${width}-nueva`);

      await page.route(`${AUTH}/password-resets/confirmation`, (route) =>
        problem(route, 422, "auth.password_breached"),
      );
      await page.getByRole("button", { name: "Guardar la contraseña" }).click();
      await expect(page.getByText(/filtraciones/)).toBeVisible();
      await capture(page, testInfo, `p6-${width}-filtrada`);

      await page.unroute(`${AUTH}/password-resets/confirmation`);
      await page.route(`${AUTH}/password-resets/confirmation`, (route) =>
        route.fulfill({ status: 204 }),
      );
      await page.getByLabel("Contraseña nueva").fill("sombra-de-ceiba-2");
      await page.getByRole("button", { name: "Guardar la contraseña" }).click();
      await expect(page.getByRole("heading", { name: "Su contraseña cambió" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-listo`);

      await page.goto("/restablecer");
      await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
      await capture(page, testInfo, `p6-${width}-vencido`);
    });
  });
}

test("el correo para restablecer", async ({ page }, testInfo) => {
  const mailpit = process.env.E2E_MAILPIT_URL ?? "http://localhost:8025";
  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto("/restablecer/solicitar");
  await page.getByLabel("Correo electrónico").fill(OWNER);
  await page.getByRole("button", { name: "Enviar el enlace" }).click();
  await passwordResetPath(page, OWNER);
  const found = await page.request.get(`${mailpit}/api/v1/search`, {
    params: { query: `to:${OWNER} subject:"Restablezca"` },
  });
  const [latest] = (await found.json()).messages as { ID: string }[];
  await page.goto(`${mailpit}/view/${latest!.ID}.html`);
  await capture(page, testInfo, "p6-640-correo");
});
