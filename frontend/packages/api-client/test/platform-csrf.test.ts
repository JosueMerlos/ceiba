import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createApiClient, createCsrfStore } from "../src";

const BASE = "http://api.test";
const AUTH = "/api/v1/platform/auth";
const HEADER = { params: { header: { "X-CSRF-Token": "" } } } as const;

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

let csrf = createCsrfStore();
let client = createApiClient({ baseUrl: BASE, csrf });
beforeEach(() => {
  csrf = createCsrfStore();
  client = createApiClient({ baseUrl: BASE, csrf });
});

/** Answers `path` with `status` and records the CSRF header of each request. */
function record(method: "get" | "post" | "delete", path: string, status = 200, token?: string) {
  const seen: (string | null)[] = [];
  server.use(
    http[method](`${BASE}${path}`, ({ request }) => {
      seen.push(request.headers.get("x-csrf-token"));
      if (status === 204) return new HttpResponse(null, { status });
      return HttpResponse.json(status < 300 ? { data: { csrf_token: token } } : {}, { status });
    }),
  );
  return seen;
}

const login = () =>
  client.POST("/api/v1/platform/auth/login", { body: { email: "op@x.test", password: "x" } });
const mfa = () => client.POST("/api/v1/platform/auth/mfa", { ...HEADER, body: {} });
const logout = () => client.DELETE("/api/v1/platform/auth/logout", HEADER);

describe("token CSRF del operador", () => {
  test("el token pendiente viaja en el segundo factor y el nuevo en el logout", async () => {
    record("post", `${AUTH}/login`, 200, "pendiente");
    const second = record("post", `${AUTH}/mfa`, 200, "completa");
    const end = record("delete", `${AUTH}/logout`, 204);

    await login();
    await mfa();
    await logout();

    expect(second).toEqual(["pendiente"]);
    expect(end).toEqual(["completa"]);
    expect(csrf.get()).toBeUndefined();
  });

  test("la confirmación de la activación y GET session también entregan token", async () => {
    record("post", `${AUTH}/mfa/enrollment/confirmation`, 200, "activada");
    await client.POST("/api/v1/platform/auth/mfa/enrollment/confirmation", {
      ...HEADER,
      body: { totp_code: "123456" },
    });
    expect(csrf.get()).toBe("activada");

    record("get", `${AUTH}/session`, 200, "recuperado");
    await client.GET("/api/v1/platform/auth/session");
    expect(csrf.get()).toBe("recuperado");
  });

  test("un código rechazado (422) conserva el token para reintentar", async () => {
    csrf.set("pendiente");
    record("post", `${AUTH}/mfa`, 422);

    await mfa();

    expect(csrf.get()).toBe("pendiente");
  });

  test.each([
    ["GET session", () => client.GET("/api/v1/platform/auth/session"), "get", "session"],
    ["logout", logout, "delete", "logout"],
  ] as const)(
    "un 404 de %s borra el token: la sesión ya no existe",
    async (_name, call, method, path) => {
      csrf.set("viejo");
      record(method, `${AUTH}/${path}`, 404);

      await call();

      expect(csrf.get()).toBeUndefined();
    },
  );

  test("un 404 de otra ruta no lo borra", async () => {
    csrf.set("vigente");
    record("post", `${AUTH}/mfa`, 404);

    await mfa();

    expect(csrf.get()).toBe("vigente");
  });

  test("un 401 del login de plataforma no es una sesión vencida", async () => {
    csrf.set("vigente");
    record("post", `${AUTH}/login`, 401);

    await login();

    expect(csrf.get()).toBe("vigente");
  });
});
