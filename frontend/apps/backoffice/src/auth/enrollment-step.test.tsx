import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { BACKUP_CODES, platformBackend, problem } from "../test/platform-backend";
import { renderApp } from "../test/render-app";
import { submitCredentials } from "../test/sign-in";

const codeField = () =>
  screen.getByLabelText("Escriba el código de 6 dígitos que muestra la aplicación");
const activate = () => screen.getByRole("button", { name: "Activar y entrar" });
const saved = () =>
  screen.getByRole("checkbox", { name: "Guardé mis códigos de respaldo en un lugar seguro" });

async function reachEnrollment(
  options: Parameters<typeof platformBackend>[0] = {},
  strict = false,
) {
  const backend = platformBackend({ step: "enroll", ...options });
  const view = await renderApp({ route: "/login", strict });
  await submitCredentials(view.user);
  await screen.findByRole("heading", { name: "Active la verificación en dos pasos" });
  return { ...view, backend };
}

describe("activación del segundo factor", () => {
  test("muestra QR, clave y 8 códigos, y no entra hasta confirmar", async () => {
    const { backend } = await reachEnrollment();

    const qr = screen.getByRole("img", { name: "Código QR para la aplicación de autenticación" });
    expect(qr.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeTruthy();
    for (const code of BACKUP_CODES) expect(screen.getByText(code)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Hola, Ana Ruiz" })).toBeNull();
    expect(backend.bodies("confirmation")).toEqual([]);
  });

  test("exige los 6 dígitos y la casilla marcada", async () => {
    const { user, backend } = await reachEnrollment();

    await user.click(activate());

    expect((await screen.findAllByRole("alert")).map((alert) => alert.textContent)).toEqual([
      "Escriba los 6 dígitos.",
      "Confirme que guardó los códigos.",
    ]);
    expect(backend.bodies("confirmation")).toEqual([]);
  });

  test("con el código y la casilla activa y entra", async () => {
    const { user, backend } = await reachEnrollment();

    await user.type(codeField(), "123 456");
    await user.click(saved());
    await user.click(activate());

    expect(await screen.findByRole("heading", { name: "Hola, Ana Ruiz" })).toBeTruthy();
    expect(backend.bodies("confirmation")).toEqual([{ totp_code: "123456" }]);
  });

  test("un código rechazado se anuncia y conserva la pantalla", async () => {
    const { user } = await reachEnrollment({
      override: { confirmation: () => problem(422, "platform.mfa_code_invalid") },
    });

    await user.type(codeField(), "000000");
    await user.click(saved());
    await user.click(activate());

    expect((await screen.findByRole("alert")).textContent).toContain("El código no es correcto");
    expect(screen.getByText(BACKUP_CODES[0]!)).toBeTruthy();
  });

  test.each([
    [404, "route.not_found", "venció"],
    [409, "platform.mfa_already_enabled", "ya está activa"],
  ])("un %i a mitad de la activación vuelve al inicio con aviso", async (status, code, notice) => {
    const { user } = await reachEnrollment({
      override: { confirmation: () => problem(status, code) },
    });

    await user.type(codeField(), "123456");
    await user.click(saved());
    await user.click(activate());

    expect(await screen.findByLabelText("Correo de trabajo")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(notice);
  });

  test("en StrictMode pide la activación una sola vez", async () => {
    const { backend } = await reachEnrollment({}, true);

    expect(backend.bodies("enrollment")).toHaveLength(1);
  });

  test("la clave y los códigos no quedan en las cachés", async () => {
    const { app } = await reachEnrollment();

    await waitFor(() => {
      const cached = JSON.stringify([
        app.queryClient
          .getMutationCache()
          .getAll()
          .map((mutation) => mutation.state.data),
        app.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ]);
      expect(cached).not.toContain(BACKUP_CODES[0]);
      expect(cached).not.toContain("JBSWY3DPEHPK3PXP");
    });
  });

  test("«Copiar» y «Descargar» entregan los 8 códigos", async () => {
    const { user } = await reachEnrollment();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:codes";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await user.click(screen.getByRole("button", { name: "Copiar" }));
    await user.click(screen.getByRole("button", { name: "Descargar" }));

    expect(writeText).toHaveBeenCalledWith(BACKUP_CODES.join("\n"));
    expect(await blobs[0]!.text()).toBe(BACKUP_CODES.join("\n"));
    expect(click).toHaveBeenCalledOnce();
    click.mockRestore();
  });
});
