import { NO_RESOURCE, type AgendaAppointment } from "./agenda-model";
import type { OwnerKind } from "./effective-schedule";

export type AgendaMode = "professionals" | "resources" | "week";
export const AGENDA_MODES: readonly AgendaMode[] = ["professionals", "resources", "week"];

/** Everything that differs between the agenda's views, so the rest of the screen has no branches on the mode. */
export interface AgendaLens {
  /** Whose hours each column shows: what makes them effective (see `effectiveRanges`). */
  ownerKind: OwnerKind;
  columnOf(appointment: AgendaAppointment, columnIds: ReadonlySet<string>): string;
  /** A resource is assigned by the booking engine, so its view cannot choose one by dragging. */
  movable: boolean;
}

const byProfessional: AgendaLens = {
  ownerKind: "professional",
  columnOf: (appointment) => appointment.professional_id,
  movable: true,
};

const byResource: AgendaLens = {
  ownerKind: "resource",
  columnOf: ({ resource_id: id }, columnIds) => (id && columnIds.has(id) ? id : NO_RESOURCE),
  movable: false,
};

export const AGENDA_LENSES: Record<AgendaMode, AgendaLens> = {
  professionals: byProfessional,
  resources: byResource,
  week: byProfessional,
};
