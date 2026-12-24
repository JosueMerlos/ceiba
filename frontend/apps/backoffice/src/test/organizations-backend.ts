import { http, HttpResponse } from "msw";
import { API, platformBackend, problem } from "./platform-backend";
import { server } from "./server";

const PLATFORM = `${API}/api/v1/platform`;

export const ORG_ID = "0198f0a0-0000-7000-8000-00000000a001";
export const COMPANY_ID = "0198f0a0-0000-7000-8000-00000000c001";

export const summary = (name: string, over: object = {}) => ({
  id: ORG_ID,
  name,
  status: "active",
  created_at: "2026-12-02T15:00:00Z",
  companies_count: 1,
  branches_count: 2,
  slugs: ["sonrisas"],
  owner: {
    id: "0198f0a0-0000-7000-8000-00000000b001",
    full_name: "Marta López",
    email: "marta@sonrisas.test",
  },
  owner_invitation: null,
  ...over,
});

export const organizationDetail = (over: object = {}) => ({
  id: ORG_ID,
  name: "Clínica Sonrisas",
  legal_name: "Sonrisas S.A.",
  status: "active",
  created_at: "2026-12-02T15:00:00Z",
  provisioned_by: "Ana Ruiz",
  owner: { ...summary("x").owner, accepted_at: "2026-12-03T15:00:00Z", two_factor_enabled: true },
  owner_invitation: null,
  companies: [
    {
      id: COMPANY_ID,
      name: "Sonrisas Managua",
      slug: "sonrisas",
      currency: "NIO",
      status: "active",
      modules: [{ key: "appointments", name: "Citas", enabled: true }],
      branches: [{ id: "0198f0a0-0000-7000-8000-00000000d001", name: "Centro" }],
    },
  ],
  ...over,
});

export const ownerInvitation = (status: "pending" | "expired" = "pending") => ({
  email: "duena@sonrisas.test",
  full_name: "Dueña Nueva",
  status,
  sent_at: "2026-12-24T12:00:00Z",
  expires_at: "2026-12-31T12:00:00Z",
});

export const grant = (over: object = {}) => ({
  id: "0198f0a0-0000-7000-8000-00000000e001",
  operator: "Ana Ruiz",
  reason: "El negocio pide revisar su agenda",
  created_at: "2026-12-18T16:05:00Z",
  expires_at: "2026-12-18T17:05:00Z",
  duration_minutes: 60,
  status: "active",
  screens_viewed: 4,
  mine: true,
  ...over,
});

interface Recorded {
  method: string;
  url: URL;
  body: unknown;
}

type Answer = (request: Request) => Response | Promise<Response>;

/** An in-memory operator API for the organization screens. `calls` records every request, in order. */
export function organizationsBackend(override: Record<string, Answer> = {}) {
  platformBackend({ signedIn: true });
  const calls: Recorded[] = [];
  const page = { next_cursor: null, has_more: false };

  const route = (key: string, fallback: () => Response) => async (info: { request: Request }) => {
    const body: unknown = await info.request
      .clone()
      .json()
      .catch(() => undefined);
    calls.push({ method: info.request.method, url: new URL(info.request.url), body });
    return override[key] ? override[key](info.request) : fallback();
  };
  const json =
    (data: unknown, status = 200) =>
    () =>
      HttpResponse.json({ data }, { status });

  server.use(
    http.get(
      `${PLATFORM}/organizations`,
      route("list", () => HttpResponse.json({ data: [summary("Clínica Sonrisas")], page })),
    ),
    http.post(`${PLATFORM}/organizations`, route("create", json(organizationDetail(), 201))),
    http.get(`${PLATFORM}/organizations/:id`, route("detail", json(organizationDetail()))),
    http.get(
      `${PLATFORM}/slug_availability`,
      route("slug", json({ available: true, reason: null, suggestions: [] })),
    ),
    http.post(
      `${PLATFORM}/organizations/:id/owner_invitation/resend`,
      route("resendOwner", json(ownerInvitation())),
    ),
    http.delete(
      `${PLATFORM}/organizations/:id/owner_invitation`,
      route("revokeOwner", () => new HttpResponse(null, { status: 204 })),
    ),
    http.put(
      `${PLATFORM}/organizations/:id/companies/:company/modules/:key`,
      route("module", json({ key: "appointments", enabled: false, changed: true })),
    ),
    http.post(
      `${PLATFORM}/organizations/:id/suspension`,
      route("suspend", json({ status: "suspended", changed: true })),
    ),
    http.delete(
      `${PLATFORM}/organizations/:id/suspension`,
      route("reactivate", json({ status: "active", changed: true })),
    ),
    http.get(
      `${PLATFORM}/organizations/:id/support_grants`,
      route("grants", () => HttpResponse.json({ data: [grant()], page })),
    ),
    http.post(
      `${PLATFORM}/organizations/:id/support_grants`,
      route("grant", json({ id: "g-1", expires_at: "2026-12-18T17:05:00Z" }, 201)),
    ),
    http.post(
      `${PLATFORM}/support_grants/:id/handoff`,
      route(
        "handoff",
        json(
          {
            handoff_token: "secreto",
            expires_at: "2026-12-18T16:06:00Z",
            url: "http://localhost:8080/soporte#secreto",
          },
          201,
        ),
      ),
    ),
    http.delete(
      `${PLATFORM}/support_grants/:id`,
      route("revoke", () => new HttpResponse(null, { status: 204 })),
    ),
  );

  return {
    calls,
    of: (method: string, end: string) =>
      calls.filter((c) => c.method === method && c.url.pathname.endsWith(end)),
  };
}

export { problem };
