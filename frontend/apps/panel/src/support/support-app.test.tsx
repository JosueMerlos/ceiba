import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import { customerFixture, customerId, customersUrl } from "../platform/customers/test-support";
import { API, authSession, meFixture, organization, ids, problem } from "../test/fixtures";
import { renderApp } from "../test/render-app";
import { server } from "../test/server";
import { createSupportApp } from "./create-support-app";
import { takeHandoffToken } from "./handoff-token";
import { SupportApp } from "./support-app";

const GRANT = "0198f0a0-0000-7000-8000-0000000000f1";
const BACKOFFICE = "http://admin.ceiba.test/organizaciones/org-1";
const SESSION = `${API}/api/v1/support/session`;
const CONTACT = `${API}/api/v1/support/customers/${customerId}/contact`;
const MASKED = { phone_e164: "••••3456", email: "f••••@correo.test", notes: null };

const session = (expiresInMs = 42 * 60_000) => ({
  data: {
    grant_id: GRANT,
    organization: { id: ids.orgA, name: "Barbería El Güegüense" },
    reason: "El dueño reporta que no ve sus citas de hoy.",
    expires_at: new Date(Date.now() + expiresInMs).toISOString(),
    csrf_token: "csrf-soporte",
    backoffice_url: BACKOFFICE,
  },
});

function backend({ expiresInMs }: { expiresInMs?: number } = {}) {
  const calls: { method: string; path: string; grant: string | null; body: unknown }[] = [];
  server.events.on("request:start", ({ request }) => {
    const url = new URL(request.url);
    void request
      .clone()
      .json()
      .catch(() => null)
      .then((body) =>
        calls.push({
          method: request.method,
          path: url.pathname + url.search,
          grant: request.headers.get("X-Ceiba-Support-Grant"),
          body,
        }),
      );
  });
  server.use(
    http.post(SESSION, () => HttpResponse.json(session(expiresInMs), { status: 201 })),
    http.get(SESSION, () => HttpResponse.json(session(expiresInMs))),
    http.delete(SESSION, () => new HttpResponse(null, { status: 204 })),
    http.get(`${API}/api/v1/me`, () =>
      HttpResponse.json(
        meFixture({
          permissions: ["platform.customer.read"],
          organization: organization(ids.orgA, "Barbería El Güegüense"),
          name: "Ana Ruiz",
        }),
      ),
    ),
    http.get(`${API}/api/v1/organizations`, () =>
      HttpResponse.json({
        data: [organization(ids.orgA, "Barbería El Güegüense")],
        page: { next_cursor: null, has_more: false },
      }),
    ),
    http.get(customersUrl(), () =>
      HttpResponse.json({
        data: [customerFixture(MASKED)],
        page: { next_cursor: null, has_more: false },
      }),
    ),
    http.get(`${customersUrl()}/${customerId}`, () =>
      HttpResponse.json({ data: customerFixture(MASKED) }),
    ),
  );
  return { calls };
}

async function open(options: { token?: string; path?: string } = { token: "codigo" }) {
  const leave = vi.fn();
  const app = await createSupportApp({
    apiBaseUrl: API,
    path: options.path ?? "/soporte",
    token: options.token,
    history: "memory",
    retry: false,
    onMissingKey: "throw",
    leave,
  });
  const user = userEvent.setup();
  render(
    <StrictMode>
      <SupportApp app={app} />
    </StrictMode>,
  );
  return { app, user, leave };
}

const strip = () => screen.findByRole("region", { name: "Modo soporte" });

test("toma el código del fragmento y lo borra de la dirección", () => {
  const history = { replaceState: vi.fn() };
  const token = takeHandoffToken({ pathname: "/soporte", hash: "#abc123" }, history);

  expect(token).toBe("abc123");
  expect(history.replaceState).toHaveBeenCalledWith(null, "", "/soporte");
});

test("canjea una sola vez y pinta el panel con la franja, sin pedir login", async () => {
  const { calls } = backend();
  const { app } = await open();

  expect((await strip()).textContent).toContain("Solo lectura");
  expect((await strip()).textContent).toContain("Barbería El Güegüense");
  expect((await strip()).textContent).toContain("quedan 42 min");
  expect((await strip()).textContent).toContain("no ve sus citas");
  await screen.findByRole("heading", { name: /Hola/ });
  const redeemed = calls.filter((call) => call.method === "POST");
  expect(redeemed.map((call) => call.body)).toEqual([{ handoff_token: "codigo" }]);
  expect(app.status === "active" && app.router.state.location.pathname).toBe(`/soporte/${GRANT}`);
  const data = calls.filter((call) => call.method === "GET");
  expect(data.length).toBeGreaterThan(0);
  expect(data.every((call) => call.grant === GRANT)).toBe(true);
});

test("al recargar usa la sesión vigente sin volver a canjear", async () => {
  const { calls } = backend();
  await open({ path: `/soporte/${GRANT}` });

  await strip();
  expect(calls.filter((call) => call.method === "POST")).toEqual([]);
  expect(calls.find((call) => call.path === "/api/v1/support/session")?.grant).toBe(GRANT);
});

test("un enlace usado muestra que no es válido", async () => {
  server.use(
    http.post(SESSION, () =>
      HttpResponse.json(problem(404, "resource.not_found"), { status: 404 }),
    ),
  );
  await open();

  await screen.findByRole("heading", { name: "Este enlace ya no sirve" });
});

test("los enlaces del panel quedan dentro del soporte y el menú no cierra sesión", async () => {
  backend();
  const { app, user } = await open();
  await strip();

  await user.click((await screen.findAllByRole("link", { name: "Clientes" }))[0]!);
  await screen.findByRole("heading", { name: "Clientes" });
  expect(app.status === "active" && app.router.state.location.pathname).toBe(
    `/soporte/${GRANT}/customers`,
  );
  await user.click(screen.getByRole("button", { name: /Ana Ruiz/ }));
  expect(screen.queryByRole("menuitem")).toBeNull();
});

test("la lista no ofrece crear ni buscar por teléfono", async () => {
  const { calls } = backend();
  const { user } = await open({ path: `/soporte/${GRANT}/customers` });

  const search = await screen.findByRole("searchbox", { name: "Buscar por nombre" });
  expect(screen.getByText("Crear e importar no están disponibles en soporte")).toBeDefined();
  expect(screen.queryByText(/por teléfono/)).toBeNull();
  await user.type(search, "8812");

  await screen.findByText("En modo soporte no se puede buscar por teléfono. Busque por nombre.");
  expect(calls.filter((call) => call.path.includes("phone="))).toEqual([]);
});

test("«Mostrar» pide solo ese campo, sin enlaces de llamada, y las notas se dicen ocultas", async () => {
  const { calls } = backend();
  server.use(http.post(CONTACT, () => HttpResponse.json({ data: { phone_e164: "+50588123456" } })));
  const { user } = await open({ path: `/soporte/${GRANT}/customers/${customerId}` });

  await screen.findByText("Las notas del cliente no se muestran en modo soporte.");
  expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  await user.click(screen.getByRole("button", { name: "Mostrar teléfono" }));

  await screen.findByText("+505 8812 3456");
  const reveal = calls.find((call) => call.path.endsWith("/contact"));
  expect([reveal?.body, reveal?.grant]).toEqual([{ fields: ["phone_e164"] }, GRANT]);
});

test("«Clientes» en soporte muestra el candado y la nota al pie", async () => {
  backend();
  await open({ path: `/soporte/${GRANT}/customers` });

  const locked = await screen.findByText("Crear e importar no están disponibles en soporte");
  expect(locked.querySelector("svg")).toBeTruthy();
  expect(
    screen.getByText(/no se muestran los botones de editar, archivar ni importar/),
  ).toBeTruthy();
});

test("un acceso vencido cierra el panel y ofrece pedir otro", async () => {
  backend();
  server.use(
    http.post(CONTACT, () =>
      HttpResponse.json(problem(403, "platform.support_grant_expired"), { status: 403 }),
    ),
  );
  const { user, leave } = await open({ path: `/soporte/${GRANT}/customers/${customerId}` });
  await user.click(await screen.findByRole("button", { name: "Mostrar teléfono" }));

  const dialog = await screen.findByRole("alertdialog", { name: "Su acceso de soporte venció" });
  expect(screen.queryByText("Fernanda Ruiz")).toBeNull();
  expect(dialog.textContent).toContain("Barbería El Güegüense");
  expect(dialog.textContent).not.toMatch(/\d{1,2}:\d{2}/);
  expect(screen.getByRole("link", { name: "Pedir otro acceso" }).getAttribute("href")).toBe(
    BACKOFFICE,
  );
  await user.click(screen.getByRole("button", { name: "Volver a organizaciones" }));
  expect(leave).toHaveBeenCalledWith("http://admin.ceiba.test/organizaciones");
});

test("al llegar a cero la cuenta, el acceso se cierra", async () => {
  backend({ expiresInMs: 1_200 });
  await open();

  await screen.findByRole(
    "alertdialog",
    { name: "Su acceso de soporte venció" },
    { timeout: 4_000 },
  );
});

test("«Salir del modo soporte» revoca y vuelve al back-office", async () => {
  const { calls } = backend();
  const { user, leave } = await open();
  await strip();

  await user.click(screen.getByRole("button", { name: "Salir del modo soporte" }));

  await waitFor(() => expect(leave).toHaveBeenCalledWith(BACKOFFICE));
  expect(calls.find((call) => call.method === "DELETE")?.grant).toBe(GRANT);
});

test("el panel normal nunca envía la cabecera de soporte", async () => {
  const { calls } = backend();
  server.use(
    http.get(`${API}/api/v1/auth/session`, () => HttpResponse.json(authSession("Ana Ruiz"))),
  );
  await renderApp();

  await screen.findByRole("heading", { name: /Hola/ });
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.filter((call) => call.grant !== null)).toEqual([]);
});

test("una organización suspendida termina el soporte, sin ofrecer cerrar sesión", async () => {
  backend();
  server.use(
    http.get(`${API}/api/v1/me`, () =>
      HttpResponse.json(problem(403, "access.organization_suspended"), { status: 403 }),
    ),
  );
  await open();

  await screen.findByRole("alertdialog", { name: "Su acceso de soporte venció" });
  expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
});

test("cada pantalla vuelve a preguntar: una revocación se nota al navegar, sin esperar la caché", async () => {
  backend();
  const { user } = await open({ path: `/soporte/${GRANT}/customers` });
  await user.click((await screen.findAllByRole("link", { name: "Fernanda Ruiz" }))[0]!);
  await screen.findByRole("heading", { name: "Fernanda Ruiz" });
  server.use(
    http.get(customersUrl(), () =>
      HttpResponse.json(problem(403, "platform.support_grant_expired"), { status: 403 }),
    ),
  );

  await user.click(screen.getAllByRole("link", { name: "Clientes" })[0]!);

  await screen.findByRole("alertdialog", { name: "Su acceso de soporte venció" });
});

test("en «Usuarios» se ve el equipo con correos enmascarados y sin ninguna acción", async () => {
  backend();
  server.use(
    http.get(`${API}/api/v1/me`, () =>
      HttpResponse.json(
        meFixture({
          permissions: ["platform.membership.read"],
          organization: organization(ids.orgA, "Barbería El Güegüense"),
          name: "Ana Ruiz",
        }),
      ),
    ),
    http.get(`${API}/api/v1/organizations/${ids.orgA}/members`, () =>
      HttpResponse.json({
        data: {
          members: [
            {
              user_id: "u2",
              full_name: "Rafa Recepción",
              email: "r•••@ceiba.test",
              two_factor_enabled: false,
              memberships: [
                {
                  id: "m-u2",
                  role_key: "receptionist",
                  scope_level: "branch",
                  company_id: null,
                  branch_id: null,
                  company_name: null,
                  branch_name: "Sucursal Centro",
                  manageable: false,
                },
              ],
            },
          ],
          invitations: [],
          grantable: [],
        },
      }),
    ),
  );
  const { user } = await open({ path: `/soporte/${GRANT}` });

  await user.click((await screen.findAllByRole("link", { name: "Usuarios" }))[0]!);

  expect(await screen.findByText("r•••@ceiba.test")).toBeTruthy();
  for (const name of [/Invitar/, /Cambiar rol/, /Quitar acceso/, /Transferir/, /Mostrar/]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
});

test("las claves de API no existen en soporte: ni menú, ni pantalla, ni petición", async () => {
  const { calls } = backend();
  await open({ path: `/soporte/${GRANT}/claves-de-api` });

  await screen.findByText("No tiene permiso para ver esto");
  expect(screen.queryByRole("link", { name: "Claves de API" })).toBeNull();
  expect(calls.filter((call) => call.path.includes("api_keys"))).toEqual([]);
});
