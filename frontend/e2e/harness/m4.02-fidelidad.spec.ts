import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { horizontalOverflow, shot, signIn } from "../tests/helpers";
import { invitationPath } from "../tests/mailpit-helpers";
import { signUpOrganization } from "../tests/organization-helpers";
import { signInStaff } from "../tests/staff-helpers";
import { DEMO_ORGANIZATION, enterSupport, openOrganization } from "../tests/support-helpers";

// The states of the P5 boards that the other smokes do not pass through.
test.describe.configure({ timeout: 180_000 });

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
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

for (const width of [1440, 390, 360]) {
  test(`el equipo demo a ${width} px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    await signIn(page, "luis@salud-estilo.ceiba.test");
    // On a phone the navigation is another one, so wait for the panel itself.
    await expect(page).not.toHaveURL(/login/);
    await expect(page.getByRole("navigation").first()).toBeVisible();
    await page.goto("/usuarios");
    await expect(page.getByRole("heading", { name: "Usuarios y roles" })).toBeVisible();
    await capture(page, testInfo, `f-${width}-equipo`);

    if (width === 1440) {
      await page.getByRole("button", { name: "Cambiar rol" }).first().click();
      await capture(page, testInfo, `f-${width}-cambiar-rol`);
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("button", { name: /Elena/ }).click();
      await capture(page, testInfo, `f-${width}-hoja-persona`);
      await page.keyboard.press("Escape");
    }

    await page.getByRole("button", { name: "Transferir la propiedad" }).click();
    const dialog = page.getByRole("dialog");
    if (await dialog.getByRole("combobox").isVisible()) {
      await dialog.getByRole("combobox").click();
      await page.getByRole("option", { name: /Elena/ }).click();
      await capture(page, testInfo, `f-${width}-transferir-elegida`);
    }
  });
}

test("una invitación revocada", async ({ page, browser }, testInfo) => {
  await signInStaff(page);
  const organization = await signUpOrganization(page, Date.now());
  const link = await invitationPath(page, organization.owner.email);
  await page.getByRole("link", { name: "Ver la organización" }).click();
  await page.getByRole("button", { name: "Revocar", exact: true }).click();
  await page.getByRole("button", { name: "Revocar invitación" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  for (const width of [1440, 390]) {
    const visitor = await (
      await browser.newContext({ viewport: { width, height: 844 } })
    ).newPage();
    await visitor.goto(link);
    await expect(
      visitor.getByRole("heading", { name: "Esta invitación ya no es válida" }),
    ).toBeVisible();
    await capture(visitor, testInfo, `f-${width}-invitacion-revocada`);
  }
});

test("un acceso de soporte que termina", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInStaff(page);
  await openOrganization(page, DEMO_ORGANIZATION);
  const { tab } = await enterSupport(page);
  await page.reload();
  await page.getByRole("button", { name: "Revocar" }).first().click();
  const confirm = page.getByRole("alertdialog");
  if (await confirm.isVisible()) await confirm.getByRole("button", { name: /Revocar/ }).click();
  await tab.getByRole("link", { name: "Clientes" }).first().click();
  await expect(tab.getByRole("alertdialog")).toBeVisible();
  await capture(tab, testInfo, "f-1440-soporte-terminado");
});
