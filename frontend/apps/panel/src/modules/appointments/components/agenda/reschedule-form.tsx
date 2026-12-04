import { isApiError } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Button, toast } from "@ceiba/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { validationMessage } from "../../../../platform/forms/api-error-messages";
import { agendaKeys, type AgendaAppointment, type AgendaProfessional } from "../../api/agenda";
import { useRescheduleAppointment } from "../../api/agenda-mutations";
import type { Branch } from "../../api/catalog";
import { useCatalogScope } from "../../api/shared";
import { dayInZone, todayInZone } from "../../lib/agenda-time";
import { createIdempotencyKeys } from "../../lib/idempotency-keys";
import { FormAlert } from "../form-alert";
import { DayAndTimeFields, ProfessionalField, useSlotSelection } from "./slot-fields";

interface RescheduleFormProps {
  branch: Branch;
  appointment: AgendaAppointment;
  professionals: readonly AgendaProfessional[];
  onBack(): void;
  onDone(): void;
}

export function RescheduleForm({
  branch,
  appointment,
  professionals,
  onBack,
  onDone,
}: RescheduleFormProps) {
  const { t } = useTranslation("appointments");
  const timeZone = branch.time_zone;
  const queryClient = useQueryClient();
  const { organizationId, companyId } = useCatalogScope();
  const [keys] = useState(() => createIdempotencyKeys());
  const move = useRescheduleAppointment(branch.id);
  const serviceIds = useMemo(
    () => appointment.services.map((line) => line.service_id),
    [appointment.services],
  );
  const today = todayInZone(timeZone);
  const selection = useSlotSelection({
    branchId: branch.id,
    serviceIds,
    initial: {
      professionalId: appointment.professional_id,
      day: dayInZone(appointment.starts_at, timeZone),
    },
    today,
  });
  // The hour was free when it was offered and is gone by the time it is saved: the list must be asked again.
  const pastHour =
    isApiError(move.error) &&
    move.error.status === 422 &&
    move.error.errors.some((item) => item.field === "starts_at" && item.code === "in_the_past");
  const invalid = pastHour ? t("agenda.form.inThePast") : validationMessage(move.error, t);

  function submit() {
    if (!selection.startsAt) return;
    const body = { starts_at: selection.startsAt, professional_id: selection.professionalId };
    move.mutate(
      { id: appointment.id, key: keys.keyFor(body), body },
      {
        onSuccess: () => {
          keys.settle();
          toast.success(t("agenda.detail.moved"));
          onDone();
        },
        onError: () => {
          void queryClient.invalidateQueries({
            queryKey: agendaKeys.availability(organizationId, companyId),
          });
        },
      },
    );
  }

  return (
    <div className="grid gap-3">
      <ProfessionalField selection={selection} professionals={professionals} />
      <DayAndTimeFields
        selection={selection}
        timeZone={timeZone}
        dayLabel={t("agenda.detail.newDate")}
      />
      {invalid ? <FormAlert>{invalid}</FormAlert> : null}
      <Button
        type="button"
        disabled={!selection.startsAt}
        loading={move.isPending}
        onClick={submit}
      >
        {t("agenda.detail.move")}
      </Button>
      <Button type="button" variant="ghost" onClick={onBack}>
        {t("agenda.detail.back")}
      </Button>
    </div>
  );
}
