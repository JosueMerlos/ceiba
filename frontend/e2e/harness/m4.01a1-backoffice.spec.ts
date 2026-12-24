import { expect, test, type Page } from "@playwright/test";
import { horizontalOverflow, shot, watch } from "../tests/helpers";
import { BACKOFFICE_URL, signInStaff, submitStaffPassword } from "../tests/staff-helpers";

// UI QA smoke of the back-office against its boards, at 1440 px and on a narrow screen. The activation is answered by the
// test: enrolling for real would replace the development operator's secret and backup codes.
const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const CODES = Array.from({ length: 8 }, (_, n) => `ABCDE-FGH2${n + 2}`);
// What the API generates for the example secret below (Identity::Totp#qr_svg), so the capture shows its real density.
const QR =
  '<?xml version="1.0" standalone="yes"?><svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:ev="http://www.w3.org/2001/xml-events" viewBox="0 0 495 495" shape-rendering="crispEdges"><path d="M0 0h7v7h-7zM8 0h1v1h-1zM10 0h4v1h2v-1h1v1h-1v1h-1v1h-1v1h-1v-3h-3zM20 0h1v1h1v1h1v-1h2v1h-1v2h1v1h1v-2h-1v-1h1v-2h1v1h1v2h-1v-1h-1v1h1v1h1v-1h1v-1h1v2h1v-3h-1v-1h3v1h1v2h-1v-1h-1v2h3v-3h1v-1h1v1h-1v2h1v2h-4v2h-1v-1h-1v-1h-1v1h-1v-2h-1v1h-2v1h-1v3h1v-1h1v-1h-1v-1h1v1h1v-1h1v1h-1v2h-1v1h1v-1h4v-1h3v-1h-1v-1h1v1h1v-1h1v2h-1v1h1v-1h5v2h-1v-1h-1v1h-1v1h-3v-1h-1v-1h-3v1h-3v1h-1v3h1v-1h1v-1h-1v-1h1v1h1v-1h1v-1h2v1h-1v2h1v2h2v1h-1v1h-1v-1h-1v1h1v2h1v-1h1v-1h1v1h1v-1h1v3h3v1h2v2h-1v-1h-1v1h-1v1h1v1h-2v1h-2v-1h-4v1h-1v2h2v1h-1v1h-2v-1h-1v1h1v1h1v1h1v-1h1v-1h1v1h-1v1h-1v2h-1v-1h-1v-1h-1v-1h-1v2h1v1h2v1h2v-2h1v-2h1v-2h1v-1h3v-1h1v2h1v1h-2v-1h-1v1h-2v1h-1v3h1v-3h2v-1h1v2h1v1h1v-3h1v4h-3v-1h-1v1h-2v1h1v1h1v-2h1v4h1v-1h1v-2h1v1h1v1h-2v1h-1v1h-1v3h3v1h-4v-1h-1v1h-1v2h-2v-2h1v-2h-2v-1h-1v-1h-1v-1h-1v-1h-1v1h1v1h1v2h1v2h1v2h-1v-1h-1v1h-4v-2h-1v-1h-1v1h-2v1h1v1h-3v-1h-1v1h-2v-1h-1v1h-3v-1h-1v-1h-1v-1h-2v-1h1v-1h1v-1h-2v-1h-1v1h-1v-1h-1v1h-1v-2h-2v-1h2v1h1v-5h1v1h2v-1h-1v-1h-3v1h-1v-1h-2v-2h-1v-1h1v-1h-2v-2h-2v1h-1v-5h2v-1h-2v-2h2v-1h1v-1h-1v-2h-2v-2h1v-1h1v1h1v-2h1v-2h1v1h1v-1h2v-5h2v-1h-1v-1h1v1h2v1h-1v5h1v-2h1v2h-1v2h-4v1h-4v2h1v-1h4v2h-2v-1h-2v1h-1v1h-1v1h1v-1h2v-1h1v1h-1v1h3v1h3v-1h-2v-1h-1v-1h2v1h1v1h1v-1h3v-1h2v1h1v-2h-2v-2h2v-1h-1v-1h-1v-2h-1v-2h2v1h-1v1h1v-1h1v-1h1zM38 0h7v7h-7zM1 1v5h5v-5zM18 1h1v1h-1zM39 1v5h5v-5zM2 2h3v3h-3zM16 2h2v2h-3v-1h1zM40 2h3v3h-3zM22 3v1h1v-1zM12 4h1v1h-1zM9 5v3h1v-3zM14 5h1v4h-2v-1h1zM21 5v3h3v-3zM19 6v1h1v-1zM22 6h1v1h-1zM30 6h1v1h-1zM29 7h1v1h-1zM0 8h1v2h-1zM18 8v1h1v-1zM44 8h1v1h-1zM6 9v1h1v-1zM15 9h1v1h-1zM21 9v1h-1v1h-1v2h1v-1h1v-1h2v-1h-1v-1zM23 9v1h1v-1zM37 9v1h1v-1zM12 10h2v1h-2zM24 10v1h-1v3h-1v1h-1v-1h-1v2h1v1h-1v1h-1v-1h-2v-1h-1v4h1v-1h3v-1h1v-1h2v3h2v-1h2v-1h-1v-1h-2v-1h-1v-1h1v1h3v-1h-1v-2h-1v1h-1v-2h1v-1h1v-1zM40 10h1v1h-1zM43 10h1v1h1v1h-2zM11 11h1v1h1v1h-2zM15 11h1v2h-2v-1h1zM26 11v2h1v-2zM34 11h2v1h-2zM37 12h2v2h1v-1h3v1h-1v1h-3v1h-2v-1h1v-2h-1zM35 13h2v1h-2zM32 14v1h1v-1zM43 14h1v1h1v2h-2zM29 15v1h-1v1h1v-1h1v-1zM13 16v2h-1v1h-3v-1h-1v1h-6v1h1v1h-1v3h2v-2h-1v-1h1v-1h6v2h-1v1h1v1h-1v1h-3v1h-1v1h1v-1h2v2h-1v-1h-1v1h1v1h-1v1h1v-1h1v-1h1v1h1v-1h2v1h-2v1h1v1h1v-1h1v-1h1v-1h-1v-1h-4v-1h5v-1h-1v-1h-1v-2h-1v-2h1v-1h2v-2h1v-1zM30 16v1h2v-1zM4 17v1h1v-1zM6 17v1h1v-1zM42 17h1v1h1v1h-2zM30 18v2h-1v-1h-1v2h-1v-1h-2v2h1v-1h1v2h-1v1h-1v1h-1v1h-2v-1h-3v1h-1v1h1v1h1v-1h2v2h-2v2h1v-1h1v-1h1v1h1v-2h1v-3h1v-1h1v-1h1v-1h1v-1h1v-1h1v-2zM32 18v1h1v-1zM40 18h1v1h-1zM20 19v1h-1v1h-5v-1h-2v1h1v2h1v-1h1v1h1v-1h2v1h-2v2h-1v1h1v1h-1v2h-1v1h-1v1h-1v1h3v-2h2v-1h-1v-2h1v-2h1v-1h2v-1h-1v-2h1v-1h2v-1zM44 19h1v1h-1zM33 20v1h-1v1h-1v1h-1v2h1v1h-2v-3h-1v6h-1v-1h-2v2h1v-1h1v2h-1v1h-1v-1h-4v1h-2v-1h-1v-1h-1v2h-1v1h1v-1h1v1h-1v1h1v-1h2v1h-2v1h1v1h3v-1h-1v-3h1v2h1v-2h2v1h-1v1h-1v2h3v1h-1v3h1v1h1v-2h-1v-2h1v-1h1v2h1v-1h1v-2h-1v-4h-1v-1h1v-1h1v-2h1v-1h1v-2h3v-1h1v-1h-1v-1h-1v-1zM35 20v1h1v-1zM5 21v3h3v-3zM21 21v3h3v-3zM33 21h1v2h-1zM37 21v3h3v-3zM6 22h1v1h-1zM22 22h1v1h-1zM38 22h1v1h-1zM44 23h1v2h-1v2h-1v-1h-1v-1h1v-1h1zM11 24h1v1h-1zM1 26h1v1h-1zM35 26h1v1h-1zM37 26h1v1h-1zM2 27h1v1h-1zM36 27h1v1h-1zM1 28h1v1h-1zM17 28v1h1v-1zM44 28h1v1h-1zM0 29h1v1h-1zM3 29h1v2h-1v1h1v-1h1v1h-1v1h-2v1h-2v-3h2v-1h1zM18 29v1h1v-1zM5 32h2v1h-1v1h-1v3h-2v-1h-2v-1h3v-2h1zM26 32h1v1h1v2h-1v-1h-1zM12 33v1h-1v2h-1v1h2v-3h2v-1zM6 34h1v1h-1zM16 35v2h-2v-1h-1v2h2v1h1v1h1v-2h-1v-1h1v1h1v-2h-1v-1zM35 35v1h-1v1h-1v1h1v1h1v-1h1v-2h1v-1zM0 36h1v1h-1zM21 37v3h3v-3zM37 37v3h3v-3zM0 38h7v7h-7zM22 38h1v1h-1zM38 38h1v1h-1zM43 38h1v1h1v1h-2zM1 39v5h5v-5zM9 39h1v2h-2v-1h1zM28 39v3h1v-2h1v1h1v-2zM2 40h3v3h-3zM14 40v1h1v-1zM16 41v3h2v-1h4v-1h2v-1h-6v1h-1v-1zM29 42v1h1v1h2v-1h-1v-1zM32 42v1h1v-1zM10 43h1v1h1v-1h1v1h-1v1h-2zM8 44h1v1h-1zM27 44h1v1h-1zM44 44h1v1h-1z" fill="#000" transform="translate(0,0) scale(11)"/></svg>';

async function answerActivation(page: Page) {
  const pending = { step: "enroll", csrf_token: "x", expires_at: "2030-01-01T00:00:00Z" };
  await page.route("**/api/v1/platform/auth/login", (route) =>
    route.fulfill({ json: { data: pending } }),
  );
  await page.route("**/api/v1/platform/auth/mfa/enrollment", (route) =>
    route.fulfill({
      json: { data: { qr_svg: QR, secret_key: "JBSWY3DPEHPK3PXP", backup_codes: CODES } },
    }),
  );
}

async function capture(page: Page, testInfo: Parameters<typeof shot>[1], name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page), name).toBeLessThanOrEqual(0);
  await shot(page, testInfo, name);
}

test.describe.configure({ mode: "serial", timeout: 90_000 });

for (const size of SIZES) {
  test(`${size.width}: ingreso, código y código de respaldo`, async ({ page }, testInfo) => {
    const problems = watch(page);
    await page.setViewportSize(size);
    await page.goto(`${BACKOFFICE_URL}/login`);
    await expect(page.getByRole("heading", { name: "Entrar a la plataforma" })).toBeVisible();
    await capture(page, testInfo, `${size.width}-1-ingreso`);

    await submitStaffPassword(page);
    await expect(page.getByRole("heading", { name: "Escriba su código" })).toBeVisible();
    await page.keyboard.type("48291");
    await capture(page, testInfo, `${size.width}-2-codigo`);

    await page.getByRole("button", { name: /usar un código de respaldo/ }).click();
    await expect(page.getByRole("heading", { name: "Use un código de respaldo" })).toBeVisible();
    await capture(page, testInfo, `${size.width}-3-respaldo`);
    expect(problems).toEqual([]);
  });

  test(`${size.width}: activación en el primer ingreso`, async ({ page }, testInfo) => {
    const problems = watch(page);
    await page.setViewportSize(size);
    await answerActivation(page);
    await submitStaffPassword(page);
    await expect(
      page.getByRole("heading", { name: "Active la verificación en dos pasos" }),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /Código QR/ })).toBeVisible();
    await capture(page, testInfo, `${size.width}-4-activar`);
    expect(problems).toEqual([]);
  });

  test(`${size.width}: portada, trabajos en cola y funciones activas`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(size);
    await signInStaff(page);
    const problems = watch(page);
    await capture(page, testInfo, `${size.width}-5-portada`);

    for (const [path, name] of [
      ["/sidekiq", "6-sidekiq"],
      ["/flipper/features", "7-flipper"],
    ]) {
      await page.goto(`${BACKOFFICE_URL}${path}`);
      await page.waitForLoadState("networkidle");
      await shot(page, testInfo, `${size.width}-${name}`);
    }
    expect(problems).toEqual([]);
  });
}
