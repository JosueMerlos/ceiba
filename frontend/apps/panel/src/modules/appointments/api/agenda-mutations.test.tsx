import { ApiClientProvider, createApiClient, createCsrfStore } from "@ceiba/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { customerKeys } from "../../../platform/customers/api";
import { MeProvider } from "../../../platform/me/me-provider";
import { API, ids, meFixture } from "../../../test/fixtures";
import { server } from "../../../test/server";
import { useStatusAction } from "./agenda-mutations";

const BASE = `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/appointments`;

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = createApiClient({ baseUrl: API, csrf: createCsrfStore() });
  const me = meFixture({ role: "company_manager" }).data;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={client}>
        <MeProvider me={me}>{children}</MeProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
  return { queryClient, wrapper };
}

describe("escrituras de la agenda", () => {
  it("vuelven a pedir las cifras y las listas de citas de la ficha del cliente, no su lista ni sus datos", async () => {
    server.use(
      http.post(`${BASE}/branches/:branchId/appointments/:id/confirm`, () =>
        HttpResponse.json({ data: {} }),
      ),
    );
    const { queryClient, wrapper } = setup();
    const stats = customerKeys.stats(ids.companyA, ids.branchA, "c1");
    const upcoming = customerKeys.history(ids.companyA, ids.branchA, "c1", "upcoming");
    const past = customerKeys.history(ids.companyA, ids.branchA, "c1", "past");
    const one = customerKeys.one(ids.companyA, "c1");
    // The business overview counts the same appointments.
    const summary = ["appointments", "summary", ids.orgA, ids.companyA, "all", "month", null];
    for (const key of [stats, upcoming, past, one, summary]) queryClient.setQueryData(key, {});
    const { result } = renderHook(() => useStatusAction(ids.branchA), { wrapper });

    await act(() => result.current.mutateAsync({ id: "a1", action: "confirm" }));

    expect(
      [stats, upcoming, past, one, summary].map(
        (key) => queryClient.getQueryState(key)?.isInvalidated,
      ),
    ).toEqual([true, true, true, false, true]);
  });
});
