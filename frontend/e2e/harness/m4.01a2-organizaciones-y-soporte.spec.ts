import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { horizontalOverflow, shot, watch } from "../tests/helpers";
import { signUpOrganization } from "../tests/organization-helpers";
import { BACKOFFICE_URL, signInStaff } from "../tests/staff-helpers";
import {
  DEMO_ORGANIZATION,
  enterSupport,
  openOrganization,
  toCustomers,
} from "../tests/support-helpers";

// UI QA smoke against the P5 boards at 1440 px: every screen of the operator's cycle and of support mode.
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
  await expect(page.locator('[data-slot="context-skeleton"]')).toHaveCount(0);
  // Dialogs fade in: capture them settled.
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

test("lista, alta, organización, suspender y soporte", async ({ page }, testInfo) => {
  await signInStaff(page);
  const problems = watch(page);
  await expect(page.getByRole("link", { name: DEMO_ORGANIZATION, exact: true })).toBeVisible();
  await capture(page, testInfo, "1-organizaciones");

  const organization = await signUpOrganization(page, Date.now(), (name) =>
    capture(page, testInfo, `2-${name}`),
  );
  await page.getByRole("link", { name: "Ver la organización" }).click();
  await expect(page.getByRole("switch", { name: /Módulo de/ })).toBeVisible();
  await capture(page, testInfo, "3-organizacion");

  await page.getByRole("button", { name: "Suspender" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await capture(page, testInfo, "4-suspender");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();

  await openOrganization(page, DEMO_ORGANIZATION);
  const { tab } = await enterSupport(page, () => capture(page, testInfo, "5-pedir-soporte"));
  const tabProblems = watch(tab);
  await capture(tab, testInfo, "6-soporte-activo");
  await toCustomers(tab);
  await capture(tab, testInfo, "7-soporte-clientes");

  await tab.getByRole("button", { name: "Salir del modo soporte" }).click();
  await expect(tab).toHaveURL(new RegExp(`^${BACKOFFICE_URL}/organizaciones/`));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Accesos de soporte" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Operador Demo/ }).first()).toBeVisible();
  await capture(page, testInfo, "8-historial");

  expect(organization.slug).toContain("e2e-");
  expect([...problems, ...tabProblems]).toEqual([]);
});
