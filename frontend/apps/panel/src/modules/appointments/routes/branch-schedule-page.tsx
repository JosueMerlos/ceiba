import { useTranslation } from "@ceiba/i18n";
import { Button, FormScreen, toast } from "@ceiba/ui";
import { ChevronLeft } from "lucide-react";
import { useId, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { NotFoundPage } from "../../../platform/errors/status-pages";
import { useCan } from "../../../platform/permissions/can";
import {
  useBranchScheduleQuery,
  useCompanyBranchesQuery,
  usePutBranchSchedule,
} from "../api/catalog";
import { EmptyState } from "../../../platform/ui/empty-state";
import { ScheduleSection } from "../components/owner-sections";
import { ScheduleListEditor } from "../components/schedule-editor/schedule-list-editor";
import { LeaveConfirm } from "../../../platform/ui/leave-confirm";
import { useLeaveGuard } from "../../../platform/ui/use-leave-guard";
import type { SaveSchedule } from "../api/owners";
import type { WeeklyScheduleSlot } from "../api/shared";
import { apiErrorMessages } from "../../../platform/forms/api-error-messages";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { useFormDialogLabels } from "../../../platform/ui/use-form-dialog-labels";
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
  const compact = useCompactScreen();

  if (compact && canManage) {
    return (
      <QueryBoundary query={schedule}>
        {({ data }) => (
          <CompactScheduleScreen
            branchId={branchId}
            branchName={branchName}
            timeZone={timeZone}
            slots={data}
            put={put}
          />
        )}
      </QueryBoundary>
    );
  }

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

/**
 * A phone edits the branch's week as a list of days over the whole screen: each slot opens its sheet, the total is
 * announced as it changes and «Guardar horario» stays at the bottom. Closing returns to the branch's detail.
 */
function CompactScheduleScreen({
  branchId,
  branchName,
  timeZone,
  slots,
  put,
}: {
  branchId: string;
  branchName: string;
  timeZone: string;
  slots: WeeklyScheduleSlot[];
  put: SaveSchedule;
}) {
  const { t } = useTranslation(["appointments", "errors"]);
  const labels = useFormDialogLabels();
  const formId = useId();
  const [dirty, setDirty] = useState(false);
  const [serverMessages, setServerMessages] = useState<string[]>([]);
  const guard = useLeaveGuard();
  const navigate = useNavigate();
  const pushed = (useLocation().state as { pushed?: boolean } | null)?.pushed === true;
  // Opened from the branch's detail it goes back there; from a link it replaces itself with the detail.
  const leave = () => {
    if (!pushed) return guard.leaveTo(`/branches/${branchId}`);
    guard.markLeaving();
    void navigate(-1);
  };

  return (
    <>
      <FormScreen
        open
        onOpenChange={(open) => {
          if (!open) leave();
        }}
        {...labels.plain}
        screenLabels={labels.screen}
        dirty={dirty}
        title={t("catalog.branchSchedule.title")}
        description={branchName}
        footer={
          <Button type="submit" form={formId} loading={put.isPending}>
            {t("catalog.schedule.save")}
          </Button>
        }
      >
        <ScheduleListEditor
          slots={slots}
          formId={formId}
          onSave={async (payload) => {
            await put.mutateAsync(payload).catch((error: unknown) => {
              setServerMessages(apiErrorMessages(error, t));
              throw error;
            });
            toast.success(t("catalog.schedule.saved"));
            leave();
          }}
          onDirtyChange={(next) => {
            setDirty(next);
            guard.setDirty(next);
          }}
          serverMessages={serverMessages}
          branchName={branchName}
          timeZone={timeZone}
          compact
          showTotal
        />
      </FormScreen>
      <LeaveConfirm blocker={guard.blocker} />
    </>
  );
}
