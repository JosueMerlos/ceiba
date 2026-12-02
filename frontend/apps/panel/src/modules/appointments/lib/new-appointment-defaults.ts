import type { AgendaSlot } from "../components/agenda-view/types";
import type { AgendaMode } from "./agenda-lens";

/**
 * Who a new appointment starts with: the professional whose column was clicked, or whose week is on screen, provided they
 * can be booked. Null means anyone: no one was pointed at.
 */
export function newAppointmentProfessional({
  mode,
  slot,
  weekProfessionalId,
  professionals,
}: {
  mode: AgendaMode;
  slot: AgendaSlot | null;
  weekProfessionalId: string | null;
  professionals: readonly { id: string }[];
}): string | null {
  const pointedAt =
    mode === "professionals" ? slot?.resourceId : mode === "week" ? weekProfessionalId : null;
  return professionals.find((person) => person.id === pointedAt)?.id ?? null;
}

/** The "booked" notice: it offers to book another one, which only the agenda that opened it can do. */
export const BOOKED_TOAST_ID = "appointment-booked";
