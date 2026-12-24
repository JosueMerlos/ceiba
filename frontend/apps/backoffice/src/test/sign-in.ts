import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/** Fills the first step and submits it. */
export async function submitCredentials(user: UserEvent) {
  await user.type(await screen.findByLabelText("Correo de trabajo"), "ana@ceiba.test");
  await user.type(screen.getByLabelText("Contraseña"), "una-clave-bien-larga");
  await user.click(screen.getByRole("button", { name: "Continuar" }));
}
