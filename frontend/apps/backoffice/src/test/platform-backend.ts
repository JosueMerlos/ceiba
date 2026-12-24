import { http, HttpResponse, type HttpResponseResolver } from "msw";
import { server } from "./server";

export const API = "http://admin.localhost:8080";
const AUTH = `${API}/api/v1/platform/auth`;

export const STAFF = { id: "0198f0a0-0000-7000-8000-000000000001", email: "ana@ceiba.test" };
export const BACKUP_CODES = Array.from({ length: 8 }, (_, n) => `AAAAA-BBBB${n + 2}`);
export const SECRET = "JBSWY3DPEHPK3PXP";

const session = {
  data: {
    staff: { ...STAFF, full_name: "Ana Ruiz" },
    csrf_token: "completa",
    expires_at: "2026-12-23T23:00:00Z",
  },
};

export const problem = (status: number, code: string) =>
  HttpResponse.json(
    { type: `urn:ceiba:error:${code}`, title: "Problema", status, code },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

interface Options {
  step?: "verify" | "enroll";
  signedIn?: boolean;
  /** Replaces the answer of one auth route, e.g. `{ mfa: () => problem(404, "route.not_found") }`. */
  override?: Partial<Record<Route, HttpResponseResolver>>;
}

type Route = "session" | "login" | "mfa" | "enrollment" | "confirmation" | "logout";

/** An in-memory operator API. `calls` records what each POST/DELETE received, in order. */
export function platformBackend({
  step = "verify",
  signedIn = false,
  override = {},
}: Options = {}) {
  const state = { signedIn, calls: [] as { route: Route; body: unknown }[] };

  const handle =
    (route: Route, answer: () => Response): HttpResponseResolver =>
    async (info) => {
      if (info.request.method !== "GET") {
        const body: unknown = await info.request
          .clone()
          .json()
          .catch(() => undefined);
        state.calls.push({ route, body });
      }
      const replaced = override[route];
      return replaced ? replaced(info) : answer();
    };
  const signIn = () => {
    state.signedIn = true;
    return HttpResponse.json(session);
  };

  server.use(
    // The screen an operator lands on.
    http.get(`${API}/api/v1/platform/organizations`, () =>
      HttpResponse.json({ data: [], page: { next_cursor: null, has_more: false } }),
    ),
    http.get(
      `${AUTH}/session`,
      handle("session", () =>
        state.signedIn ? HttpResponse.json(session) : problem(404, "route.not_found"),
      ),
    ),
    http.post(
      `${AUTH}/login`,
      handle("login", () =>
        HttpResponse.json({
          data: { step, csrf_token: "pendiente", expires_at: "2026-12-23T12:10:00Z" },
        }),
      ),
    ),
    http.post(`${AUTH}/mfa`, handle("mfa", signIn)),
    http.post(
      `${AUTH}/mfa/enrollment`,
      handle("enrollment", () =>
        HttpResponse.json({
          data: { qr_svg: "<svg/>", secret_key: SECRET, backup_codes: BACKUP_CODES },
        }),
      ),
    ),
    http.post(`${AUTH}/mfa/enrollment/confirmation`, handle("confirmation", signIn)),
    http.delete(
      `${AUTH}/logout`,
      handle("logout", () => {
        state.signedIn = false;
        return new HttpResponse(null, { status: 204 });
      }),
    ),
  );

  return {
    calls: state.calls,
    bodies: (route: Route) => state.calls.filter((call) => call.route === route).map((c) => c.body),
  };
}
