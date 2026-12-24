// UI QA smoke for the panel's Content-Security-Policy:
//   1. against the development server (the proxy's enforced policy): the listener really catches a violation, in a
//      second context too, so that a green run means something;
//   2. the PRODUCTION build served with the enforced policy: sign in, move around, open dialogs and menus, and preview an
//      image from a chosen file, without a single violation.
// It only reads. Build first: docker compose exec -w /app/frontend panel pnpm --filter @ceiba/panel build
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { PASSWORD, shot, solidPng } from "../tests/helpers";
import { expect, takeViolations, test, type Page } from "../tests/fixtures";
import { PANEL_CSP, PANEL_DIST, serveProductionBuild } from "./production-build";

async function injectInlineScript(page: Page) {
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.__injected = true";
    document.body.append(script);
  });
  await expect.poll(() => page.evaluate(() => "__injected" in window)).toBe(false);
}

test.describe("desarrollo", () => {
  test("un script en línea inyectado queda bloqueado y el detector lo ve", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");

    await injectInlineScript(page);

    await expect.poll(() => takeViolations().join()).toContain("script-src");
    await context.close();
  });
});

test.describe("build de producción", () => {
  let server: Server;
  let origin: string;

  test.beforeAll(async () => {
    expect(existsSync(join(PANEL_DIST, "index.html")), "falta el build del panel").toBe(true);
    server = await serveProductionBuild({ dist: PANEL_DIST, base: /^\//, csp: PANEL_CSP });
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  test.afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
  test.use({ viewport: { width: 1440, height: 900 } });

  test("el panel se recorre sin violaciones y bloquea lo inyectado", async ({ page }, testInfo) => {
    await page.goto(`${origin}/`);
    await page.getByLabel("Correo electrónico").fill("marta@salud-estilo.ceiba.test");
    await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    const navigation = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(navigation).toBeVisible();

    for (const [index, link] of (await navigation.getByRole("link").all()).entries()) {
      await link.click();
      await page.waitForLoadState("networkidle");
      await shot(page, testInfo, `m4.02-csp-${index}`);
    }

    await navigation.getByRole("link", { name: "Usuarios" }).click();
    await page.getByRole("button", { name: "Invitar" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");

    // The preview of a chosen file is a blob: URL. Nothing is saved.
    await navigation.getByRole("link", { name: "Marca" }).click();
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: "logo.png",
        mimeType: "image/png",
        buffer: solidPng(512, 512, [29, 108, 78]),
      });
    const preview = page.locator('img[src^="blob:"]').first();
    await expect(preview).toBeVisible();
    await expect
      .poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await shot(page, testInfo, "m4.02-csp-marca-vista-previa");
    expect(takeViolations()).toEqual([]);

    await injectInlineScript(page);
    await expect.poll(() => takeViolations().join()).toContain("script-src");
  });

  test("el segundo paso, con el QR del servidor, tampoco viola la política", async ({
    page,
  }, testInfo) => {
    await page.goto(`${origin}/`);
    await page.getByLabel("Correo electrónico").fill("admin@salud-estilo.ceiba.test");
    await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    const qr = page.getByRole("img", { name: /Código QR/ });
    await expect(qr).toBeVisible();
    await expect
      .poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await shot(page, testInfo, "m4.02-csp-segundo-paso");
    expect(takeViolations()).toEqual([]);
  });
});
