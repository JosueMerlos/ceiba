import { useNavigate } from "react-router";
import { useContextSelection } from "../../../platform/context/context-provider";
import { useMe } from "../../../platform/me/me-provider";
import { useCompanyBranchesQuery } from "../api/catalog";
import { dayInZone } from "./agenda-time";
import { DEFAULT_TIME_ZONE } from "./time-zones";

/**
 * Opens the agenda on the day of an instant, in the branch it belongs to when the viewer can see that branch (switching
 * the context to it); otherwise in the current context. The day is read in that branch's zone, never the browser's.
 */
export function useOpenAgenda() {
  const navigate = useNavigate();
  const { context } = useMe();
  const { switchContext } = useContextSelection();
  const branches = useCompanyBranchesQuery();

  return (branchId: string, startsAt: string) => {
    const target = branches.data?.data.find((branch) => branch.id === branchId);
    const zone = target?.time_zone ?? context.branch?.time_zone ?? DEFAULT_TIME_ZONE;
    // Switching drops every cached query: only when the agenda would otherwise open on another branch.
    if (target && target.id !== context.branch?.id && context.organization && context.company) {
      switchContext({
        organization_id: context.organization.id,
        company_id: context.company.id,
        branch_id: target.id,
      });
    }
    void navigate(`/agenda?date=${dayInZone(startsAt, zone)}`);
  };
}
