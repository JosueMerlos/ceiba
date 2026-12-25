import {
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { unwrap } from "./client";
import { CSRF, platformCall } from "./platform-call";
import { platformMetricsKeys } from "./platform-metrics";
import { useApiClient } from "./query";
import type { components, paths } from "./schema";

export type PlatformOrganization = components["schemas"]["PlatformOrganization"];
export type PlatformOrganizationSummary = components["schemas"]["PlatformOrganizationSummary"];
export type NewOrganization =
  paths["/api/v1/platform/organizations"]["post"]["requestBody"]["content"]["application/json"];
export type OrganizationStatus = "active" | "suspended";

const organizations = ["platform", "organizations"] as const;
export const platformOrganizationKeys = {
  all: organizations,
  list: (q: string, status: OrganizationStatus | undefined, unacceptedOwner: boolean) =>
    [...organizations, "list", q, status ?? "all", unacceptedOwner] as const,
  detail: (id: string) => [...organizations, "detail", id] as const,
};

export function usePlatformOrganizationsQuery({
  q,
  status,
  unacceptedOwner = false,
}: {
  q: string;
  status?: OrganizationStatus;
  unacceptedOwner?: boolean;
}) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: platformOrganizationKeys.list(q, status, unacceptedOwner),
    queryFn: ({ pageParam }) =>
      platformCall(
        queryClient,
        unwrap(
          client.GET("/api/v1/platform/organizations", {
            params: {
              query: {
                q: q || undefined,
                status,
                owner_invitation: unacceptedOwner ? "unaccepted" : undefined,
                after: pageParam || undefined,
              },
            },
          }),
        ),
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.page.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
    throwOnError: false,
  });
}

export function usePlatformOrganizationQuery(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: platformOrganizationKeys.detail(id),
    queryFn: () =>
      platformCall(
        queryClient,
        unwrap(client.GET("/api/v1/platform/organizations/{id}", { params: { path: { id } } })),
      ),
    throwOnError: false,
  });
}

/** Keyed by the slug it asked about, so a late answer never describes another one. */
export function useSlugAvailabilityQuery(slug: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["platform", "slug", slug],
    enabled: slug.length > 0,
    queryFn: () =>
      platformCall(
        queryClient,
        unwrap(client.GET("/api/v1/platform/slug_availability", { params: { query: { slug } } })),
      ),
    throwOnError: false,
  });
}

export function useCreateOrganizationMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewOrganization) =>
      platformCall(
        queryClient,
        unwrap(client.POST("/api/v1/platform/organizations", { params: { header: CSRF }, body })),
      ),
    meta: { silent: true },
    // A rejection too: what the check said about the slug is stale either way.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: organizations }),
        queryClient.invalidateQueries({ queryKey: ["platform", "slug"] }),
      ]),
  });
}

export function useSetModuleMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      companyId,
      moduleKey,
      enabled,
    }: {
      companyId: string;
      moduleKey: string;
      enabled: boolean;
    }) =>
      platformCall(
        queryClient,
        unwrap(
          client.PUT(
            "/api/v1/platform/organizations/{organization_id}/companies/{company_id}/modules/{key}",
            {
              params: {
                header: CSRF,
                path: { organization_id: organizationId, company_id: companyId, key: moduleKey },
              },
              body: { enabled },
            },
          ),
        ),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: platformOrganizationKeys.detail(organizationId) }),
  });
}

/** Only active businesses have metrics, so a change of status changes them too. */
const invalidateStatus = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: organizations }),
    queryClient.invalidateQueries({ queryKey: platformMetricsKeys.all }),
  ]);

export function useSuspendMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      platformCall(
        queryClient,
        unwrap(
          client.POST("/api/v1/platform/organizations/{organization_id}/suspension", {
            params: { header: CSRF, path: { organization_id: organizationId } },
            body: { reason },
          }),
        ),
      ),
    meta: { silent: true },
    onSuccess: () => invalidateStatus(queryClient),
  });
}

export function useReactivateMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      platformCall(
        queryClient,
        unwrap(
          client.DELETE("/api/v1/platform/organizations/{organization_id}/suspension", {
            params: { header: CSRF, path: { organization_id: organizationId } },
          }),
        ),
      ),
    onSuccess: () => invalidateStatus(queryClient),
  });
}

export function useResendOwnerInvitationMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      platformCall(
        queryClient,
        unwrap(
          client.POST("/api/v1/platform/organizations/{organization_id}/owner_invitation/resend", {
            params: { header: CSRF, path: { organization_id: organizationId } },
          }),
        ),
      ),
    meta: { silent: true },
    onSettled: () => queryClient.invalidateQueries({ queryKey: organizations }),
  });
}

export function useRevokeOwnerInvitationMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      platformCall(
        queryClient,
        unwrap(
          client.DELETE("/api/v1/platform/organizations/{organization_id}/owner_invitation", {
            params: { header: CSRF, path: { organization_id: organizationId } },
          }),
        ),
      ),
    meta: { silent: true },
    onSettled: () => queryClient.invalidateQueries({ queryKey: organizations }),
  });
}
