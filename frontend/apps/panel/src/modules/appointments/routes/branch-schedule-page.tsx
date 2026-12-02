import { useTranslation } from "@ceiba/i18n";
import { ChevronLeft } from "lucide-react";
import { Link, useParams } from "react-router";
import { NotFoundPage } from "../../../platform/errors/status-pages";
import { useCan } from "../../../platform/permissions/can";
import {
  useBranchScheduleQuery,
  useCompanyBranchesQuery,
  usePutBranchSchedule,
} from "../api/catalog";
import { EmptyState } from "../../../platform/ui/empty-state";
import { ScheduleSection } from "../components/owner-sections";
import { QueryBoundary } from "../../../platform/ui/query-boundary";

export function BranchSchedulePage() {
  const { branchId } = useParams();
  const branches = useCompanyBranchesQuery();

  return (
    <QueryBoundary query={branches}>
      {({ data: list }) => {
        // The branch must belong to the working company: any other id is "not found", like the API would answer.
        const branch = list.find((item) => item.id === branchId);
        if (!branch) return <NotFoundPage />;
        return (
          <BranchScheduleScreen
            branchId={branch.id}
            branchName={branch.name}
            timeZone={branch.time_zone}
          />
        );
      }}
    </QueryBoundary>
  );
}

function BranchScheduleScreen({
  branchId,
  branchName,
  timeZone,
}: {
  branchId: string;
  branchName: string;
  timeZone: string;
}) {
  const { t } = useTranslation("appointments");
  const canManage = useCan()("appointments.schedule.manage");
  const schedule = useBranchScheduleQuery(branchId);
  const put = usePutBranchSchedule(branchId);

  const heading = (
    <>
      <nav
        aria-label={t("catalog.branchSchedule.trail")}
        className="mb-2.5 flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground"
      >
        <Link to="/branches" className="flex items-center gap-1 font-semibold text-primary">
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          {t("catalog.branchSchedule.branches")}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{branchName}</span>
      </nav>
      <h1 className="font-display text-[28px] leading-tight font-semibold tracking-[-0.01em]">
        {t("catalog.branchSchedule.title")}
      </h1>
    </>
  );

  return (
    <ScheduleSection
      slots={schedule}
      save={canManage ? put : undefined}
      heading={heading}
      timeZone={timeZone}
      notice={
        schedule.isSuccess && schedule.data.data.length === 0 ? (
          <EmptyState
            title={t("catalog.branchSchedule.empty.title")}
            description={t("catalog.branchSchedule.empty.description")}
          />
        ) : null
      }
    />
  );
}
