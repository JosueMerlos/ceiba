import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "./client";
import { CSRF, platformCall } from "./platform-call";
import { platformMetricsKeys, platformOrganizationKeys } from "./platform-keys";
import { useApiClient } from "./query";
import type { components } from "./schema";

export type PlatformMetrics = components["schemas"]["PlatformMetrics"];
export type PlatformBusinessMetrics = components["schemas"]["PlatformBusinessMetrics"];
export type PlatformMetricsFigures = components["schemas"]["PlatformMetricsFigures"];
export type PlatformMetricsWeek = components["schemas"]["PlatformMetricsWeek"];
export type PlatformOrganizationMetrics = components["schemas"]["PlatformOrganizationMetrics"];
export type MetricsPeriod = components["schemas"]["PlatformMetricsPeriod"]["key"];

export { platformMetricsKeys };

export function usePlatformMetricsQuery(period: MetricsPeriod) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: platformMetricsKeys.list(period),
    queryFn: () =>
      platformCall(
        queryClient,
        unwrap(client.GET("/api/v1/platform/metrics", { params: { query: { period } } })),
      ),
    placeholderData: keepPreviousData,
    throwOnError: false,
  });
}

export function usePlatformOrganizationMetricsQuery(id: string, period: MetricsPeriod) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: platformMetricsKeys.detail(id, period),
    queryFn: () =>
      platformCall(
        queryClient,
        unwrap(
          client.GET("/api/v1/platform/organizations/{organization_id}/metrics", {
            params: { path: { organization_id: id }, query: { period } },
          }),
        ),
      ),
    // Another period of the same business stays on screen while loading; another business never does.
    placeholderData: (previous, query) => (query?.queryKey[3] === id ? previous : undefined),
    throwOnError: false,
  });
}

/** `null` removes the declared figure. */
export function useNoShowBaselineMutation(organizationId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const params = { header: CSRF, path: { organization_id: organizationId } };
  return useMutation({
    mutationFn: (percent: number | null) =>
      platformCall<unknown>(
        queryClient,
        percent === null
          ? unwrap(
              client.DELETE("/api/v1/platform/organizations/{organization_id}/no_show_baseline", {
                params,
              }),
            )
          : unwrap(
              client.PUT("/api/v1/platform/organizations/{organization_id}/no_show_baseline", {
                params,
                body: { percent },
              }),
            ),
      ),
    meta: { silent: true },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: platformMetricsKeys.all }),
        queryClient.invalidateQueries({
          queryKey: platformOrganizationKeys.detail(organizationId),
        }),
      ]),
  });
}
