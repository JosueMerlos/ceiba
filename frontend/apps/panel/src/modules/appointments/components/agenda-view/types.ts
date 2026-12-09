import type { RefusalReason } from "../../lib/agenda-bookability";
import type { AgendaBlock, MinuteRange } from "../../lib/agenda-model";
import type { StatusTone } from "../../lib/agenda-status";
import type { PlainDate, WallClock } from "../../lib/agenda-time";

/** How much of the day fits on screen: compact rows are shorter and hours narrower. */
export type AgendaDensity = "comfortable" | "compact";

export interface AgendaViewResource {
  id: string;
  title: string;
  /** Second line of the column header: "5 citas · 6 h". */
  detail: string;
  /** Drawn as a person (round avatar) or a place (square one). Defaults to a person. */
  kind?: "professional" | "resource";
  /** How much of the day's hours is booked, with its accessible text. Absent while the hours are unknown: no bar. */
  occupancy?: { percent: number; label: string };
}

/** A block as drawn: the band's text, already translated, when it has one (an absence or a known closure). */
export type AgendaViewBlock = AgendaBlock & { label?: string; ariaLabel?: string };

export interface AgendaViewEvent {
  id: string;
  resourceId: string;
  start: WallClock;
  end: WallClock;
  tone: StatusTone;
  title: string;
  subtitle: string;
  /** The time and status in words, for screen readers and the tooltip: "9:00 a. m. a 10:00 a. m., Confirmada". */
  meta: string;
  /** The day card's third line: "9:00 – 10:00", or "Rosa Martínez · 9:00" by resource. The status is the color. */
  caption: string;
  movable: boolean;
  /** Its detail is open: the card is outlined and marked as current. */
  selected?: boolean;
  /** It does not match the search: still drawn, but faded. */
  dimmed?: boolean;
}

export interface AgendaSlot {
  /** UTC instant. */
  startsAt: string;
  resourceId: string | null;
}

export interface AgendaViewProps {
  mode: "day" | "week";
  date: PlainDate;
  /** The branch's zone: everything the calendar draws and returns is read in it, never in the browser's. */
  timeZone: string;
  resources: readonly AgendaViewResource[];
  events: readonly AgendaViewEvent[];
  blocks: readonly AgendaViewBlock[];
  range: MinuteRange;
  stepMinutes: number;
  /** Where the current-time line goes, when the visible range includes today. Only drawn: it decides nothing. */
  now: WallClock | null;
  /**
   * Why a booking of `minutes` cannot start at that slot (a click asks for its start only), or null when it can. The
   * page owns the policy; the view only asks before opening a slot or moving an appointment.
   */
  refusalOf?(slot: AgendaSlot, minutes?: number): RefusalReason | null;
  onSelectSlot?(slot: AgendaSlot): void;
  onOpenEvent?(id: string): void;
  /** A drag was refused: the block is closed or the hour already passed. */
  onRefuseMove?(reason: RefusalReason): void;
  /** Resolves false when the move was refused: the event goes back to where it was. */
  onMoveEvent?(id: string, to: AgendaSlot): Promise<boolean>;
}
