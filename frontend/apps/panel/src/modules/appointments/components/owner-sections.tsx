import { useTranslation } from "@ceiba/i18n";
import { toast } from "@ceiba/ui";
import type { UseQueryResult } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { apiErrorMessages } from "../../../platform/forms/api-error-messages";
import { useCan } from "../../../platform/permissions/can";
import { useBranchWeek, type Branch } from "../api/catalog";
import type { OwnerApi, SaveSchedule } from "../api/owners";
import type { TimeOff, TimeOffInput, WeeklyScheduleSlot } from "../api/shared";
import type { OwnerKind } from "../lib/effective-schedule";
import type { OwnerHours } from "../lib/use-owner-hours";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { TimeOffForm } from "./time-off-form";
import { TimeOffsList } from "./time-offs-list";
import { ScheduleEditor, type ScheduleEditorProps } from "./schedule-editor/schedule-editor";
import { ScheduleSummary } from "./schedule-summary";

/** A titled block of a context panel; `region` + name makes it addressable for keyboard and screen-reader users. */
export function PanelSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-3 border-t pt-4">
      <div className="grid gap-1">
        <h3 id={headingId} className="font-display text-base font-semibold">
          {title}
        </h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

interface ScheduleSectionProps extends Pick<
  ScheduleEditorProps,
  "heading" | "notice" | "timeZone"
> {
  slots: UseQueryResult<{ data: WeeklyScheduleSlot[] }>;
  /** Absent: the hours are only shown. */
  save?: SaveSchedule;
}

/** A branch's weekly hours as blocks: loads, edits and shows the server's 422. */
export function ScheduleSection({ slots, save, ...layout }: ScheduleSectionProps) {
  const { t } = useTranslation(["appointments", "common", "errors"]);
  const [serverMessages, setServerMessages] = useState<string[]>([]);

  return (
    <QueryBoundary query={slots}>
      {({ data: slotList }) => (
        <ScheduleEditor
          // Re-seed the editor when the saved week changes (its drafts are local state).
          key={slotList.map((slot) => slot.id).join(",")}
          slots={slotList}
          {...layout}
          serverMessages={serverMessages}
          onSave={
            save
              ? async (payload) => {
                  // The editor stays in edit when this rejects; the reason is shown through serverMessages.
                  await save.mutateAsync(payload).catch((error: unknown) => {
                    setServerMessages(apiErrorMessages(error, t));
                    throw error;
                  });
                  setServerMessages([]);
                  toast.success(t("catalog.schedule.saved"));
                }
              : undefined
          }
        />
      )}
    </QueryBoundary>
  );
}

type TimeOffsSectionProps = {
  timeOffs: UseQueryResult<{ data: TimeOff[] }>;
  timeZone: string;
} & (
  | { canManage: false }
  | {
      canManage: true;
      onCreate(values: TimeOffInput): Promise<unknown>;
      onDelete(timeOff: TimeOff, options: { onSuccess(): void }): void;
      /** The modal's form: the footer adds the absence. */
      formId: string;
      ownerKind: OwnerKind;
      hours: OwnerHours;
      initialDay: string | null;
      /** Which branch's absences these are, next to the zone they are kept in. */
      switcher: ReactNode;
      onBlockedChange?(blocked: boolean): void;
      onDirtyChange?(dirty: boolean): void;
    }
);

/** "Managua" out of "America/Managua": how people name the time they live in. */
const cityOf = (timeZone: string) => timeZone.split("/").at(-1)!.replaceAll("_", " ");

/** Absences of one owner in one branch: list, add and remove, always in the branch's zone. */
export function TimeOffsSection(props: TimeOffsSectionProps) {
  const { t } = useTranslation("appointments");
  const write = props.canManage ? props : null;

  return (
    <QueryBoundary query={props.timeOffs}>
      {({ data: list }) => (
        <div className="grid gap-4">
          {write ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {write.switcher}
              <p className="text-[0.8125rem] text-muted-foreground">
                {t("catalog.timeOffs.branchHint", { city: cityOf(props.timeZone) })}
              </p>
            </div>
          ) : null}
          <TimeOffsList
            timeOffs={list}
            timeZone={props.timeZone}
            canManage={write !== null}
            onDelete={(timeOff) =>
              write?.onDelete(timeOff, {
                onSuccess: () => toast.success(t("catalog.timeOffs.removed")),
              })
            }
          />
          {write ? (
            <TimeOffForm
              timeZone={props.timeZone}
              formId={write.formId}
              ownerKind={write.ownerKind}
              hours={write.hours}
              initialDay={write.initialDay}
              onDirtyChange={write.onDirtyChange}
              onBlockedChange={write.onBlockedChange}
              onSubmit={async (values) => {
                await write.onCreate(values);
                toast.success(t("catalog.timeOffs.added"));
              }}
            />
          ) : null}
        </div>
      )}
    </QueryBoundary>
  );
}

/** What the user may read and change of an owner's hours and absences; the queries stay off for what they cannot read. */
export function useOwnerAccess() {
  const can = useCan();
  return {
    scheduleRead: can("appointments.schedule.read"),
    scheduleManage: can("appointments.schedule.manage"),
    timeOffRead: can("appointments.time_off.read"),
    timeOffManage: can("appointments.time_off.manage"),
  };
}

/** Hours and absences of an owner in one branch, read only; each section shows only if its read permission is held. */
export function OwnerBranchReadSections({
  api,
  ownerId,
  branch,
  ownerKind,
}: {
  api: OwnerApi;
  ownerId: string;
  branch: Branch;
  ownerKind: OwnerKind;
}) {
  const { t } = useTranslation("appointments");
  const { scheduleRead, timeOffRead } = useOwnerAccess();
  const schedule = api.useSchedule(branch.id, ownerId, { enabled: scheduleRead });
  // The branch's week, from the same cache the agenda and the editor use: what makes the owner's week effective.
  const branchWeek = useBranchWeek(branch.id, { enabled: scheduleRead });
  const timeOffs = api.useTimeOffs(branch.id, ownerId, { enabled: timeOffRead });
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] items-start gap-x-6 gap-y-4">
      {scheduleRead ? (
        <RecordSection title={t("catalog.schedule.title")}>
          {/* The record is too narrow for the hour grid: the week reads as a summary by day. */}
          <QueryBoundary query={schedule}>
            {({ data: slots }) => (
              <ScheduleSummary slots={slots} branchWeek={branchWeek} ownerKind={ownerKind} />
            )}
          </QueryBoundary>
        </RecordSection>
      ) : null}
      {timeOffRead ? (
        <RecordSection title={t("catalog.timeOffs.upcomingTitle")}>
          <QueryBoundary query={timeOffs}>
            {({ data: list }) => (
              <TimeOffsList
                timeOffs={upcoming(list)}
                timeZone={branch.time_zone}
                canManage={false}
                onDelete={() => {}}
                plain
              />
            )}
          </QueryBoundary>
        </RecordSection>
      ) : null}
    </div>
  );
}

/** The absences that are not over yet, the next one first. */
const upcoming = (timeOffs: readonly TimeOff[]) => {
  const now = Date.now();
  return timeOffs
    .filter((timeOff) => Date.parse(timeOff.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
};

function RecordSection({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid content-start gap-2">
      <h3 id={headingId} className="font-display text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}
