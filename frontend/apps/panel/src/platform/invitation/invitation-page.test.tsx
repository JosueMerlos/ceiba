import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, authSession, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend, signedOutBackend } from "../../test/server";

const TOKEN = "org.secreto";
const INVITATION = `${API}/api/v1/invitations/${TOKEN}`;

const details = (over: object = {}) => ({
  data: {
    organization_name: "Grupo Salud",
    role_key: "receptionist",
    company_name: "Sonrisas",
    branch_name: "Centro",
    invited_by: "Ana Pérez",
    email: "nueva@ceiba.test",
    full_name: "Persona Nueva",
    expires_at: "2026-12-31T12:00:00Z",
    account_exists: false,
    ...over,
  },
});

const show = (body: object = details(), status = 200) =>
  server.use(http.get(INVITATION, () => HttpResponse.json(body, { status })));

const sessionOf = (email: string) => {
  const session = authSession("Persona Nueva");
  return { data: { ...session.data, user: { ...session.data.user, email } } };
};

const open = () => renderApp({ route: `/invitacion/${TOKEN}` });

describe("página de una invitación", () => {
  it("si la recarga al recuperar la red falla, no quita lo que ya estaba en pantalla", async () => {
    signedOutBackend();
    show();
    const { app, user } = await open();
    await user.type(await screen.findByLabelText("Contraseña"), "a medio escribir");
    show({ status: 500 }, 500);

    await app.queryClient.refetchQueries({
      predicate: (query) => JSON.stringify(query.queryKey).includes(TOKEN),
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.getByLabelText("Contraseña")).toHaveProperty("value", "a medio escribir");
  });

  it("sin sesión muestra a qué lo invitan y exige contraseña larga y aceptar el aviso", async () => {
    signedOutBackend();
    show();
    const { user } = await open();

    await screen.findByRole("heading", { name: /Grupo Salud/ });
    expect(screen.getByText("Recepción")).toBeTruthy();
    expect(screen.getByLabelText("Correo electrónico")).toHaveProperty("readOnly", true);
    await user.type(screen.getByLabelText("Contraseña"), "corta");
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    expect(await screen.findByText(/^Use al menos 12 caracteres/)).toBeTruthy();
    expect(screen.getByText("Acepte el aviso de privacidad para continuar")).toBeTruthy();
  });

  it("crea la cuenta y entra al panel", async () => {
    signedOutBackend();
    show();
    let sent: unknown;
    server.use(
      http.post(`${INVITATION}/accept`, async ({ request }) => {
        sent = await request.json();
        signedInBackend();
        return HttpResponse.json({
          data: { status: "accepted", organization_id: "o", csrf_token: "nuevo" },
        });
      }),
    );
    const { user, app } = await open();

    await user.type(await screen.findByLabelText("Contraseña"), "una clave bien larga");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"));
    expect(sent).toEqual({
      full_name: "Persona Nueva",
      password: "una clave bien larga",
      privacy_accepted: true,
    });
  });

  it("al dueño le pide activar el segundo paso antes de entrar", async () => {
    signedOutBackend();
    show(details({ role_key: "org_owner", company_name: null, branch_name: null }));
    server.use(
      http.post(`${INVITATION}/accept`, () =>
        HttpResponse.json({
          data: { status: "totp_required", organization_id: "o", csrf_token: "nuevo" },
        }),
      ),
      http.post(`${INVITATION}/accept/totp`, () =>
        HttpResponse.json({
          data: {
            enabled: false,
            qr_svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
            secret_key: "ABCDEFGH",
            backup_codes: ["aaaa-bbbb"],
          },
        }),
      ),
    );
    const { user } = await open();

    await user.type(await screen.findByLabelText("Contraseña"), "una clave bien larga");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    expect(await screen.findByText("ABCD EFGH")).toBeTruthy();
    // The backup codes wait until the code proves the app works.
    expect(screen.queryByText("aaaa-bbbb")).toBeNull();
    expect(screen.getByRole("button", { name: "Activar y entrar al panel" })).toBeTruthy();
  });

  it("con el segundo paso ya activo también admite un código de respaldo", async () => {
    signedOutBackend();
    show(details({ role_key: "org_admin", company_name: null, branch_name: null }));
    let sent: unknown;
    server.use(
      http.post(`${INVITATION}/accept`, () =>
        HttpResponse.json({
          data: { status: "totp_required", organization_id: "o", csrf_token: "nuevo" },
        }),
      ),
      http.post(`${INVITATION}/accept/totp`, () => HttpResponse.json({ data: { enabled: true } })),
      http.post(`${INVITATION}/accept/totp/confirmation`, async ({ request }) => {
        sent = await request.json();
        signedInBackend();
        return HttpResponse.json({ data: { status: "accepted", organization_id: "o" } });
      }),
    );
    const { user } = await open();
    await user.type(await screen.findByLabelText("Contraseña"), "una clave bien larga");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    expect(await screen.findByText(/espere a que la aplicación muestre el siguiente/)).toBeTruthy();
    await user.type(screen.getByLabelText(/o uno de respaldo/), "7kq2m-9mxd4");
    await user.click(screen.getByRole("button", { name: "Activar y entrar al panel" }));

    await waitFor(() => expect(sent).toEqual({ totp_code: "7kq2m-9mxd4" }));
  });

  const enrolling = (confirmation: () => Response) => {
    signedOutBackend();
    show(details({ role_key: "org_owner", company_name: null, branch_name: null }));
    server.use(
      http.post(`${INVITATION}/accept`, () =>
        HttpResponse.json({
          data: { status: "totp_required", organization_id: "o", csrf_token: "nuevo" },
        }),
      ),
      http.post(`${INVITATION}/accept/totp`, () =>
        HttpResponse.json({
          data: {
            enabled: false,
            qr_svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
            secret_key: "ABCDEFGH",
            backup_codes: ["aaaa-bbbb", "cccc-dddd"],
          },
        }),
      ),
      http.post(`${INVITATION}/accept/totp/confirmation`, confirmation),
    );
  };

  const toSecondStep = async (user: Awaited<ReturnType<typeof open>>["user"]) => {
    await user.type(await screen.findByLabelText("Contraseña"), "una clave bien larga");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));
    await user.type(await screen.findByLabelText(/Escriba el código de 6 dígitos/), "123456");
    await user.click(screen.getByRole("button", { name: "Activar y entrar al panel" }));
  };

  it("muestra los códigos tras validar y no deja entrar sin marcar que los guardó", async () => {
    enrolling(() => HttpResponse.json({ data: { status: "accepted", organization_id: "o" } }));
    const { user } = await open();

    await toSecondStep(user);

    expect(await screen.findByText("aaaa-bbbb")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Guarde sus 2 códigos de respaldo" })).toBeTruthy();
    const enter = screen.getByRole("button", { name: "Entrar al panel" });
    expect(enter.getAttribute("aria-disabled")).toBe("true");
    await user.click(enter);
    expect(screen.getByText("aaaa-bbbb")).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: /Guardé mis códigos/ }));
    expect(enter.getAttribute("aria-disabled")).toBe("false");
  });

  it("con un código erróneo sigue en el segundo paso, sin códigos de respaldo", async () => {
    enrolling(
      () =>
        HttpResponse.json(
          {
            type: "urn:ceiba:error:auth.invalid_second_factor",
            title: "Código incorrecto",
            status: 422,
            code: "auth.invalid_second_factor",
          },
          { status: 422, headers: { "Content-Type": "application/problem+json" } },
        ) as Response,
    );
    const { user } = await open();

    await toSecondStep(user);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("aaaa-bbbb")).toBeNull();
    expect(screen.getByRole("button", { name: "Activar y entrar al panel" })).toBeTruthy();
  });

  it("la contraseña dice cuánto le falta y se puede mostrar", async () => {
    signedOutBackend();
    show(details());
    const { user } = await open();
    const password = (await screen.findByLabelText("Contraseña")) as HTMLInputElement;

    await user.type(password, "ocho-car");
    expect(screen.getByText(/Le faltan 4/)).toBeTruthy();
    await user.type(password, "acte");
    expect(screen.getByText("Bien: tiene 12 caracteres.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(password.type).toBe("text");
  });

  it("el aviso de privacidad es un enlace del texto de la casilla y no la marca", async () => {
    signedOutBackend();
    show(details());
    const { user } = await open();

    const checkbox = await screen.findByRole("checkbox", {
      name: /Leí y acepto el aviso de privacidad de Ceiba/,
    });
    await user.click(screen.getByRole("button", { name: "aviso de privacidad de Ceiba" }));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
  });

  // A second request would replace the secret on the server while the screen still shows the first one.
  it("pide un solo secreto para el segundo paso, también en modo estricto", async () => {
    signedOutBackend();
    show(details({ role_key: "org_owner", company_name: null, branch_name: null }));
    let secrets = 0;
    server.use(
      http.post(`${INVITATION}/accept`, () =>
        HttpResponse.json({
          data: { status: "totp_required", organization_id: "o", csrf_token: "nuevo" },
        }),
      ),
      http.post(`${INVITATION}/accept/totp`, () => {
        secrets += 1;
        return HttpResponse.json({
          data: {
            enabled: false,
            qr_svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
            secret_key: "ABCDEFGH",
            backup_codes: ["aaaa-bbbb"],
          },
        });
      }),
    );
    const { user } = await renderApp({ route: `/invitacion/${TOKEN}`, strict: true });

    await user.type(await screen.findByLabelText("Contraseña"), "una clave bien larga");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));
    await screen.findByText("ABCD EFGH");

    expect(secrets).toBe(1);
  });

  it("con la sesión de otra dirección no deja aceptar", async () => {
    signedInBackend({ session: authSession() });
    show(details({ email: "otra@ceiba.test", account_exists: true }));
    await open();

    expect(await screen.findByText(/Esta invitación es para otra@ceiba.test/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aceptar la invitación" })).toBeNull();
  });

  it("al cerrar la otra sesión ofrece entrar con la dirección invitada", async () => {
    signedInBackend({ session: authSession() });
    server.use(
      http.delete("*/api/v1/auth/logout", () => {
        signedOutBackend();
        show(details({ email: "otra@ceiba.test", account_exists: true }));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show(details({ email: "otra@ceiba.test", account_exists: true }));
    const { user } = await open();

    await user.click(await screen.findByRole("button", { name: "Cerrar sesión" }));

    expect(await screen.findByLabelText("Contraseña")).toBeTruthy();
  });

  it("si la otra sesión ya había terminado, cerrar sesión igual avanza", async () => {
    signedInBackend({ session: authSession() });
    server.use(
      http.delete("*/api/v1/auth/logout", () => {
        signedOutBackend();
        show(details({ email: "otra@ceiba.test", account_exists: true }));
        return HttpResponse.json(problem(401, "auth.unauthenticated", "Sin sesión"), {
          status: 401,
        });
      }),
    );
    show(details({ email: "otra@ceiba.test", account_exists: true }));
    const { user } = await open();

    await user.click(await screen.findByRole("button", { name: "Cerrar sesión" }));

    expect(await screen.findByLabelText("Contraseña")).toBeTruthy();
  });

  it("si la sesión propia venció al aceptar, ofrece ingresar", async () => {
    signedInBackend({ session: authSession() });
    show(details({ email: authSession().data.user.email, account_exists: true }));
    server.use(
      http.post(`${INVITATION}/accept`, () => {
        signedOutBackend();
        show(details({ email: authSession().data.user.email, account_exists: true }));
        return HttpResponse.json(problem(409, "invitation.account_exists", "Ingrese"), {
          status: 409,
        });
      }),
    );
    const { user } = await open();

    await user.click(await screen.findByRole("button", { name: "Aceptar la invitación" }));

    expect(await screen.findByLabelText("Contraseña")).toBeTruthy();
  });

  it.each([
    [410, "invitation.expired", "Esta invitación venció"],
    [410, "invitation.revoked", "Esta invitación ya no es válida"],
    [410, "invitation.accepted", "Esta invitación ya se usó"],
    [404, "invitation.not_found", "No encontramos esa invitación"],
  ])("una respuesta %i %s lo explica", async (status, code, title) => {
    signedOutBackend();
    show(problem(status, code, title), status);
    await open();

    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Crear mi cuenta" })).toBeNull();
  });

  it("con cuenta que pide segundo paso, lo completa y sigue en la invitación para aceptarla", async () => {
    signedOutBackend();
    show(details({ account_exists: true }));
    const { user } = await open();
    server.use(
      http.post(`${API}/api/v1/auth/login`, () =>
        HttpResponse.json(
          { data: { step: "verify", csrf_token: "p", expires_at: "2026-12-31T12:00:00Z" } },
          { status: 202 },
        ),
      ),
      http.post(`${API}/api/v1/auth/second-factor`, () => {
        signedInBackend({ session: sessionOf("nueva@ceiba.test") });
        return HttpResponse.json(sessionOf("nueva@ceiba.test"));
      }),
    );

    await user.type(await screen.findByLabelText("Contraseña"), "ceiba-demo-2026");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
    await user.type(await screen.findByLabelText("Dígito 1"), "123456");
    await user.click(screen.getByRole("button", { name: "Verificar y entrar" }));

    expect(await screen.findByRole("button", { name: "Aceptar la invitación" })).toBeTruthy();
  });

  it("una contraseña filtrada al crear la cuenta queda señalada en el campo", async () => {
    signedOutBackend();
    show();
    server.use(
      http.post(`${INVITATION}/accept`, () =>
        HttpResponse.json(problem(422, "auth.password_breached"), { status: 422 }),
      ),
    );
    const { user } = await open();

    const password = await screen.findByLabelText("Contraseña");
    await user.type(password, "password123456");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    await waitFor(() => expect(password.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByRole("alert").textContent).toContain("filtraciones");
  });
});
