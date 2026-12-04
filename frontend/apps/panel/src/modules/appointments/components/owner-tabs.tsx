import { useTranslation } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import { useState, type ReactNode } from "react";
import { apiErrorMessages } from "../../../platform/forms/api-error-messages";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { useBranchScheduleQuery, useFetchBranchSchedule, type Branch } from "../api/catalog";
import type { OwnerReads, OwnerWrites } from "../api/owners";
import { TimeOffsSection } from "./owner-sections";
import { ScheduleListEditor } from "./schedule-editor/schedule-list-editor";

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
  ownerKind: "professional" | "resource";
  /** Next to the title: which of the owner's branches is on screen. */
  switcher?: ReactNode;
  formId?: string;
  onSaved?(): void;
}) {
  const { t } = useTranslation(["appointments", "common", "errors"]);
  const [serverMessages, setServerMessages] = useState<string[]>([]);
  const fetchBranchSchedule = useFetchBranchSchedule();
  const editable = formId !== undefined;
  // The same cached query as the agenda and the branch page: the editor limits hours to what the branch opens.
  const branchSchedule = useBranchScheduleQuery(branch.id, { enabled: editable });
  const branchSlots = branchSchedule.isError ? null : branchSchedule.data?.data;

  return (
    <QueryBoundary query={slots}>
      {({ data: slotList }) => (
        <ScheduleListEditor
          // Re-seed the list when the saved week changes (its drafts are local state).
          key={slotList.map((slot) => slot.id).join(",")}
          slots={slotList}
          branchSlots={branchSlots}
          ownerKind={ownerKind}
          branchName={branch.name}
          timeZone={branch.time_zone}
          switcher={switcher}
          formId={formId}
          onDirtyChange={onDirtyChange}
          serverMessages={serverMessages}
          loadBranchSchedule={editable ? () => fetchBranchSchedule(branch.id) : undefined}
          onSave={
            editable
              ? async (payload) => {
                  await writes.saveSchedule.mutateAsync(payload).catch((error: unknown) => {
                    setServerMessages(apiErrorMessages(error, t));
                    throw error;
                  });
                  setServerMessages([]);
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
  branch,
  writes,
  formId,
  onDirtyChange,
  onAdded,
}: OwnerTabProps & {
  timeOffs: OwnerReads["timeOffs"];
  branch: Branch;
  formId: string;
  onAdded?(): void;
}) {
  return (
    <TimeOffsSection
      timeOffs={timeOffs}
      timeZone={branch.time_zone}
      canManage
      formId={formId}
      onDirtyChange={onDirtyChange}
      onCreate={async (values) => {
        await writes.createTimeOff.mutateAsync(values);
        onAdded?.();
      }}
      onDelete={(timeOff, options) => writes.deleteTimeOff.mutate(timeOff.id, options)}
    />
  );
}
