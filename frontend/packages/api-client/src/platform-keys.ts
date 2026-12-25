// The query keys of the back-office, apart from their hooks: a change in one resource refreshes another's.
import type { MetricsPeriod } from "./platform-metrics";
import type { OrganizationStatus } from "./platform-organizations";

const organizations = ["platform", "organizations"] as const;
export const platformOrganizationKeys = {
  all: organizations,
  list: (q: string, status: OrganizationStatus | undefined, unacceptedOwner: boolean) =>
    [...organizations, "list", q, status ?? "all", unacceptedOwner] as const,
  detail: (id: string) => [...organizations, "detail", id] as const,
};

const metrics = ["platform", "metrics"] as const;
export const platformMetricsKeys = {
  all: metrics,
  list: (period: MetricsPeriod) => [...metrics, "list", period] as const,
  detail: (id: string, period: MetricsPeriod) => [...metrics, "detail", id, period] as const,
};
