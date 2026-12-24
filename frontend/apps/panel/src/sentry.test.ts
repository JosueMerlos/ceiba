import * as Sentry from "@sentry/react";
import type { ErrorEvent } from "@sentry/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { initSentry, scrubEvent } from "./sentry";

vi.mock("@sentry/react", () => ({ init: vi.fn() }));

afterEach(() => vi.clearAllMocks());

describe("initSentry", () => {
  test("sin DSN no inicializa Sentry (desarrollo local, CI)", () => {
    expect(initSentry({ MODE: "development" })).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  test("en test queda desactivado aunque exista un DSN", () => {
    expect(initSentry({ MODE: "test", VITE_SENTRY_DSN: "https://k@sentry.example/1" })).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  test("con DSN inicializa con release y entorno, sin PII y sin trazas ni replays", () => {
    const enabled = initSentry({
      MODE: "production",
      VITE_SENTRY_DSN: "https://k@sentry.example/1",
      VITE_SENTRY_ENVIRONMENT: "staging",
      VITE_APP_RELEASE: "ceiba@abc1234",
    });

    expect(enabled).toBe(true);
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: "https://k@sentry.example/1",
        environment: "staging",
        release: "ceiba@abc1234",
        dataCollection: expect.objectContaining({
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
        }),
        beforeSend: scrubEvent,
      }),
    );
  });

  test("el entorno por defecto es el modo de Vite", () => {
    initSentry({ MODE: "production", VITE_SENTRY_DSN: "https://k@sentry.example/1" });

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({ environment: "production" }),
    );
  });
});

const errorEvent = (partial: Partial<ErrorEvent>) =>
  ({ type: undefined, ...partial }) as ErrorEvent;

describe("scrubEvent", () => {
  test("quita correos de mensajes y excepciones", () => {
    const event = scrubEvent(
      errorEvent({
        message: "falló para ana@ceiba.test",
        exception: { values: [{ type: "Error", value: "no existe otra@ceiba.test" }] },
      }),
    );

    expect(JSON.stringify(event)).not.toMatch(/@ceiba\.test/);
    expect(event.message).toBe("falló para [email]");
  });

  test("descarta usuario, cookies, cabeceras y query string de la request", () => {
    const event = scrubEvent(
      errorEvent({
        user: { email: "ana@ceiba.test", ip_address: "1.2.3.4" },
        request: {
          url: "https://app.example/x?token=abc",
          query_string: "token=abc",
          cookies: { s: "1" },
          headers: { Cookie: "s=1" },
        },
      }),
    );

    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: "https://app.example/x" });
  });
});

describe("scrubEvent con enlaces de invitación", () => {
  test("oculta el token en la URL y en los mensajes", () => {
    const event = scrubEvent(
      errorEvent({
        message: "falló /api/v1/invitations/0190.secreto/accept",
        request: { url: "https://app.example/invitacion/0190.secreto" },
      }),
    );

    expect(JSON.stringify(event)).not.toContain("secreto");
    expect(event.request).toEqual({ url: "https://app.example/invitacion/[token]" });
  });

  test("oculta el token también en el rastro de navegación y peticiones", () => {
    const event = scrubEvent(
      errorEvent({
        breadcrumbs: [
          { category: "fetch", data: { url: "/api/v1/invitations/0190.secreto/accept" } },
          { category: "navigation", data: { from: "/", to: "/invitacion/0190.secreto" } },
          {
            category: "console",
            message: "GET /invitacion/0190.secreto de ana@ceiba.test",
            data: { arguments: ["/invitacion/0190.secreto", "ana@ceiba.test"] },
          },
        ],
      }),
    );

    expect(JSON.stringify(event)).not.toMatch(/secreto|ana@ceiba/);
  });
});

test("el enlace de restablecer no llega a Sentry: el token va en el fragmento", () => {
  const url = "https://panel.ceiba.test/restablecer#secreto-123";
  const event = scrubEvent({
    type: undefined,
    message: `falló en ${url}`,
    breadcrumbs: [{ category: "navigation", data: { from: url, to: "/restablecer#otro-456" } }],
    request: { url },
  });

  expect(JSON.stringify(event)).not.toMatch(/secreto-123|otro-456/);

  test("oculta una clave de API en el mensaje, la excepción y las migas, y deja su máscara", () => {
    const key = `cb_live_${"7Kq2M9xDaB".repeat(3)}Z1`;
    const event = scrubEvent(
      errorEvent({
        message: `falló ${key}`,
        exception: { values: [{ type: "Error", value: `Bearer ${key.replace("live", "test")}` }] },
        breadcrumbs: [{ category: "console", message: `copiado ${key}` }],
      }),
    );

    expect(JSON.stringify(event)).not.toContain("7Kq2M9xDaB");
    expect(scrubEvent(errorEvent({ message: "cb_live_7Kq2M9xD…" })).message).toBe(
      "cb_live_7Kq2M9xD…",
    );
  });
});
