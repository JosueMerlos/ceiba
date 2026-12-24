import { expect, test } from "./fixtures";
import { activateOwnerFactor, createAccount } from "./invitation-helpers";
import { invitationPath, passwordResetPath } from "./mailpit-helpers";
import { signUpOrganization } from "./organization-helpers";
import { signInStaff } from "./staff-helpers";

test.describe.configure({ timeout: 180_000 });

test("el alta invita al dueño, el dueño entra con 2FA e invita a recepción", async ({
  page,
  browser,
}) => {
  const stamp = Date.now();
  await signInStaff(page);
  const organization = await signUpOrganization(page, stamp);

  const owner = await (await browser.newContext()).newPage();
  const ownerLink = await invitationPath(page, organization.owner.email);
  await owner.goto(ownerLink);
  await expect(owner.getByRole("heading", { level: 1 })).toContainText(organization.name);
  await createAccount(owner);
  await activateOwnerFactor(owner);
  await expect(owner.getByRole("link", { name: "Usuarios" })).toBeVisible();

  await owner.getByRole("link", { name: "Usuarios" }).click();
  await owner.getByRole("button", { name: "Invitar a alguien" }).click();
  const dialog = owner.getByRole("dialog");
  const email = `recepcion-${stamp}@e2e.test`;
  await dialog.getByLabel("Nombre").fill("Recepción E2E");
  await dialog.getByLabel("Correo electrónico").fill(email);
  await dialog.getByRole("radio", { name: /^Recepción/ }).click();
  await dialog.getByRole("button", { name: "Enviar invitación" }).click();
  const invitations = owner.getByRole("tab", { name: /Invitaciones pendientes/ });
  await invitations.click();
  await expect(owner.getByRole("row", { name: new RegExp(email) })).toContainText("Vence en");

  const receptionist = await (await browser.newContext()).newPage();
  await receptionist.goto(await invitationPath(page, email));
  await createAccount(receptionist);
  await expect(receptionist).not.toHaveURL(/invitacion/);
  await expect(receptionist.getByRole("navigation").first()).toBeVisible();
  await expect(receptionist.getByRole("link", { name: "Usuarios" })).toHaveCount(0);

  await owner.reload();
  await expect(owner.getByRole("row", { name: new RegExp(email) })).toContainText("Recepción");
  await invitations.click();
  await expect(owner.getByText("No hay invitaciones pendientes.")).toBeVisible();

  await owner.goto(ownerLink);
  await expect(owner.getByRole("heading", { name: "Esta invitación ya se usó" })).toBeVisible();

  // The new receptionist forgets the password: the account is this run's own, so changing it disturbs nobody.
  const forgetful = await (await browser.newContext()).newPage();
  await forgetful.goto("/login");
  await forgetful.getByRole("link", { name: "¿Olvidó su contraseña?" }).click();
  await expect(
    forgetful.getByRole("heading", { name: "Restablezca su contraseña" }),
  ).toBeVisible();
  await forgetful.getByLabel("Correo electrónico").fill(email);
  await forgetful.getByRole("button", { name: "Enviar el enlace" }).click();
  await expect(forgetful.getByRole("heading", { name: "Revise su correo" })).toBeVisible();

  const resetLink = await passwordResetPath(page, email);
  await forgetful.goto(resetLink);
  await expect(forgetful.getByText(email)).toBeVisible();
  await expect(forgetful).toHaveURL(/\/restablecer$/);
  await forgetful.getByLabel("Contraseña nueva").fill("sombra-de-ceiba-e2e");
  await forgetful.getByRole("button", { name: "Guardar la contraseña" }).click();
  await expect(forgetful.getByRole("heading", { name: "Su contraseña cambió" })).toBeVisible();

  // The session that was open is gone, the link is spent and the new password is the one that works.
  await receptionist.reload();
  await expect(receptionist.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await forgetful.goto("/login");
  await forgetful.goto(resetLink);
  await expect(forgetful.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await forgetful.goto("/login");
  await forgetful.getByLabel("Correo electrónico").fill(email);
  await forgetful.getByLabel("Contraseña", { exact: true }).fill("sombra-de-ceiba-e2e");
  await forgetful.getByRole("button", { name: "Entrar" }).click();
  await expect(forgetful.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
});
