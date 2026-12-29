import { unwrap, useApiClient, type components } from "@ceiba/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  allPages,
  APPOINTMENTS_BASE as BASE,
  CATALOG_FILTER_QUERY,
  CSRF,
  LIST_PAGE,
  useCatalogScope,
  type CatalogFilter,
  type CatalogPlace,
  type CatalogScope,
  type RestoreTarget,
  type TimeOffInput,
  type WeeklyScheduleInput,
} from "./shared";

type Schemas = components["schemas"];
export type Resource = Schemas["Resource"];
export type ResourceInput = Schemas["ResourceInput"];
export type ResourcePatch = Schemas["ResourcePatch"];
export type ResourceKind = Resource["kind"];

/** The contract's own enum, in the order the form offers it. */
export const RESOURCE_KINDS: readonly ResourceKind[] = ["chair", "room", "equipment"];

export const resourceKeys = {
  all: (org: string, company: string, branch: string) =>
    ["catalog", "resources", org, company, branch] as const,
  schedule: (org: string, company: string, branch: string, resource: string) =>
    ["catalog", "resource-schedule", org, company, branch, resource] as const,
  timeOffs: (org: string, company: string, branch: string, resource: string) =>
    ["catalog", "resource-time-offs", org, company, branch, resource] as const,
};

type Client = ReturnType<typeof useApiClient>;

// The agenda's queries live under the prefixes the mutations below invalidate, so an edit here reaches it.
export function everyResourceQuery(
  client: Client,
  { organizationId, companyId, path }: CatalogScope,
  branchId: string,
) {
  return {
    queryKey: [...resourceKeys.all(organizationId, companyId, branchId), "every-page"] as const,
    queryFn: () =>
      allPages((query) =>
        unwrap(
          client.GET(`${BASE}/branches/{branch_id}/resources`, {
            params: { path: { ...path, branch_id: branchId }, query },
          }),
        ),
      ),
  };
}

export function resourceScheduleQuery(
  client: Client,
  { organizationId, companyId, path }: CatalogScope,
  branchId: string,
  resourceId: string,
) {
  return {
    queryKey: resourceKeys.schedule(organizationId, companyId, branchId, resourceId),
    queryFn: () =>
      unwrap(
        client.GET(`${BASE}/branches/{branch_id}/resources/{resource_id}/schedule`, {
          params: { path: { ...path, branch_id: branchId, resource_id: resourceId } },
        }),
      ),
  };
}

export function everyResourceTimeOffQuery(
  client: Client,
  { organizationId, companyId, path }: CatalogScope,
  branchId: string,
  resourceId: string,
) {
  return {
    queryKey: [
      ...resourceKeys.timeOffs(organizationId, companyId, branchId, resourceId),
      "every-page",
    ] as const,
    queryFn: () =>
      allPages((query) =>
        unwrap(
          client.GET(`${BASE}/branches/{branch_id}/resources/{resource_id}/time_offs`, {
            params: { path: { ...path, branch_id: branchId, resource_id: resourceId }, query },
          }),
        ),
      ),
  };
}

/** One page of the branch's resources. Without a filter, all those not archived (active and paused). */
export function useResourcesQuery(branchId: string | undefined, filter?: CatalogFilter) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  const all = resourceKeys.all(organizationId, companyId, branchId ?? "");
  return useQuery({
    queryKey: filter ? ([...all, "list", filter] as const) : all,
    queryFn: () =>
      unwrap(
        client.GET(`${BASE}/branches/{branch_id}/resources`, {
          params: {
            path: { ...path, branch_id: branchId! },
            query: { ...(filter ? CATALOG_FILTER_QUERY[filter] : {}), ...LIST_PAGE },
          },
        }),
      ),
    enabled: !!branchId,
  });
}

/** One resource of the branch, whatever its state: for a link to one outside the list's current filter. */
export function useResourceQuery(
  branchId: string,
  id: string | undefined,
  { enabled = true } = {},
) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: [...resourceKeys.all(organizationId, companyId, branchId), "one", id] as const,
    queryFn: () =>
      unwrap(
        client.GET(`${BASE}/branches/{branch_id}/resources/{resource_id}`, {
          params: { path: { ...path, branch_id: branchId, resource_id: id! } },
        }),
      ),
    enabled: enabled && id !== undefined,
  });
}

/** Refreshes the branch's resources in the current scope, or those of `at` when the change ran in another one. */
function useInvalidateResources(branchId: string) {
  const queryClient = useQueryClient();
  const { path } = useCatalogScope();
  return (at: CatalogPlace = { path, branchId }) =>
    queryClient.invalidateQueries({
      queryKey: resourceKeys.all(
        at.path.organization_id,
        at.path.company_id,
        at.branchId ?? branchId,
      ),
    });
}

export function useCreateResource(branchId: string) {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateResources(branchId);
  return useMutation({
    mutationFn: (body: ResourceInput) =>
      unwrap(
        client.POST(`${BASE}/branches/{branch_id}/resources`, {
          params: { path: { ...path, branch_id: branchId }, header: CSRF },
          body,
        }),
      ),
    meta: { silent: true },
    onSuccess: () => invalidate(),
  });
}

export function useUpdateResource(branchId: string) {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateResources(branchId);
  return useMutation({
    mutationFn: ({
      id,
      body,
      at = { path, branchId },
    }: {
      id: string;
      body: ResourcePatch;
      /** The place to send it to when it is not the current scope. */
      at?: CatalogPlace;
    }) =>
      unwrap(
        client.PATCH(`${BASE}/branches/{branch_id}/resources/{resource_id}`, {
          params: {
            path: { ...at.path, branch_id: at.branchId ?? branchId, resource_id: id },
            header: CSRF,
          },
          body,
        }),
      ),
    meta: { silent: true },
    onSuccess: (_data, { at }) => invalidate(at),
  });
}

export function useArchiveResource(branchId: string) {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateResources(branchId);
  return useMutation({
    mutationFn: async (id: string): Promise<CatalogPlace> => {
      await unwrap(
        client.DELETE(`${BASE}/branches/{branch_id}/resources/{resource_id}`, {
          params: { path: { ...path, branch_id: branchId, resource_id: id }, header: CSRF },
        }),
      );
      return { path, branchId };
    },
    onSuccess: (place) => invalidate(place),
  });
}

/** Back from the archive with the `active` it had. */
export function useRestoreResource(branchId: string) {
  const client = useApiClient();
  const { path } = useCatalogScope();
  const invalidate = useInvalidateResources(branchId);
  return useMutation({
    mutationFn: ({ id, at = { path, branchId } }: RestoreTarget) =>
      unwrap(
        client.POST(`${BASE}/branches/{branch_id}/resources/{resource_id}/restore`, {
          params: {
            path: { ...at.path, branch_id: at.branchId ?? branchId, resource_id: id },
            header: CSRF,
          },
        }),
      ),
    onSuccess: (_data, { at }) => invalidate(at),
  });
}

export function useResourceScheduleQuery(
  branchId: string,
  resourceId: string,
  { enabled = true } = {},
) {
  const client = useApiClient();
  const scope = useCatalogScope();
  return useQuery({
    ...resourceScheduleQuery(client, scope, branchId, resourceId),
    enabled,
    throwOnError: false,
  });
}

/** Replaces ALL the weekly slots of the resource. */
export function usePutResourceSchedule(branchId: string, resourceId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (body: WeeklyScheduleInput) =>
      unwrap(
        client.PUT(`${BASE}/branches/{branch_id}/resources/{resource_id}/schedule`, {
          params: {
            path: { ...path, branch_id: branchId, resource_id: resourceId },
            header: CSRF,
          },
          body,
        }),
      ),
    meta: { silent: true },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: resourceKeys.schedule(organizationId, companyId, branchId, resourceId),
      }),
  });
}

export function useResourceTimeOffsQuery(
  branchId: string,
  resourceId: string,
  { enabled = true } = {},
) {
  const client = useApiClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useQuery({
    queryKey: resourceKeys.timeOffs(organizationId, companyId, branchId, resourceId),
    queryFn: async () => ({
      // Every page: the next absence may not be on the first one.
      data: await allPages((query) =>
        unwrap(
          client.GET(`${BASE}/branches/{branch_id}/resources/{resource_id}/time_offs`, {
            params: { path: { ...path, branch_id: branchId, resource_id: resourceId }, query },
          }),
        ),
      ),
    }),
    enabled,
    throwOnError: false,
  });
}

export function useCreateResourceTimeOff(branchId: string, resourceId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (body: TimeOffInput) =>
      unwrap(
        client.POST(`${BASE}/branches/{branch_id}/resources/{resource_id}/time_offs`, {
          params: {
            path: { ...path, branch_id: branchId, resource_id: resourceId },
            header: CSRF,
          },
          body,
        }),
      ),
    meta: { silent: true },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: resourceKeys.timeOffs(organizationId, companyId, branchId, resourceId),
      }),
  });
}

export function useDeleteResourceTimeOff(branchId: string, resourceId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { organizationId, companyId, path } = useCatalogScope();
  return useMutation({
    mutationFn: (timeOffId: string) =>
      unwrap(
        client.DELETE(
          `${BASE}/branches/{branch_id}/resources/{resource_id}/time_offs/{resource_time_off_id}`,
          {
            params: {
              path: {
                ...path,
                branch_id: branchId,
                resource_id: resourceId,
                resource_time_off_id: timeOffId,
              },
              header: CSRF,
            },
          },
        ),
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: resourceKeys.timeOffs(organizationId, companyId, branchId, resourceId),
      }),
  });
}
