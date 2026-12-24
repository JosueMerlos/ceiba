import { unwrap, useApiClient } from "@ceiba/api-client";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "../../../platform/me/me-provider";
import type { SummaryUnit } from "../lib/summary-format";
import { APPOINTMENTS_BASE as BASE, useCatalogScope } from "./shared";

export const summaryKeys = {
  all: (organizationId: string, companyId: string) =>
    ["appointments", "summary", organizationId, companyId] as const,
};

/** The overview of the working branch, or of every branch the person may count in when none is chosen. */
export function useSummary(period: SummaryUnit, date: string | null) {
  const client = useApiClient();
  const branchId = useMe().context.branch?.id ?? null;
  const { organizationId, companyId, path } = useCatalogScope();
  const scopeKey = branchId ?? "all";
  return useQuery({
    queryKey: [...summaryKeys.all(organizationId, companyId), scopeKey, period, date],
    queryFn: () => {
      const query = { period, ...(date ? { date } : {}) };
      return unwrap(
        branchId
          ? client.GET(`${BASE}/branches/{branch_id}/summary`, {
              params: { path: { ...path, branch_id: branchId }, query },
            })
          : client.GET(`${BASE}/summary`, { params: { path, query } }),
      );
    },
    // Another period of the SAME scope may stay on screen while loading; another scope's figures never.
    placeholderData: (previous, previousQuery) => {
      // Organization, company and branch: the tab may change company without leaving the page.
      const [, , organization, company, scope] = previousQuery?.queryKey ?? [];
      const sameScope =
        organization === organizationId && company === companyId && scope === scopeKey;
      return sameScope ? previous : undefined;
    },
    staleTime: 60_000,
  });
}
