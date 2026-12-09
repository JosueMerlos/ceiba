import type { AgendaViewEvent, AgendaViewResource } from "../components/agenda-view/types";
import type { AgendaLens } from "./agenda-lens";
import type { AgendaAppointment, AgendaColumn } from "./agenda-model";
import { STATUS_TONE } from "./agenda-status";
import { minutesBetweenWalls, toWallClock } from "./agenda-time";
import type { OwnerKind } from "./effective-schedule";

export interface AppointmentLabels {
  title: string;
  subtitle: string;
  meta: string;
  caption: string;
}

export function toCalendarEvents({
  appointments,
  columns,
  lens,
  timeZone,
  labelsOf,
  canMove,
}: {
  appointments: readonly AgendaAppointment[];
  columns: readonly AgendaColumn[];
  lens: AgendaLens;
  timeZone: string;
  labelsOf(appointment: AgendaAppointment): AppointmentLabels;
  canMove(appointment: AgendaAppointment): boolean;
}): AgendaViewEvent[] {
  const columnIds = new Set(columns.map((column) => column.id));
  return appointments.map((appointment) => ({
    ...labelsOf(appointment),
    id: appointment.id,
    resourceId: lens.columnOf(appointment, columnIds),
    start: toWallClock(appointment.starts_at, timeZone),
    end: toWallClock(appointment.ends_at, timeZone),
    tone: STATUS_TONE[appointment.status],
    movable: lens.movable && canMove(appointment),
  }));
}

const MINUTES_PER_HOUR = 60;
const FULL_PERCENT = 100;

interface ColumnLabels {
  /** "5 citas · 6 h", with the hours already rounded to one decimal. */
  detail(count: number, hours: number): string;
  occupancy(percent: number): string;
}

/** The column headers: who or what, how many appointments and hours, and how full their day is. */
export function toCalendarResources({
  columns,
  events,
  openMinutesOf,
  kind,
  labels,
}: {
  columns: readonly AgendaColumn[];
  events: readonly AgendaViewEvent[];
  /** The column's open hours that day, in minutes (0 when closed all day); null while unknown. */
  openMinutesOf(id: string): number | null;
  kind: OwnerKind;
  labels: ColumnLabels;
}): AgendaViewResource[] {
  const booked = new Map<string, { count: number; minutes: number }>();
  for (const event of events) {
    const current = booked.get(event.resourceId) ?? { count: 0, minutes: 0 };
    booked.set(event.resourceId, {
      count: current.count + 1,
      minutes: current.minutes + minutesBetweenWalls(event.start, event.end),
    });
  }
  return columns.map(({ id, title }) => {
    const { count, minutes } = booked.get(id) ?? { count: 0, minutes: 0 };
    const open = openMinutesOf(id);
    const column: AgendaViewResource = {
      id,
      title,
      detail: labels.detail(count, Math.round((minutes / MINUTES_PER_HOUR) * 10) / 10),
      kind,
    };
    // Unknown hours draw no bar; known hours with nothing open that day draw an empty one.
    if (open === null) return column;
    const percent = open ? Math.min(FULL_PERCENT, Math.round((minutes / open) * FULL_PERCENT)) : 0;
    return { ...column, occupancy: { percent, label: labels.occupancy(percent) } };
  });
}
