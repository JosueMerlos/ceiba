import {
  queryKeys,
  unwrap,
  useApiClient,
  useBranchesQuery,
  type components,
} from "@ceiba/api-client";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  allPages,
  CATALOG_FILTER_QUERY,
  CSRF,
  LIST_PAGE,
  useCatalogScope,
  type CatalogFilter,
  type CatalogPlace,
  type CatalogScope,
  type RestoreTarget,
  type WeeklyScheduleInput,
  type WeeklyScheduleSlot,
} from "./shared";
import { professionalKeys } from "./professionals";

type Schemas = components["schemas"];
export type Service = Schemas["Service"];
export type ServiceInput = Schemas["ServiceInput"];
export type ServicePatch = Schemas["ServicePatch"];
export type ServiceOverride = Schemas["ServiceOverride"];
export type ServiceOverrideInput = Schemas["ServiceOverrideInput"];
export type Branch = Schemas["Branch"];
export type BranchInput = Schemas["BranchInput"];
export type BranchUpdate = Schemas["BranchUpdate"];

// Every key carries organization and company (and branch where it applies): a context switch also drops the cache, but
// the key alone must never let two companies share an entry.
export const catalogKeys = {
  services: (org: string, company: string, filter?: CatalogFilter) =>
    ["catalog", "services", org, company, ...(filter ? [filter] : [])] as const,
  /** Common prefix of every override listing of a company: a change in one branch invalidates them all. */
  overridesOfCompany: (org: string, company: string) =>
    ["catalog", "service-overrides", org, company] as const,
  overrides: (org: string, company: string, branch: string) =>
    [...catalogKeys.overridesOfCompany(org, company), branch] as const,
  companyOverrides: (org: string, company: string) =>
    [...catalogKeys.overridesOfCompany(org, company), "company"] as const,
  schedule: (org: string, company: string, branch: string) =>
    ["catalog", "branch-schedule", org, company, branch] as const,
};

/** Every service of one archive state, under the prefix the catalog's mutations invalidate. */
export function everyServiceQuery(
  client: ReturnType<typeof useApiClient>,
  { organizationId, companyId, path }: CatalogScope,
  archived: boolean,
) {
  return {
    queryKey: [...catalogKeys.services(organizationId, companyId), "every-page", archived] as const,
    queryFn: () =>
      allPages((page) =>
        unwrap(
          client.GET(
            "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services",
            { params: { path, query: { ...page, archived } } },
          ),
        ),
      ),
  };
}

/** Every bookable service (all pages, active only): what can be given to a professional. */
export function useEveryActiveServiceQuery({
  enabled = true,
  ...options
}: { enabled?: boolean; throwOnError?: boolean } = {}) {
  const client = useApiClient();
  const scope = useCatalogScope();
  return useQuery({
    ...everyServiceQuery(client, scope, false),
    select: (services: Service[]) => services.filter((service) => service.active),
    enabled,
    ...options,
  });
}

export function useServicesQuery(filter: CatalogFilter) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: catalogKeys.services(organizationId, companyId, filter),
    queryFn: () =>
      unwrap(
        client.GET(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services",
          {
            params: {
              path,
              query: { ...CATALOG_FILTER_QUERY[filter], ...LIST_PAGE },
            },
          },
        ),
      ),
  });
}

/** One service, archived or not: for a link to a service outside the list's current filter. */
export function useServiceQuery(id: string | undefined, { enabled = true } = {}) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: [...catalogKeys.services(organizationId, companyId), "one", id] as const,
    queryFn: () =>
      unwrap(
        client.GET(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services/{id}",
          { params: { path: { ...path, id: id! } } },
        ),
      ),
    enabled: enabled && id !== undefined,
  });
}

/** Refreshes the services of the current scope, or of `at` when the change ran in another one. */
function useInvalidateServices() {
  const queryClient = useQueryClient();
  const { path } = useCatalogScope();
  return (at: CatalogPlace = { path }) =>
    queryClient.invalidateQueries({
      queryKey: catalogKeys.services(at.path.organization_id, at.path.company_id),
    });
}

// Form mutations are `silent`: the form shows the failure next to the fields, so the global toast would repeat it.
export function useCreateService() {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: (body: ServiceInput) =>
      unwrap(
        client.POST(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services",
          { params: { path, header: CSRF }, body },
        ),
      ),
    meta: { silent: true },
    onSuccess: () => invalidate(),
  });
}

export function useUpdateService() {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ServicePatch }) =>
      unwrap(
        client.PATCH(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services/{id}",
          {
            params: { path: { ...path, id }, header: CSRF },
            body,
          },
        ),
      ),
    meta: { silent: true },
    onSuccess: () => invalidate(),
  });
}

export function useArchiveService() {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: async (id: string): Promise<CatalogPlace> => {
      await unwrap(
        client.DELETE(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services/{id}",
          { params: { path: { ...path, id }, header: CSRF } },
        ),
      );
      return { path };
    },
    onSuccess: (place) => invalidate(place),
  });
}

export function useRestoreService() {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateServices();
  return useMutation({
    mutationFn: ({ id, at = { path } }: RestoreTarget) =>
      unwrap(
        client.POST(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/services/{id}/restore",
          { params: { path: { ...at.path, id }, header: CSRF } },
        ),
      ),
    onSuccess: (_data, { at }) => invalidate(at),
  });
}

export function useServiceOverridesQuery(branchId: string | undefined, { enabled = true } = {}) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: catalogKeys.overrides(organizationId, companyId, branchId ?? ""),
    queryFn: () =>
      unwrap(
        client.GET(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/service_overrides",
          {
            params: {
              path: { ...path, branch_id: branchId! },
              query: LIST_PAGE,
            },
          },
        ),
      ),
    enabled: enabled && !!branchId,
  });
}

/** Every override of a branch (all pages). A failure only costs the branch's own values, never the screen. */
export function useEveryServiceOverrideQuery(branchId: string) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: [
      ...catalogKeys.overrides(organizationId, companyId, branchId),
      "every-page",
    ] as const,
    queryFn: () =>
      allPages((page) =>
        unwrap(
          client.GET(
            "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/service_overrides",
            { params: { path: { ...path, branch_id: branchId }, query: page } },
          ),
        ),
      ),
    throwOnError: false,
  });
}

/** The company's overrides by service, then by branch: what the "varies in N branches" label and its modal read. */
export type VariationIndex = ReadonlyMap<string, ReadonlyMap<string, ServiceOverride>>;

function indexByService(overrides: readonly ServiceOverride[]): VariationIndex {
  const index = new Map<string, Map<string, ServiceOverride>>();
  for (const item of overrides) {
    const byBranch = index.get(item.service_id) ?? new Map<string, ServiceOverride>();
    index.set(item.service_id, byBranch.set(item.branch_id, item));
  }
  return index;
}

/**
 * Every override of the company, indexed once, for the "varies in N branches" label: the API already returns only the
 * branches the principal can read, so this route never shows more than the per-branch pages would.
 */
export function useCompanyServiceOverridesQuery({ enabled = true } = {}) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: catalogKeys.companyOverrides(organizationId, companyId),
    queryFn: () =>
      allPages((page) =>
        unwrap(
          client.GET(
            "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/service_overrides",
            { params: { path, query: page } },
          ),
        ),
      ),
    select: indexByService,
    enabled,
  });
}

/** PUT is a merge: send only the keys the user changed (null removes a value). */
export function usePutServiceOverride(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: ({ serviceId, body }: { serviceId: string; body: ServiceOverrideInput }) =>
      unwrap(
        client.PUT(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/services/{service_id}/override",
          {
            params: {
              path: {
                ...path,
                branch_id: branchId,
                service_id: serviceId,
              },
              header: CSRF,
            },
            body,
          },
        ),
      ),
    meta: { silent: true },
    // The company-wide view reads the same rows: both hang from the company's prefix.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: catalogKeys.overridesOfCompany(organizationId, companyId),
      }),
  });
}

export function useDeleteServiceOverride(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (serviceId: string) =>
      unwrap(
        client.DELETE(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/services/{service_id}/override",
          {
            params: {
              path: {
                ...path,
                branch_id: branchId,
                service_id: serviceId,
              },
              header: CSRF,
            },
          },
        ),
      ),
    meta: { silent: true },
    // The company-wide view reads the same rows: both hang from the company's prefix.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: catalogKeys.overridesOfCompany(organizationId, companyId),
      }),
  });
}

/** Branches of the working company (the same cache the context selector uses). */
export function useCompanyBranchesQuery() {
  const { organizationId, companyId } = useCatalogScope();
  return useBranchesQuery(organizationId, companyId);
}

export function useCreateBranch() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    // The caller owns the key: it must survive retries of the same form, which a fresh body object would not.
    mutationFn: ({ body, idempotencyKey }: { body: BranchInput; idempotencyKey: string }) =>
      unwrap(
        client.POST("/api/v1/organizations/{organization_id}/companies/{company_id}/branches", {
          params: { path, header: { ...CSRF, "Idempotency-Key": idempotencyKey } },
          body,
        }),
      ),
    meta: { silent: true },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.branches(organizationId, companyId) }),
  });
}

export function useUpdateBranch() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: BranchUpdate }) =>
      unwrap(
        client.PATCH(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{id}",
          {
            params: { path: { ...path, id }, header: CSRF },
            body,
          },
        ),
      ),
    meta: { silent: true },
    // The branch lists feed the context selector's options; `/me` carries the name of the branch in use.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.branches(organizationId, companyId) }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]),
  });
}

export function scheduleQuery(
  client: ReturnType<typeof useApiClient>,
  scope: CatalogScope,
  branchId: string,
) {
  const { organizationId, companyId, path } = scope;
  return {
    queryKey: catalogKeys.schedule(organizationId, companyId, branchId),
    queryFn: () =>
      unwrap(
        client.GET(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/schedule",
          {
            params: {
              path: { ...path, branch_id: branchId },
            },
          },
        ),
      ),
  };
}

export function useBranchScheduleQuery(branchId: string | undefined) {
  const client = useApiClient();
  const scope = useCatalogScope();
  return useQuery({
    ...scheduleQuery(client, scope, branchId ?? ""),
    enabled: !!branchId,
  });
}

/**
 * The branch's week as a screen state, for the places that limit or explain an owner's hours: "off" when not asked
 * for, "loading" while it is on its way, "unreadable" when it failed, "ready" with the slots otherwise.
 */
export type BranchWeek =
  | { status: "off" }
  | { status: "loading" }
  | { status: "unreadable" }
  | { status: "ready"; slots: WeeklyScheduleSlot[] };

export function useBranchWeek(branchId: string, { enabled }: { enabled: boolean }): BranchWeek {
  const client = useApiClient();
  const scope = useCatalogScope();
  const query = useQuery({
    ...scheduleQuery(client, scope, branchId),
    enabled,
    // Here the branch's hours only refine an owner's: failing to read them is a state of the screen, not an error page.
    throwOnError: false,
  });
  if (!enabled) return { status: "off" };
  // A failed refetch keeps the week it already had: the limits stay rather than disappear mid-edit.
  if (query.data !== undefined) return { status: "ready", slots: query.data.data };
  return query.isError ? { status: "unreadable" } : { status: "loading" };
}

/**
 * Reads a branch's weekly hours only when asked (copying them into someone's week), through the same cache as
 * `useBranchScheduleQuery`: opening a modal costs no request for a copy that may never be made.
 */
export function useFetchBranchSchedule() {
  const client = useApiClient();
  const scope = useCatalogScope();
  const queryClient = useQueryClient();
  return async (branchId: string) =>
    (await queryClient.fetchQuery(scheduleQuery(client, scope, branchId))).data;
}

/**
 * Schedules of several branches at once, only to tell "closed" from "has hours" in a list. A failure for one branch
 * (a manager does not read the others) must not take the page down, so these queries never throw to the boundary.
 */
export function useBranchSchedulesQueries(branchIds: readonly string[], { enabled = true } = {}) {
  const client = useApiClient();
  const scope = useCatalogScope();
  return useQueries({
    queries: branchIds.map((branchId) => ({
      ...scheduleQuery(client, scope, branchId),
      enabled,
      throwOnError: false,
    })),
  });
}

/** Replaces ALL the weekly slots of the branch. A 422 on `slots` (overlap) is shown by the editor. */
export function usePutBranchSchedule(branchId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (body: WeeklyScheduleInput) =>
      unwrap(
        client.PUT(
          "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/schedule",
          {
            params: {
              path: { ...path, branch_id: branchId },
              header: CSRF,
            },
            body,
          },
        ),
      ),
    meta: { silent: true },
    // A professional's effective hours are cut by the branch's, so theirs in this branch go stale too.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: catalogKeys.schedule(organizationId, companyId, branchId),
        }),
        queryClient.invalidateQueries({
          queryKey: professionalKeys.branchSchedules(organizationId, companyId, branchId),
        }),
      ]),
  });
}
