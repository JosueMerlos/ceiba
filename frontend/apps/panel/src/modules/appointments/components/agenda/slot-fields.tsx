import { useTranslation } from "@ceiba/i18n";
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ceiba/ui";
import { useId, useMemo, useState } from "react";
import { useFreeSlots } from "../../api/agenda-availability";
import type { AgendaProfessional } from "../../api/agenda";
import { BranchDatePicker } from "../../../../platform/forms/branch-fields";
import type { PlainDate } from "../../lib/agenda-time";
import { SlotPicker } from "./slot-picker";

interface SlotSelectionOptions {
  branchId: string;
  serviceIds: readonly string[];
  initial: { professionalId: string; day: PlainDate };
  /** Today at the branch: the form never opens before it. */
  today: PlainDate;
}

/** Who, which day and at what time: changing the person or the day discards the chosen time. */
export function useSlotSelection({ branchId, serviceIds, initial, today }: SlotSelectionOptions) {
  const [professionalId, setProfessionalId] = useState(initial.professionalId);
  const [day, setDay] = useState(initial.day < today ? today : initial.day);
  const [wanted, setWanted] = useState<string | null>(null);
  const availability = useFreeSlots({
    branchId,
    serviceIds,
    professionalId,
    from: day,
    to: day,
  });
  const free = availability.data?.data;

  // Only what the engine offers: a start over the appointment itself, outside hours or over another booking is not free.
  const starts = useMemo(() => (free ?? []).map((slot) => slot.starts_at), [free]);

  const startsAt = starts.find((start) => Date.parse(start) === Date.parse(wanted ?? "")) ?? null;
  return {
    professionalId,
    day,
    today,
    starts,
    startsAt,
    availability,
    choose: setWanted,
    changeProfessional(next: string) {
      setProfessionalId(next);
      setWanted(null);
    },
    changeDay(next: string) {
      if (next) setDay(next);
      setWanted(null);
    },
  };
}

export type SlotSelection = ReturnType<typeof useSlotSelection>;

export function ProfessionalField({
  selection,
  professionals,
}: {
  selection: SlotSelection;
  professionals: readonly AgendaProfessional[];
}) {
  const { t } = useTranslation("appointments");
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{t("agenda.form.professional")}</Label>
      <Select value={selection.professionalId} onValueChange={selection.changeProfessional}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {professionals.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              {person.display_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function DayAndTimeFields({
  selection,
  timeZone,
  dayLabel,
}: {
  selection: SlotSelection;
  timeZone: string;
  dayLabel: string;
}) {
  const id = useId();
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{dayLabel}</Label>
        <BranchDatePicker
          id={id}
          value={selection.day}
          onChange={selection.changeDay}
          timeZone={timeZone}
          min={selection.today}
        />
      </div>
      <SlotPicker
        starts={selection.starts}
        value={selection.startsAt}
        onChange={selection.choose}
        timeZone={timeZone}
        isLoading={selection.availability.isPending}
        failed={selection.availability.isError}
      />
    </>
  );
}
