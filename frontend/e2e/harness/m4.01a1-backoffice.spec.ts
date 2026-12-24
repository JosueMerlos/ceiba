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
const QR =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><path d="M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0zM9 9h3v3H9z"/></svg>';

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
