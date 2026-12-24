import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { queryKeys } from "@ceiba/api-client";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { agendaBackend } from "../../test/agenda-backend";
import { API, authSession, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend, signedOutBackend } from "../../test/server";

const AUTH = `${API}/api/v1/auth`;

const pending = (step: "verify" | "enroll") =>
  http.post(`${AUTH}/login`, () =>
    HttpResponse.json(
      { data: { step, csrf_token: "pendiente", expires_at: "2026-12-31T12:00:00Z" } },
      { status: 202 },
    ),
  );

async function signInWith(step: "verify" | "enroll") {
  signedOutBackend();
  const rendered = await renderApp({ route: "/login" });
  server.use(pending(step));
  const { user } = rendered;
  await user.type(await screen.findByLabelText("Correo electrónico"), "duena@ceiba.test");
  await user.type(screen.getByLabelText("Contraseña"), "ceiba-demo-2026");
  await user.click(screen.getByRole("button", { name: "Entrar" }));
  return rendered;
}

const mainNav = () => screen.findByRole("navigation", { name: "Navegación principal" });

beforeEach(() => {
  agendaBackend();
});

describe("segundo paso al entrar", () => {
  it("con un 202 no guarda la sesión y pide el código; al acertar, entra", async () => {
    const { user, app } = await signInWith("verify");
    let sent: unknown;
    server.use(
      http.post(`${AUTH}/second-factor`, async ({ request }) => {
        sent = await request.json();
        signedInBackend();
        return HttpResponse.json(authSession("Julia Reyes"));
      }),
    );

    await screen.findByRole("heading", { name: "Escriba su código" });
    expect(app.queryClient.getQueryData(queryKeys.session)).toBeUndefined();
    await user.type(screen.getByLabelText("Dígito 1"), "123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await mainNav()).toBeTruthy();
    expect(sent).toEqual({ totp_code: "123456" });
  });

  it("admite un código de respaldo en lugar del de la aplicación", async () => {
    const { user } = await signInWith("verify");
    let sent: unknown;
    server.use(
      http.post(`${AUTH}/second-factor`, async ({ request }) => {
        sent = await request.json();
        signedInBackend();
        return HttpResponse.json(authSession("Julia Reyes"));
      }),
    );

    await user.click(await screen.findByRole("button", { name: /usar un código de respaldo/ }));
    await user.type(screen.getByLabelText(/^Código de respaldo/), "7kq2m-9mxd4");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await mainNav()).toBeTruthy();
    expect(sent).toEqual({ backup_code: "7kq2m-9mxd4" });
  });

  it("cuando el ingreso venció vuelve a la contraseña y lo explica", async () => {
    const { user } = await signInWith("verify");
    server.use(
      http.post(`${AUTH}/second-factor`, () =>
        HttpResponse.json(problem(401, "auth.unauthenticated"), { status: 401 }),
      ),
    );

    await user.type(await screen.findByLabelText("Dígito 1"), "123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
    expect(screen.getByText(/El ingreso venció/)).toBeTruthy();
  });

  it("para activarlo muestra los códigos de respaldo antes de entrar al panel", async () => {
    const { user } = await signInWith("enroll");
    server.use(
      http.post(`${AUTH}/second-factor/enrollment`, () =>
        HttpResponse.json({
          data: {
            enabled: false,
            qr_svg: "<svg></svg>",
            secret_key: "KZXW6YTBOI4DQZLM",
            backup_codes: ["aaaaa-11111", "bbbbb-22222"],
          },
        }),
      ),
      http.post(`${AUTH}/second-factor/enrollment/confirmation`, () => {
        signedInBackend();
        return HttpResponse.json(authSession("Julia Reyes"));
      }),
    );

    await screen.findByRole("heading", { name: "Proteja su cuenta con un segundo paso" });
    await user.type(await screen.findByLabelText("2. Escriba el código de 6 dígitos"), "123456");
    await user.click(screen.getByRole("button", { name: "Activar" }));

    expect(await screen.findByText("aaaaa-11111")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Navegación principal" })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: /Guardé mis códigos/ }));
    await user.click(screen.getByRole("button", { name: "Entrar al panel" }));
    expect(await mainNav()).toBeTruthy();
  });

  const reconnect = async () => {
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
  };

  it("al recuperar la red sigue en el código, sin volver a la contraseña", async () => {
    await signInWith("verify");
    await screen.findByRole("heading", { name: "Escriba su código" });

    await reconnect();

    expect(screen.getByRole("heading", { name: "Escriba su código" })).toBeTruthy();
  });

  it("al recuperar la red no se salta los códigos de respaldo", async () => {
    const { user } = await signInWith("enroll");
    server.use(
      http.post(`${AUTH}/second-factor/enrollment`, () =>
        HttpResponse.json({
          data: {
            enabled: false,
            qr_svg: "<svg></svg>",
            secret_key: "KZXW6YTBOI4DQZLM",
            backup_codes: ["aaaaa-11111"],
          },
        }),
      ),
      http.post(`${AUTH}/second-factor/enrollment/confirmation`, () => {
        signedInBackend();
        return HttpResponse.json(authSession("Julia Reyes"));
      }),
    );
    await user.type(await screen.findByLabelText("2. Escriba el código de 6 dígitos"), "123456");
    await user.click(screen.getByRole("button", { name: "Activar" }));
    await screen.findByText("aaaaa-11111");

    await reconnect();

    expect(screen.getByText("aaaaa-11111")).toBeTruthy();
  });

  it("entrar con otra cuenta abandona el ingreso y vuelve al formulario", async () => {
    const { user } = await signInWith("verify");
    let abandoned = false;
    server.use(
      http.delete(`${AUTH}/second-factor`, () => {
        abandoned = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await user.click(await screen.findByRole("button", { name: "Entrar con otra cuenta" }));

    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
    await waitFor(() => expect(abandoned).toBe(true));
  });
});

describe("cuenta bloqueada", () => {
  it("dice cuánto esperar, ofrece restablecer y no deja reintentar", async () => {
    signedOutBackend();
    const { user } = await renderApp({ route: "/login" });
    server.use(
      http.post(`${AUTH}/login`, () =>
        HttpResponse.json(problem(429, "auth.locked"), {
          status: 429,
          headers: { "Retry-After": "290" },
        }),
      ),
    );

    await user.type(await screen.findByLabelText("Correo electrónico"), "duena@ceiba.test");
    await user.type(screen.getByLabelText("Contraseña"), "incorrecta");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("espere 5 minutos");
    expect(screen.getByRole("link", { name: "restablecerla ahora" })).toHaveProperty(
      "pathname",
      "/restablecer/solicitar",
    );
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveProperty("disabled", true);

    await user.type(screen.getByLabelText("Correo electrónico"), "x");
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveProperty("disabled", false);
  });
});
