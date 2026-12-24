import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { platformBackend, problem } from "../test/platform-backend";
import { renderApp } from "../test/render-app";
import { submitCredentials } from "../test/sign-in";

const firstBox = () => screen.findByRole("textbox", { name: "Dígito 1" });
const signedIn = () => screen.findByRole("heading", { name: "Organizaciones" });

async function reachCodeStep(backend = platformBackend()) {
  const view = await renderApp({ route: "/login" });
  await submitCredentials(view.user);
  await view.user.click(await firstBox());
  return { ...view, backend };
}

describe("ingreso del operador", () => {
  test("contraseña, código y entra", async () => {
    const { user, backend } = await reachCodeStep();

    await user.keyboard("123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await signedIn()).toBeTruthy();
    expect(backend.bodies("mfa")).toEqual([{ totp_code: "123456" }]);
  });

  test("comprobar otra vez la sesión a mitad del ingreso (al volver la red) no pierde el token", async () => {
    let token: string | null = null;
    const { user, app } = await reachCodeStep(
      platformBackend({
        override: {
          mfa: ({ request }) => {
            token = request.headers.get("X-CSRF-Token");
            return problem(422, "platform.mfa_code_invalid");
          },
        },
      }),
    );

    await act(() => app.queryClient.invalidateQueries());
    await user.keyboard("123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    await screen.findByRole("alert");
    expect(token).toBe("pendiente");
  });

  test("con menos de 6 dígitos avisa y no llama a la API", async () => {
    const { user, backend } = await reachCodeStep();

    await user.keyboard("123");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect((await screen.findByRole("alert")).textContent).toContain("6 dígitos");
    expect(backend.bodies("mfa")).toEqual([]);
  });

  test("un código malo se anuncia, vacía las casillas y deja el foco en la primera", async () => {
    let attempts = 0;
    const backend = platformBackend({
      override: {
        mfa: () =>
          ++attempts === 1
            ? problem(422, "platform.mfa_code_invalid")
            : Response.json({ data: { csrf_token: "completa" } }),
      },
    });
    const { user } = await reachCodeStep(backend);

    await user.keyboard("000000");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect((await screen.findByRole("alert")).textContent).toContain("El código no es correcto");
    const box = await firstBox();
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect((box as HTMLInputElement).value).toBe("");

    await user.keyboard("123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));
    await waitFor(() => expect(backend.bodies("mfa")).toHaveLength(2));
  });

  test("con un código de respaldo envía `backup_code`", async () => {
    const { user, backend } = await reachCodeStep();

    await user.click(
      screen.getByRole("button", { name: "No tengo el teléfono: usar un código de respaldo" }),
    );
    await user.type(screen.getByLabelText("Código de respaldo"), "abcde-fgh23");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await signedIn()).toBeTruthy();
    expect(backend.bodies("mfa")).toEqual([{ backup_code: "abcde-fgh23" }]);
  });

  test("demasiados intentos pide esperar", async () => {
    platformBackend({ override: { login: () => problem(429, "rate_limit.exceeded") } });
    const { user } = await renderApp({ route: "/login" });

    await submitCredentials(user);

    expect((await screen.findByRole("alert")).textContent).toContain("Espere");
  });

  test("una contraseña mala se muestra en el formulario", async () => {
    platformBackend({ override: { login: () => problem(401, "auth.invalid_credentials") } });
    const { user } = await renderApp({ route: "/login" });

    await submitCredentials(user);

    expect((await screen.findByRole("alert")).textContent).toContain("no son correctos");
  });

  test("si el paso pendiente venció, vuelve al inicio y lo dice", async () => {
    platformBackend({ override: { mfa: () => problem(404, "route.not_found") } });
    const { user } = await renderApp({ route: "/login" });
    await submitCredentials(user);
    await user.click(await firstBox());

    await user.keyboard("123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await screen.findByLabelText("Correo de trabajo")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("venció");
  });

  test("con sesión, /login lleva a la portada", async () => {
    platformBackend({ signedIn: true });

    await renderApp({ route: "/login" });

    expect(await signedIn()).toBeTruthy();
  });
});
