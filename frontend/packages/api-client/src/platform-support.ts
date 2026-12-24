import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./api-error";
import { unwrap } from "./client";
import { CSRF, platformCall } from "./platform-call";
import { useApiClient } from "./query";
import type { components } from "./schema";

export type PlatformSupportGrant = components["schemas"]["PlatformSupportGrant"];
export type SupportDuration = 30 | 60 | 240;

const grantsKey = (organizationId: string) => ["platform", "support", organizationId] as const;

export function useSupportGrantsQuery(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: grantsKey(organizationId),
    queryFn: ({ pageParam }) =>
      platformCall(
        queryClient,
        unwrap(
          client.GET("/api/v1/platform/organizations/{organization_id}/support_grants", {
            params: {
              path: { organization_id: organizationId },
              query: { after: pageParam || undefined },
            },
          }),
        ),
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.page.next_cursor ?? undefined,
    throwOnError: false,
  });
}

/**
 * Opens a grant and asks for its one-use handoff, in one step. The answer carries a secret: it is not kept once nothing
 * observes it.
 */
export function useEnterSupportMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { reason: string; duration_minutes: SupportDuration }) => {
      const grant = await platformCall(
        queryClient,
        unwrap(
          client.POST("/api/v1/platform/organizations/{organization_id}/support_grants", {
            params: { header: CSRF, path: { organization_id: organizationId } },
            body,
          }),
        ),
      );
      const handoff = await platformCall(
        queryClient,
        unwrap(
          client.POST("/api/v1/platform/support_grants/{id}/handoff", {
            params: { header: CSRF, path: { id: grant.data.id } },
          }),
        ),
      );
      return handoff.data;
    },
    gcTime: 0,
    meta: { silent: true },
    onSettled: () => queryClient.invalidateQueries({ queryKey: grantsKey(organizationId) }),
  });
}

export function useRevokeGrantMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      platformCall(
        queryClient,
        (async () => {
          const result = await client.DELETE("/api/v1/platform/support_grants/{id}", {
            params: { header: CSRF, path: { id } },
          });
          if (!result.response.ok) throw ApiError.from(result.response, result.error);
        })(),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: grantsKey(organizationId) }),
  });
}
