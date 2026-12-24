// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import {
  ApiClientProvider,
  createApiClient,
  createCsrfStore,
  platformSessionKey,
  usePlatformLogoutMutation,
  useStartEnrollmentMutation,
} from "../src";

const BASE = "http://api.test";
const AUTH = `${BASE}/api/v1/platform/auth`;

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup<T>(hook: () => T) {
  const queryClient = new QueryClient();
  const client = createApiClient({ baseUrl: BASE, csrf: createCsrfStore() });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={client}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  return { queryClient, ...renderHook(hook, { wrapper }) };
}

describe("hooks del operador", () => {
  test("la clave y los códigos de respaldo no quedan en la caché al soltar la mutación", async () => {
    server.use(
      http.post(`${AUTH}/mfa/enrollment`, () =>
        HttpResponse.json({
          data: { qr_svg: "<svg/>", secret_key: "CLAVE-SECRETA", backup_codes: ["aaaaa-bbbbb"] },
        }),
      ),
    );
    const { queryClient, result, unmount } = setup(useStartEnrollmentMutation);

    await result.current.mutateAsync();
    unmount();

    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toEqual([]));
  });

  test.each([204, 404])(
    "cerrar sesión con respuesta %i olvida la caché (404: ya había vencido)",
    async (status) => {
      server.use(
        http.delete(`${AUTH}/logout`, () =>
          status === 204 ? new HttpResponse(null, { status }) : HttpResponse.json({}, { status }),
        ),
      );
      const { queryClient, result } = setup(usePlatformLogoutMutation);
      queryClient.setQueryData(platformSessionKey, { data: {} });

      await result.current.mutateAsync();

      expect(queryClient.getQueryData(platformSessionKey)).toBeUndefined();
    },
  );

  test("si cerrar sesión falla de verdad, la sesión sigue en pantalla", async () => {
    server.use(http.delete(`${AUTH}/logout`, () => HttpResponse.json({}, { status: 500 })));
    const { queryClient, result } = setup(usePlatformLogoutMutation);
    queryClient.setQueryData(platformSessionKey, { data: {} });

    await expect(result.current.mutateAsync()).rejects.toThrow();

    expect(queryClient.getQueryData(platformSessionKey)).toEqual({ data: {} });
  });
});
