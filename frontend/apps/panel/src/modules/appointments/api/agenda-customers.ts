import { unwrap, useApiClient } from "@ceiba/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customerKeys } from "../../../platform/customers/api";
import { agendaKeys } from "./agenda";
import { CSRF, useCatalogScope } from "./shared";

const CUSTOMERS =
  "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{branch_id}/customers";
const RESULTS = 10;
const MIN_TERM = 2;
const PHONE_LIKE = /^[\d\s()+-]+$/;

/** The customer being created from the booking: while it runs, the booking modal does not close. */
export const CREATE_CUSTOMER_KEY = ["agenda", "create-customer"] as const;

export function useCustomerSearch(branchId: string, term: string) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  const query = term.trim();
  const filter = PHONE_LIKE.test(query) ? { phone: query } : { name_prefix: query };
  return useQuery({
    queryKey: agendaKeys.customers(organizationId, companyId, branchId, query),
    queryFn: () =>
      unwrap(
        client.GET(CUSTOMERS, {
          params: { path: { ...path, branch_id: branchId }, query: { ...filter, limit: RESULTS } },
        }),
      ),
    enabled: query.length >= MIN_TERM,
    throwOnError: false,
  });
}

// Silent: the form shows the failure next to its fields.
export function useCreateCustomer(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationKey: [...CREATE_CUSTOMER_KEY, branchId],
    mutationFn: (body: { full_name: string; phone_e164: string }) =>
      unwrap(
        client.POST(CUSTOMERS, {
          params: { path: { ...path, branch_id: branchId }, header: CSRF },
          body,
        }),
      ),
    // Not returned: the customer is picked without waiting for the lists to be read again.
    onSuccess: () => {
      for (const queryKey of [
        agendaKeys.allCustomers(organizationId, companyId),
        customerKeys.all(companyId),
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    meta: { silent: true },
  });
}
