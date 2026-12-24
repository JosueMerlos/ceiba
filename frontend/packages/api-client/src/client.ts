import createClient, { type Middleware } from "openapi-fetch";
import { ApiError } from "./api-error";
import { csrfStore, type CsrfStore } from "./csrf";
import type { paths } from "./schema";

export interface ApiClientOptions {
  /** API origin. Empty (default) = same origin, which is how it runs in production. */
  baseUrl?: string;
  /** For tests or environments without a global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** Where the CSRF token lives. Defaults to the shared in-memory store (`csrfStore`). */
  csrf?: CsrfStore;
  /** Headers every request of this client carries. */
  headers?: Record<string, string>;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// Each surface has its own sign-in routes; a new step is added to its list.
const PANEL = {
  issuesToken: [
    "/api/v1/auth/login",
    "/api/v1/auth/second-factor",
    "/api/v1/auth/second-factor/enrollment/confirmation",
    "/api/v1/auth/session",
    "/api/v1/invitations/{token}/accept",
  ],
  endsSession: ["/api/v1/auth/logout", "/api/v1/auth/sessions"],
  // A rejected password is not an expired session.
  login: "/api/v1/auth/login",
  goneOn404: [] as string[],
};
const PLATFORM = {
  issuesToken: [
    "/api/v1/platform/auth/login",
    "/api/v1/platform/auth/mfa",
    "/api/v1/platform/auth/mfa/enrollment/confirmation",
    "/api/v1/platform/auth/session",
  ],
  endsSession: ["/api/v1/platform/auth/logout"],
  login: "/api/v1/platform/auth/login",
  // The operator API answers 404, not 401, when there is no session: these two can only mean that.
  goneOn404: ["/api/v1/platform/auth/session", "/api/v1/platform/auth/logout"],
};
// Support mode opens and closes its session on one path: the DELETE is what ends it.
const SUPPORT_SESSION = "/api/v1/support/session";
const SUPPORT = {
  issuesToken: [SUPPORT_SESSION],
  endsSession: [] as string[],
  login: SUPPORT_SESSION,
  goneOn404: [] as string[],
};
const SURFACES = [PANEL, PLATFORM, SUPPORT];
const SESSION_PATHS = new Set(SURFACES.flatMap((surface) => surface.issuesToken));
const SESSION_END_PATHS = new Set(SURFACES.flatMap((surface) => surface.endsSession));
const LOGIN_PATHS = new Set(SURFACES.map((surface) => surface.login));
const SESSION_GONE_PATHS = new Set(SURFACES.flatMap((surface) => surface.goneOn404));

/**
 * CSRF middleware: adds `X-CSRF-Token` to every mutation, captures the token that each sign-in step and
 * `GET .../auth/session` deliver, and forgets it on logout or when the session is gone.
 */
function csrfMiddleware(csrf: CsrfStore): Middleware {
  return {
    onRequest({ request }) {
      const token = csrf.get();
      if (token && !SAFE_METHODS.has(request.method)) request.headers.set("X-CSRF-Token", token);
      return request;
    },
    async onResponse({ request, response, schemaPath }) {
      const isSessionEnd =
        SESSION_END_PATHS.has(schemaPath) ||
        (schemaPath === SUPPORT_SESSION && request.method === "DELETE");
      if (response.ok && !isSessionEnd && SESSION_PATHS.has(schemaPath)) {
        const body: unknown = await response
          .clone()
          .json()
          .catch(() => undefined);
        const token = (body as { data?: { csrf_token?: unknown } } | undefined)?.data?.csrf_token;
        if (typeof token === "string") csrf.set(token);
      } else if (
        (response.ok && isSessionEnd) ||
        (response.status === 401 && !LOGIN_PATHS.has(schemaPath)) ||
        (response.status === 404 && SESSION_GONE_PATHS.has(schemaPath))
      ) {
        csrf.clear();
      }
      return response;
    },
  };
}

/**
 * Typed API v1 client: routes, parameters and responses come from backend/openapi/v1.yaml (`pnpm api:generate`).
 * Sends the session cookies (`credentials: "include"`). The CSRF token is sent only on mutations (`csrf.ts`).
 *
 *   const client = createApiClient();
 *   const body = await unwrap(client.GET("/api/v1/organizations/{id}", { params: { path: { id } } }));
 */
export function createApiClient({
  baseUrl = "",
  fetch,
  csrf = csrfStore,
  headers,
}: ApiClientOptions = {}) {
  // `fetch` is resolved on every call (not when the client is created) so MSW and later-installed polyfills intercept it.
  const resolveFetch = fetch ?? ((request: Request) => globalThis.fetch(request));
  const client = createClient<paths>({
    baseUrl,
    credentials: "include",
    fetch: resolveFetch,
    headers,
  });
  client.use(csrfMiddleware(csrf));
  return client;
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** What any openapi-fetch call returns: either `data` (success) or `error` (non-2xx response). */
interface FetchResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

/**
 * Turns openapi-fetch's `{ data, error }` result into "return the body or throw ApiError", which is what TanStack Query
 * `queryFn`s need (a promise that rejects on failure). The return type is the success body declared in the contract.
 * (A bodiless 204 is not modeled: none exists yet.)
 */
export async function unwrap<TResult extends FetchResult>(
  pending: Promise<TResult>,
): Promise<NonNullable<TResult["data"]>> {
  const result = await pending;
  if (result.error !== undefined) throw ApiError.from(result.response, result.error);
  return result.data as NonNullable<TResult["data"]>;
}
