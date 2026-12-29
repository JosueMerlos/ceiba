import { useTranslation } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import { useState, type ReactNode } from "react";
import { apiErrorMessages } from "../../../platform/forms/api-error-messages";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { useBranchWeek, useFetchBranchSchedule, type Branch } from "../api/catalog";
import type { OwnerReads, OwnerWrites } from "../api/owners";
import type { OwnerKind } from "../lib/effective-schedule";
import { todayInZone } from "../lib/agenda-time";
import { useOwnerHours } from "../lib/use-owner-hours";
import { useOwnerAccess } from "./owner-sections";
import { scheduleErrorsByDay, type ScheduleErrors } from "../lib/schedule";
import { TimeOffsSection } from "./owner-sections";
import { useCompactScreen } from "../../../platform/ui/use-compact-screen";
import { ScheduleListEditor } from "./schedule-editor/schedule-list-editor";

const NO_ERRORS: ScheduleErrors = { byDay: new Map(), general: [] };

interface OwnerTabProps {
  /** Held by the modal, which shows their progress in the footer. */
  writes: OwnerWrites;
  onDirtyChange(dirty: boolean): void;
}

/**
 * The weekly hours of a professional or a resource in one branch, inside a modal, as a list of days. With `formId` the
 * list is the modal's form and the footer saves it; without it the hours are only shown.
 */
export function OwnerScheduleTab({
  slots,
  writes,
  branch,
  ownerKind,
  switcher,
  formId,
  onDirtyChange,
  onSaved,
}: OwnerTabProps & {
  slots: OwnerReads["schedule"];
  branch: Branch;
  ownerKind: OwnerKind;
  /** Next to the title: which of the owner's branches is on screen. */
  switcher?: ReactNode;
  formId?: string;
  onSaved?(): void;
}) {
  const { t } = useTranslation(["appointments", "common", "errors"]);
  const [serverErrors, setServerErrors] = useState<ScheduleErrors>(NO_ERRORS);
  const fetchBranchSchedule = useFetchBranchSchedule();
  const editable = formId !== undefined;
  // The same cached query as the agenda and the branch page: the editor limits hours to what the branch opens.
  const branchWeek = useBranchWeek(branch.id, { enabled: editable });
  const compact = useCompactScreen();

  return (
    <QueryBoundary query={slots}>
      {({ data: slotList }) => (
        <ScheduleListEditor
          // Re-seed the list when the saved week changes (its drafts are local state).
          key={slotList.map((slot) => slot.id).join(",")}
          slots={slotList}
          branchWeek={branchWeek}
          ownerKind={ownerKind}
          branchName={branch.name}
          timeZone={branch.time_zone}
          compact={compact}
          switcher={switcher}
          formId={formId}
          onDirtyChange={onDirtyChange}
          serverMessages={serverErrors.general}
          serverDayMessages={serverErrors.byDay}
          loadBranchSchedule={editable ? () => fetchBranchSchedule(branch.id) : undefined}
          onSave={
            editable
              ? async (payload) => {
                  await writes.saveSchedule.mutateAsync(payload).catch((error: unknown) => {
                    setServerErrors(
                      scheduleErrorsByDay(error, payload, (failure) =>
                        apiErrorMessages(failure, t),
                      ),
                    );
                    throw error;
                  });
                  setServerErrors(NO_ERRORS);
                  toast.success(t("catalog.schedule.saved"));
                  onSaved?.();
                }
              : undefined
          }
        />
      )}
    </QueryBoundary>
  );
}

/** The absences of a professional or a resource in one branch: the footer adds the one typed in, removing is immediate. */
export function OwnerTimeOffsTab({
  timeOffs,
  schedule,
  ownerKind,
  initialDay,
  onBlockedChange,
  switcher,
  branch,
  writes,
  formId,
  onDirtyChange,
  onAdded,
}: OwnerTabProps & {
  timeOffs: OwnerReads["timeOffs"];
  /** The owner's hours, which limit the ones an absence can be picked from. */
  schedule: OwnerReads["schedule"];
  ownerKind: OwnerKind;
  /** Null when nothing should read as about to be recorded; absent, today in the branch. */
  initialDay?: null;
  switcher: ReactNode;
  onBlockedChange?(blocked: boolean): void;
  branch: Branch;
  formId: string;
  onAdded?(): void;
}) {
  const hours = useOwnerHours({
    schedule,
    branchId: branch.id,
    ownerKind,
    enabled: useOwnerAccess().scheduleRead,
  });
  return (
    <TimeOffsSection
      timeOffs={timeOffs}
      branchId={branch.id}
      timeZone={branch.time_zone}
      formId={formId}
      ownerKind={ownerKind}
      hours={hours}
      initialDay={initialDay === null ? null : todayInZone(branch.time_zone)}
      switcher={switcher}
      onDirtyChange={onDirtyChange}
      onBlockedChange={onBlockedChange}
      onCreate={async (values) => {
        await writes.createTimeOff.mutateAsync(values);
        onAdded?.();
      }}
      onDelete={(timeOff, options) => writes.deleteTimeOff.mutate(timeOff.id, options)}
    />
  );
}
