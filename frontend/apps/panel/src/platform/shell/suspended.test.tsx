import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, expect, test, vi } from "vitest";
import { agendaBackend } from "../../test/agenda-backend";
import { API, authSession, ids, meFixture, organization, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server } from "../../test/server";

const SUSPENDED = { ...organization(ids.orgB, "Clínica Sonrisas"), status: "suspended" as const };
const ACTIVE = organization(ids.orgA, "Barbería El Güegüense");
const HEADING = { name: "Organización suspendida" };
const EMPTY = {
  data: {
    ...meFixture().data,
    context: { organization: null, company: null, branch: null },
    modules: [],
    permissions: [],
    navigation: [],
  },
};

afterEach(() => vi.unstubAllEnvs());

function backend(organizations: unknown[], me: (organizationId: string | null) => Response) {
  // The start page of the active organization is the agenda.
  agendaBackend();
  server.use(
    http.get(`${API}/api/v1/auth/session`, () => HttpResponse.json(authSession())),
    http.get(`${API}/api/v1/organizations`, () =>
      HttpResponse.json({ data: organizations, page: { next_cursor: null, has_more: false } }),
    ),
    http.get(`${API}/api/v1/me`, ({ request }) =>
      me(new URL(request.url).searchParams.get("organization_id")),
    ),
  );
}

const forbidden = () =>
  HttpResponse.json(problem(403, "access.organization_suspended"), { status: 403 });

test("con solo una organización suspendida lo dice, sin navegación y con salida", async () => {
  backend([SUSPENDED], () => HttpResponse.json(EMPTY));

  await renderApp();

  await screen.findByRole("heading", HEADING);
  expect(screen.getByText(/Clínica Sonrisas/)).toBeDefined();
  expect(screen.getByText(/no se han borrado/)).toBeDefined();
  expect(screen.getByText(/la persona de Ceiba que lleva su cuenta/)).toBeDefined();
  expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeDefined();
  expect(screen.queryByRole("navigation")).toBeNull();
});

test("muestra el contacto de Ceiba cuando está configurado", async () => {
  vi.stubEnv("VITE_CEIBA_CONTACT", "soporte@ceiba.app");
  backend([SUSPENDED], () => forbidden());

  await renderApp();

  await screen.findByText(/soporte@ceiba\.app/);
});

test("con otra organización activa entra en ella en vez de la pantalla", async () => {
  const asked: (string | null)[] = [];
  backend([SUSPENDED, ACTIVE], (organizationId) => {
    asked.push(organizationId);
    return organizationId === ids.orgA ? HttpResponse.json(meFixture()) : forbidden();
  });

  await renderApp();

  await screen.findByRole("heading", { name: /^Agenda del / });
  expect(asked).toContain(ids.orgA);
  expect(screen.queryByRole("heading", HEADING)).toBeNull();
});

test("si se suspende con la sesión abierta, la siguiente consulta lleva a la pantalla", async () => {
  let suspended = false;
  const me = meFixture({ extraPermissions: ["platform.customer.read"] });
  backend([SUSPENDED], () => (suspended ? forbidden() : HttpResponse.json(me)));
  server.use(
    http.get(`${API}/api/v1/organizations/:org/companies/:company/branches/:branch/customers`, () =>
      forbidden(),
    ),
  );
  const { app } = await renderApp();
  await screen.findByRole("heading", { name: /^Agenda del / });
  suspended = true;

  await app.router.navigate("/customers");

  await screen.findByRole("heading", HEADING);
});

test("sin organizaciones sigue la pantalla de cuenta sin acceso", async () => {
  backend([], () => HttpResponse.json(EMPTY));

  await renderApp();

  await screen.findByRole("heading", { name: /acceso/i });
  expect(screen.queryByRole("heading", HEADING)).toBeNull();
});
