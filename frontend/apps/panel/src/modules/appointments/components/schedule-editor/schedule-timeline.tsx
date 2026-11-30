import { Interaction, ResourceTimeline, type Calendar } from "@event-calendar/core";
import "@event-calendar/core/index.css";
import { useMemo, useRef } from "react";
import { element, icon } from "../../lib/calendar-dom";
import { clockAt, END_OF_DAY, isUsableSlot } from "../../lib/schedule";
import {
  useCalendarOption,
  useCalendarRange,
  useEventCalendar,
  useLatest,
} from "../../lib/use-event-calendar";
import "./schedule-timeline.css";

// A week as seven rows (the days) with the hours across, all on one reference Monday.
const REFERENCE_MONDAY = "2026-01-05";
const ROW_HEIGHT_PX = 56;
const HEADER_HEIGHT_PX = 36;
const SLOT_WIDTH_PX = 64;

export interface ScheduleDay {
  /** The weekday as the contract numbers it (Sunday is 0); also the row id. */
  weekday: number;
  title: string;
  /** "9:00 a. m. – 1:00 p. m." or the closed label, read by screen readers and shown next to the day. */
  summary: string;
}

export interface ScheduleBlock {
  key: string;
  weekday: number;
  start: string;
  end: string;
  /** The block's two lines, already formatted. */
  range: string;
  duration: string;
  invalid: boolean;
}

export interface ScheduleSelection {
  weekday: number;
  start: string;
  end: string;
}

export interface ScheduleTimelineProps {
  days: readonly ScheduleDay[];
  blocks: readonly ScheduleBlock[];
  editable: boolean;
  addLabel: string;
  /** Per weekday: "Copiar Lunes a otros días". */
  copyLabels: Record<number, string>;
  range: { startMinute: number; endMinute: number };
  onAdd(weekday: number): void;
  onCopy(weekday: number): void;
  onSelect(selection: ScheduleSelection): void;
  onResize(key: string, end: string): void;
  onMove(key: string, weekday: number, start: string): void;
  onOpen(key: string, element: HTMLElement): void;
}

const [REFERENCE_YEAR, REFERENCE_MONTH, REFERENCE_DAY] = REFERENCE_MONDAY.split("-").map(
  Number,
) as [number, number, number];

// Wall times, never instants: the library reads and hands back a `Date`'s LOCAL fields as the wall time, and the
// calendar runs in UTC so neither the browser's zone nor its DST jumps can move a block.
function instantOf(clock: string) {
  const [hours, minutes] = clock.split(":").map(Number);
  return new Date(REFERENCE_YEAR, REFERENCE_MONTH - 1, REFERENCE_DAY, hours, minutes);
}

/** A drag that ends at midnight lands on the next day: that is the last minute of this one. */
function clockOf(date: Date) {
  const sameDay =
    date.getFullYear() === REFERENCE_YEAR &&
    date.getMonth() === REFERENCE_MONTH - 1 &&
    date.getDate() === REFERENCE_DAY;
  return sameDay ? clockAt(date.getHours() * 60 + date.getMinutes()) : END_OF_DAY;
}

const ADD_ICON = "M12 5v14M5 12h14";
const COPY_ICON = "M9 9h10v10H9zM5 15V5h10";

function dayAction(label: string, path: string, onClick: () => void) {
  const button = element("button", "schedule-day__action");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.append(icon(path));
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

export default function ScheduleTimeline(props: ScheduleTimelineProps) {
  const { days, blocks, editable, range } = props;
  const host = useRef<HTMLDivElement>(null);
  const latest = useLatest(props);

  const calendar = useEventCalendar(host, [ResourceTimeline, Interaction], () => {
    const weekdayOf = (resource?: { id: unknown } | null) => Number(resource?.id);
    return {
      view: "resourceTimelineDay",
      date: REFERENCE_MONDAY,
      timeZone: "UTC",
      locale: "es-NI",
      firstDay: 1,
      headerToolbar: { start: "", center: "", end: "" },
      allDaySlot: false,
      height: "100%",
      slotDuration: { minutes: 60 },
      snapDuration: { minutes: 15 },
      slotWidth: SLOT_WIDTH_PX,
      slotEventOverlap: false,
      eventColor: "var(--color-primary)",
      eventTextColor: "var(--color-primary-foreground)",
      selectable: latest.current.editable,
      editable: latest.current.editable,
      eventStartEditable: true,
      eventDurationEditable: true,
      eventResizableFromStart: false,
      resources: [],
      events: [],
      resourceLabelContent: ({ resource }: { resource: { id: unknown } }) => {
        const current = latest.current;
        const weekday = weekdayOf(resource);
        const day = current.days.find((item) => item.weekday === weekday);
        if (!day) return { domNodes: [] };
        const header = element("div", "schedule-day");
        header.setAttribute("role", "group");
        header.setAttribute("aria-label", day.title);
        const text = element("span", "schedule-day__text");
        text.append(
          element("span", "schedule-day__name", day.title),
          element("span", "schedule-day__summary", day.summary),
        );
        header.append(text);
        if (current.editable) {
          header.append(
            dayAction(current.addLabel, ADD_ICON, () => latest.current.onAdd(weekday)),
            dayAction(current.copyLabels[weekday] ?? "", COPY_ICON, () =>
              latest.current.onCopy(weekday),
            ),
          );
        }
        return { domNodes: [header] };
      },
      eventContent: ({ event }: { event: Calendar.Event }) => {
        const block = latest.current.blocks.find((item) => item.key === String(event.id));
        if (!block) return { domNodes: [] };
        const body = element("div", "schedule-block");
        body.append(
          element("span", "schedule-block__range", block.range),
          element("span", "schedule-block__duration", block.duration),
        );
        return { domNodes: [body] };
      },
      // The error is part of the block's state, not only its color.
      eventDidMount: ({ el, event }: { el: HTMLElement; event: Calendar.Event }) => {
        const block = latest.current.blocks.find((item) => item.key === String(event.id));
        if (block?.invalid) el.setAttribute("aria-invalid", "true");
      },
      eventClick: ({ event, el }: { event: Calendar.Event; el: HTMLElement }) => {
        if (latest.current.editable) latest.current.onOpen(String(event.id), el);
      },
      select: ({
        start,
        end,
        resource,
      }: {
        start: Date;
        end: Date;
        resource?: { id: unknown };
      }) => {
        const selection = {
          weekday: weekdayOf(resource),
          start: clockOf(start),
          end: clockOf(end),
        };
        if (
          latest.current.editable &&
          Number.isInteger(selection.weekday) &&
          isUsableSlot(selection)
        ) {
          latest.current.onSelect(selection);
        }
      },
      eventResize: ({ event }: { event: Calendar.Event }) => {
        if (latest.current.editable) latest.current.onResize(String(event.id), clockOf(event.end));
      },
      eventDrop: (info: {
        event: Calendar.Event;
        newResource?: { id: unknown } | null;
        oldEvent: Calendar.Event;
        revert(): void;
      }) => {
        const weekday = weekdayOf(info.newResource ?? { id: info.oldEvent.resourceIds?.[0] });
        if (!latest.current.editable || !Number.isInteger(weekday)) return info.revert();
        latest.current.onMove(String(info.event.id), weekday, clockOf(info.event.start));
      },
    };
  });

  // The day header (name, summary and the edit buttons) is rebuilt only when what it prints changes.
  const resources = useMemo(
    () => days.map(({ weekday, title }) => ({ id: String(weekday), title })),
    [days],
  );
  const resourcesKey = JSON.stringify([
    editable,
    days.map(({ weekday, title, summary }) => [weekday, title, summary]),
  ]);

  // The events carry `Date`s, so they travel as they are; the key only tells when their content changed.
  const events = useMemo(
    () =>
      blocks.map((block) => ({
        id: block.key,
        resourceIds: [String(block.weekday)],
        start: instantOf(block.start),
        end: instantOf(block.end),
        title: block.range,
        classNames: block.invalid ? ["schedule-block--invalid"] : [],
      })),
    [blocks],
  );

  useCalendarOption(calendar, "selectable", editable);
  useCalendarOption(calendar, "editable", editable);
  useCalendarOption(calendar, "resources", resources, resourcesKey);
  useCalendarOption(calendar, "events", events, JSON.stringify(events));
  useCalendarRange(calendar, range.startMinute, range.endMinute);

  return (
    <div
      ref={host}
      data-slot="schedule-timeline"
      className="schedule-timeline"
      style={{ height: `${7 * ROW_HEIGHT_PX + HEADER_HEIGHT_PX}px` }}
    />
  );
}
