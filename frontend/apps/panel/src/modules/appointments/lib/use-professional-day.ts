import { useAgendaAppointments, type AgendaProfessional } from "../api/agenda";
import {
  useAgendaBranchSchedule,
  useOwnerAvailability,
  type AvailabilitySlot,
} from "../api/agenda-availability";
import { effectiveRanges } from "./effective-schedule";
import { useAgendaPermissions } from "./agenda-permissions";
import { weekdayOf, type PlainDate } from "./agenda-time";
import { dayContext } from "./new-appointment-model";

/**
 * What surrounds the chosen hour in that professional's day. It asks on its own: the agenda behind the modal may show
 * another day. A failure only costs this detail.
 */
export function useProfessionalDay({
  branchId,
  timeZone,
  day,
  chosen,
  professional,
}: {
  branchId: string;
  timeZone: string;
  day: PlainDate;
  chosen: AvailabilitySlot | null;
  professional: AgendaProfessional | null;
}) {
  const permissions = useAgendaPermissions();
  const ownerId = chosen?.professional_id;
  const appointments = useAgendaAppointments(branchId, day, day, {
    professionalId: ownerId,
    enabled: !!ownerId && permissions.readsBranch,
    throwOnError: false,
  });
  const owners = useOwnerAvailability(
    branchId,
    "professional",
    ownerId ? [ownerId] : [],
    permissions.readsSchedules && permissions.readsAbsences,
  );
  const schedule = useAgendaBranchSchedule(branchId, permissions.readsSchedules).data?.data;
  if (!chosen) return null;

  const own = owners.get(chosen.professional_id);
  return dayContext({
    chosen,
    timeZone,
    // After a failed refresh the last answer may be missing a booking.
    appointments: appointments.isSuccess ? appointments.data.data : null,
    openings:
      own && schedule ? effectiveRanges(schedule, own.slots, "professional", weekdayOf(day)) : null,
    timeOffs: own?.timeOffs ?? null,
    worksElsewhere: !professional || professional.branch_ids.length > 1,
  });
}
