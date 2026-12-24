import { unwrap, useApiClient, type components } from "@ceiba/api-client";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useBranchScope } from "../context/use-branch-scope";

type Schemas = components["schemas"];
export type Customer = Schemas["Customer"];
export type CustomerInput = Schemas["CustomerInput"];
export type CustomerPatch = Schemas["CustomerPatch"];
export type CustomerAppointment = Schemas["CustomerAppointment"];
export type CustomerAppointmentStats = Schemas["CustomerAppointmentStats"];
export type Consent = Schemas["Consent"];
export type ConsentChannel = Consent["channel"];
/** Which of the customer's appointments a history list holds: still ahead (soonest first) or the rest (newest first). */
export type HistoryWhen = "upcoming" | "past";

const CUSTOMERS =
  "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{branch_id}/customers";
const CUSTOMER = `${CUSTOMERS}/{id}` as const;
const HISTORY =
  "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/customers/{customer_id}/appointments";
const STATS =
  "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/customers/{customer_id}/appointment_stats";
const CONSENTS = `${CUSTOMERS}/{customer_id}/consents` as const;
const CONSENT = `${CONSENTS}/{id}` as const;
// The contract declares X-CSRF-Token as required; the client middleware replaces this with the real token.
const CSRF = { "X-CSRF-Token": "" };
const PAGE_SIZE = 50;
export const PHONE_LIKE = /^[\d\s()+-]+$/;

/** The prefix every other screen's customer search is cached under: what a change of a customer here makes stale. */
export const CUSTOMER_SEARCHES_KEY = ["customer-searches"] as const;

// A customer created or edited here must also be found, as it now is, by the other screens' searches.
const invalidateCustomers = (queryClient: QueryClient, companyId: string) =>
  Promise.all(
    [customerKeys.all(companyId), CUSTOMER_SEARCHES_KEY].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

export const customerKeys = {
  all: (companyId: string) => ["customers", companyId] as const,
  list: (companyId: string, branchId: string, term: string) =>
    [...customerKeys.all(companyId), "list", branchId, term] as const,
  one: (companyId: string, id: string) => [...customerKeys.all(companyId), "one", id] as const,
  /** Every customer's appointment lists and figures: what an appointment written elsewhere changes. */
  histories: (companyId: string) => [...customerKeys.all(companyId), "history"] as const,
  allStats: (companyId: string) => [...customerKeys.all(companyId), "stats"] as const,
  history: (companyId: string, branchId: string, id: string, when: HistoryWhen) =>
    [...customerKeys.histories(companyId), branchId, id, when] as const,
  stats: (companyId: string, branchId: string, id: string) =>
    [...customerKeys.allStats(companyId), branchId, id] as const,
  consents: (companyId: string, id: string) =>
    [...customerKeys.all(companyId), "consents", id] as const,
};

/** Digits (and phone punctuation) search by phone; anything else by the start of the name. */
export const searchFilter = (term: string) =>
  term === "" ? {} : PHONE_LIKE.test(term) ? { phone: term } : { name_prefix: term };

export function useCustomersQuery(branchId: string, term: string) {
  const client = useApiClient();
  const { companyId, path } = useBranchScope(branchId);
  return useInfiniteQuery({
    queryKey: customerKeys.list(companyId, branchId, term),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        client.GET(CUSTOMERS, {
          params: {
            path,
            query: {
              ...searchFilter(term),
              limit: PAGE_SIZE,
              ...(pageParam ? { after: pageParam } : {}),
            },
          },
        }),
      ),
    getNextPageParam: (last) =>
      last.page.has_more ? (last.page.next_cursor ?? undefined) : undefined,
  });
}

export function useCustomerQuery(
  branchId: string,
  id: string,
  options: { enabled?: boolean; throwOnError?: boolean } = {},
) {
  const client = useApiClient();
  const { companyId, path } = useBranchScope(branchId);
  return useQuery({
    queryKey: customerKeys.one(companyId, id),
    queryFn: () => unwrap(client.GET(CUSTOMER, { params: { path: { ...path, id } } })),
    ...options,
  });
}

/** One of the two lists of the customer's appointments at the branch; the server decides what is ahead. */
export function useCustomerHistory(
  branchId: string,
  customerId: string,
  when: HistoryWhen,
  enabled: boolean,
) {
  const client = useApiClient();
  const { companyId, path } = useBranchScope(branchId);
  return useInfiniteQuery({
    queryKey: customerKeys.history(companyId, branchId, customerId, when),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        client.GET(HISTORY, {
          params: {
            path: { ...path, customer_id: customerId },
            query: { when, limit: PAGE_SIZE, ...(pageParam ? { after: pageParam } : {}) },
          },
        }),
      ),
    getNextPageParam: (last) =>
      last.page.has_more ? (last.page.next_cursor ?? undefined) : undefined,
    enabled,
  });
}

/** The branch's figures for one customer; same permission as the history, so it is asked for only when it is read. */
export function useCustomerStats(
  branchId: string,
  customerId: string,
  enabled: boolean,
  options: { throwOnError?: boolean } = {},
) {
  const client = useApiClient();
  const { companyId, path } = useBranchScope(branchId);
  return useQuery({
    queryKey: customerKeys.stats(companyId, branchId, customerId),
    queryFn: () =>
      unwrap(
        client.GET(STATS, {
          params: { path: { ...path, customer_id: customerId } },
        }),
      ),
    enabled,
    ...options,
  });
}

export const flattenPages = <T>(data: InfiniteData<{ data: T[] }> | undefined): T[] =>
  data?.pages.flatMap((page) => page.data) ?? [];

// Silent: the form shows a failure next to its fields.
export function useCreateCustomer(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { companyId, path } = useBranchScope(branchId);
  return useMutation({
    mutationFn: (body: CustomerInput) =>
      unwrap(client.POST(CUSTOMERS, { params: { path, header: CSRF }, body })),
    onSuccess: () => invalidateCustomers(queryClient, companyId),
    meta: { silent: true },
  });
}

export function useUpdateCustomer(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { companyId, path } = useBranchScope(branchId);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CustomerPatch }) =>
      unwrap(client.PATCH(CUSTOMER, { params: { path: { ...path, id }, header: CSRF }, body })),
    onSuccess: () => invalidateCustomers(queryClient, companyId),
    meta: { silent: true },
  });
}

/** The customer's consents, newest first, current and withdrawn (the history is the evidence). */
export function useCustomerConsents(branchId: string, customerId: string) {
  const client = useApiClient();
  const { companyId, path } = useBranchScope(branchId);
  return useQuery({
    queryKey: customerKeys.consents(companyId, customerId),
    queryFn: () =>
      unwrap(client.GET(CONSENTS, { params: { path: { ...path, customer_id: customerId } } })),
  });
}

// Silent: the reminders card says what failed in its own words.
export function useGrantConsent(branchId: string, customerId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { companyId, path } = useBranchScope(branchId);
  return useMutation({
    mutationFn: (channel: ConsentChannel) =>
      unwrap(
        client.POST(CONSENTS, {
          params: { path: { ...path, customer_id: customerId }, header: CSRF },
          body: { purpose: "appointment_reminders", channel },
        }),
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: customerKeys.consents(companyId, customerId) }),
    meta: { silent: true },
  });
}

export function useRevokeConsent(branchId: string, customerId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { companyId, path } = useBranchScope(branchId);
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        client.DELETE(CONSENT, {
          params: { path: { ...path, customer_id: customerId, id }, header: CSRF },
        }),
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: customerKeys.consents(companyId, customerId) }),
    meta: { silent: true },
  });
}
