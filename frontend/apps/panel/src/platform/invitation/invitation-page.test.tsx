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

const open = () => renderApp({ route: `/invitacion/${TOKEN}` });

describe("página de una invitación", () => {
  it("sin sesión muestra a qué lo invitan y exige contraseña larga y aceptar el aviso", async () => {
    signedOutBackend();
    show();
    const { user } = await open();

    await screen.findByRole("heading", { name: /Grupo Salud/ });
    expect(screen.getByText("Recepción")).toBeTruthy();
    expect(screen.getByLabelText("Correo electrónico")).toHaveProperty("readOnly", true);
    await user.type(screen.getByLabelText("Contraseña"), "corta");
    await user.click(screen.getByRole("button", { name: "Crear mi cuenta" }));

    expect(await screen.findByText("Use al menos 12 caracteres")).toBeTruthy();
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
    expect(screen.getByText("aaaa-bbbb")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Activar y entrar al panel" })).toBeTruthy();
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
});
