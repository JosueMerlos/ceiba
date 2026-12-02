import { ApiClientProvider, createApiClient, createCsrfStore } from "@ceiba/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MeProvider } from "../me/me-provider";
import { API, ids, meFixture } from "../../test/fixtures";
import { server } from "../../test/server";
import { customerId, historyHandler, historyPage } from "./test-support";
import { useCustomerVisits } from "./use-customer-visits";

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = createApiClient({ baseUrl: API, csrf: createCsrfStore() });
  const me = meFixture({ role: "receptionist" }).data;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={client}>
        <MeProvider me={me}>{children}</MeProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
  const requests: { when: string | null; after: string | null }[] = [];
  server.use(
    historyHandler({ upcoming: { "": historyPage([]) }, past: { "": historyPage([]) } }, requests),
  );
  return { wrapper, requests };
}

describe("useCustomerVisits", () => {
  it("si las cifras dicen que no hay próximas, no pide esa lista", async () => {
    const { wrapper, requests } = setup();
    const { result } = renderHook(
      () => useCustomerVisits(ids.branchA, customerId, true, { total: 2, upcoming: 0 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.past.isSuccess).toBe(true));
    expect(result.current.tab).toBe("past");
    expect(result.current.upcoming.fetchStatus).toBe("idle");
    expect(requests.map((request) => request.when)).toEqual(["past"]);
  });

  it("sin cifras (cargando o fallidas) pide las próximas, de donde sale la próxima cita", async () => {
    const { wrapper, requests } = setup();
    const { result } = renderHook(
      () => useCustomerVisits(ids.branchA, customerId, true, undefined),
      { wrapper },
    );

    await waitFor(() => expect(result.current.upcoming.isSuccess).toBe(true));
    expect(requests.map((request) => request.when)).toEqual(["upcoming"]);
  });
});
