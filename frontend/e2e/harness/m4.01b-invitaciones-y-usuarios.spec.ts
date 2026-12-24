import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { horizontalOverflow, shot, signIn } from "../tests/helpers";
import { activateOwnerFactor, createAccount } from "../tests/invitation-helpers";
import { invitationPath } from "../tests/mailpit-helpers";
import { signUpOrganization } from "../tests/organization-helpers";
import { BACKOFFICE_URL, signInStaff } from "../tests/staff-helpers";
import { DEMO_ORGANIZATION, enterSupport, openOrganization } from "../tests/support-helpers";

// UI QA smoke against the P5 boards: inviting and accepting, and the team screen, on a computer and on a phone.
test.describe.configure({ timeout: 180_000 });

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/^Cargando/)).toHaveCount(0);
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

for (const [size, viewport] of [
  ["1440", { width: 1440, height: 900 }],
  ["390", { width: 390, height: 844 }],
] as const) {
  test(`dueño invitado, su equipo y la transferencia a ${size} px`, async ({
    page,
    browser,
  }, testInfo) => {
    const open = async () => (await browser.newContext({ viewport })).newPage();
    const stamp = Date.now();
    await page.setViewportSize(viewport);
    await signInStaff(page);
    const organization = await signUpOrganization(page, stamp, (name) =>
      capture(page, testInfo, `${size}-1-${name}`),
    );
    await page.getByRole("link", { name: "Ver la organización" }).click();
    await expect(page.getByText("Invitación pendiente")).toBeVisible();
    await capture(page, testInfo, `${size}-2-organizacion-invitada`);
    await page.getByRole("button", { name: "Revocar", exact: true }).click();
    await capture(page, testInfo, `${size}-3-revocar-dueno`);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.goto(`${BACKOFFICE_URL}/organizaciones?estado=sin-aceptar`);
    await expect(page.getByRole("link", { name: organization.name, exact: true })).toBeVisible();
    await capture(page, testInfo, `${size}-4-filtro-sin-aceptar`);

    const owner = await open();
    await owner.goto(await invitationPath(page, organization.owner.email));
    await expect(owner.getByRole("heading", { level: 1 })).toContainText(organization.name);
    await capture(owner, testInfo, `${size}-5-invitacion`);
    await owner.getByRole("button", { name: "aviso de privacidad de Ceiba" }).click();
    await capture(owner, testInfo, `${size}-6-aviso`);
    await owner.keyboard.press("Escape");
    await createAccount(owner);
    await expect(owner.getByText("O escriba la clave:")).toBeVisible();
    await capture(owner, testInfo, `${size}-7-segundo-paso`);
    await activateOwnerFactor(owner, () => capture(owner, testInfo, `${size}-7b-codigos`));
    await expect(owner).not.toHaveURL(/invitacion/);

    const phone = size === "390";
    await owner.goto("/usuarios");
    await owner.getByRole("button", { name: phone ? "Invitar" : "Invitar a alguien" }).click();
    const dialog = owner.getByRole("dialog");
    const email = `admin-${stamp}@e2e.test`;
    await dialog.getByLabel("Nombre").fill("Administradora E2E");
    await dialog.getByLabel("Correo electrónico").fill(email);
    await dialog.getByRole("radio", { name: /^Administrador de la organización/ }).click();
    await capture(owner, testInfo, `${size}-8-invitar`);
    await dialog.getByRole("button", { name: "Enviar invitación" }).click();
    await expect(dialog).toBeHidden();
    await owner
      .getByRole("tab", { name: phone ? "Invitaciones (1)" : /Invitaciones pendientes/ })
      .click();
    const pending = phone
      ? owner.getByRole("button", { name: new RegExp(email) })
      : owner.getByRole("row", { name: new RegExp(email) });
    await expect(pending).toBeVisible();
    await capture(owner, testInfo, `${size}-9-equipo-con-pendiente`);
    if (phone) {
      await pending.click();
      await capture(owner, testInfo, `${size}-9b-hoja-invitacion`);
      await owner.keyboard.press("Escape");
    }

    const admin = await open();
    await admin.goto(await invitationPath(page, email));
    await createAccount(admin);
    // An administrator turns the second factor on before joining, like an owner.
    await activateOwnerFactor(admin);
    await expect(admin).not.toHaveURL(/invitacion/);

    await owner.reload();
    const openSheet = async () => {
      if (phone) await owner.getByRole("button", { name: /Administradora E2E/ }).click();
    };
    await openSheet();
    if (phone) await capture(owner, testInfo, `${size}-9c-hoja-persona`);
    await owner.getByRole("button", { name: "Cambiar rol" }).click();
    await capture(owner, testInfo, `${size}-10-cambiar-rol`);
    await owner.keyboard.press("Escape");
    await openSheet();
    await owner.getByRole("button", { name: "Quitar acceso" }).click();
    await capture(owner, testInfo, `${size}-11-quitar-acceso`);
    await owner.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
    await owner.getByRole("button", { name: "Transferir la propiedad" }).click();
    await capture(owner, testInfo, `${size}-12-transferir`);
  });
}

test("el dueño demo ve su equipo y la página de un enlace que no existe", async ({
  page,
}, testInfo) => {
  await signIn(page, "luis@salud-estilo.ceiba.test");
  await expect(page.getByRole("link", { name: "Usuarios" })).toBeVisible();
  await page.goto("/usuarios");
  await expect(page.getByRole("heading", { name: "Usuarios y roles" })).toBeVisible();
  await capture(page, testInfo, "1440-13-equipo-demo");

  await page.goto("/invitacion/01a2a720-190b-7bf6-bf7a-b890f2aaeda1.no-existe");
  await expect(page.getByRole("heading", { name: "No encontramos esa invitación" })).toBeVisible();
  await capture(page, testInfo, "1440-14-enlace-inexistente");
});

test("en soporte el equipo se ve enmascarado y sin acciones", async ({ page }, testInfo) => {
  await signInStaff(page);
  await openOrganization(page, DEMO_ORGANIZATION);
  const { tab } = await enterSupport(page);
  await tab.getByRole("link", { name: "Usuarios" }).first().click();
  await expect(tab.getByRole("heading", { name: "Usuarios y roles" })).toBeVisible();
  await expect(tab.getByText("Recepción", { exact: true }).first()).toBeVisible();
  await expect(tab.getByRole("table").first()).toContainText("•");
  await expect(tab.getByRole("table").first()).not.toContainText("recepcion@");
  for (const name of [/Invitar/, /Cambiar rol/, /Quitar acceso/, /Transferir/, /Mostrar/]) {
    await expect(tab.getByRole("button", { name })).toHaveCount(0);
  }
  await capture(tab, testInfo, "1440-15-soporte-usuarios");
});
