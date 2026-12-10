import { ApiClientProvider, createApiClient, createCsrfStore } from "@ceiba/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MeProvider } from "../me/me-provider";
import { API, ids, meFixture } from "../../test/fixtures";
import { server } from "../../test/server";
import { agendaKeys } from "../../modules/appointments/api/agenda";
import { useCreateCustomer, useUpdateCustomer } from "./api";
import { customerFixture, customersUrl } from "./test-support";

// What the booking modal's customer search caches.
const agendaSearch = agendaKeys.customers(ids.orgA, ids.companyA, ids.branchA, "Ana");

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
  queryClient.setQueryData(agendaSearch, { data: [] });
  server.use(
    http.post(customersUrl(), () =>
      HttpResponse.json({ data: customerFixture() }, { status: 201 }),
    ),
    http.patch(`${customersUrl()}/:id`, () => HttpResponse.json({ data: customerFixture() })),
  );
  return { wrapper, queryClient };
}

describe("cambios de clientes desde su pantalla", () => {
  it("crear un cliente deja vieja la búsqueda de clientes de la agenda", async () => {
    const { wrapper, queryClient } = setup();
    const { result } = renderHook(() => useCreateCustomer(ids.branchA), { wrapper });

    await act(() => result.current.mutateAsync({ full_name: "Ana Ruiz", phone_e164: "88881234" }));

    expect(queryClient.getQueryState(agendaSearch)?.isInvalidated).toBe(true);
  });

  it("editar un cliente deja vieja la búsqueda de clientes de la agenda", async () => {
    const { wrapper, queryClient } = setup();
    const { result } = renderHook(() => useUpdateCustomer(ids.branchA), { wrapper });

    await act(() => result.current.mutateAsync({ id: "c1", body: { full_name: "Ana Ruiz" } }));

    expect(queryClient.getQueryState(agendaSearch)?.isInvalidated).toBe(true);
  });
});
