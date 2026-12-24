import { ApiClientProvider, createApiClient, createCsrfStore } from "@ceiba/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MeProvider } from "../../../platform/me/me-provider";
import { API, meFixture } from "../../../test/fixtures";
import { summaryBackend, summaryFixture } from "../../../test/summary-backend";
import { useSummary } from "./summary";

const COMPANY_B = "0198f0a0-0000-7000-8000-000000000b02";

describe("useSummary", () => {
  it("al cambiar de empresa sin remontar no deja en pantalla las cifras de la anterior", async () => {
    let calls = 0;
    // The second company's answer never arrives.
    summaryBackend(() => (++calls === 1 ? summaryFixture() : new Promise(() => {})));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const client = createApiClient({ baseUrl: API, csrf: createCsrfStore() });
    const first = meFixture({ role: "company_manager" }).data;
    let me = first;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={client}>
          <MeProvider me={me}>{children}</MeProvider>
        </ApiClientProvider>
      </QueryClientProvider>
    );
    const { result, rerender } = renderHook(() => useSummary("month", null), { wrapper });
    await waitFor(() => expect(result.current.data).toBeTruthy());

    me = {
      ...first,
      context: { ...first.context, company: { ...first.context.company!, id: COMPANY_B } },
    };
    rerender();

    expect(result.current.data).toBeUndefined();
  });
});
