import { Interaction, ResourceTimeline, type Calendar } from "@event-calendar/core";
import "@event-calendar/core/index.css";
import { formatCompactClockRange, formatHourLabel } from "@ceiba/i18n";
import { Switch } from "@ceiba/ui";
import { Copy, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { element, icon } from "../../lib/calendar-dom";
import { clockAt } from "../../lib/agenda-time";
import { END_OF_DAY, isUsableSlot } from "../../lib/schedule";
import {
  useCalendarOption,
  useCalendarRange,
  useEventCalendar,
  useLatest,
} from "../../lib/use-event-calendar";
import "./schedule-timeline.css";

// A week as seven rows (the days) with the hours across, all on one reference Monday.
const REFERENCE_MONDAY = "2026-01-05";
const DAY_COLUMN_PX = 176;
// The library draws its hours one pixel past the day column (its column line).
const GRID_LINE_PX = 1;
// Below this an hour cannot hold a block's text: the grid scrolls sideways instead of shrinking further.
const MIN_HOUR_PX = 44;

export interface ScheduleDay {
  /** The weekday as the contract numbers it (Sunday is 0); also the row id. */
  weekday: number;
  title: string;
  /** "9 h · 2 franjas" or the closed label. */
  hours: string;
  open: boolean;
  switchLabel: string;
  copyLabel: string;
}

export interface ScheduleBlock {
  key: string;
  weekday: number;
  start: string;
  end: string;
  /** "8:00 – 12:00 p. m." */
  range: string;
  duration: string;
  /** The block's accessible name, with the day and both full times. */
  label: string;
  invalid: boolean;
  selected: boolean;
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
  closedLabel: string;
  /** Title of the day column on the axis row. */
  dayColumnLabel: string;
  range: { startMinute: number; endMinute: number };
  onAdd(weekday: number): void;
  onCopy(weekday: number): void;
  onToggle(weekday: number, on: boolean): void;
  onSelect(selection: ScheduleSelection): void;
  onResizeStart(key: string, start: string): void;
  onResizeEnd(key: string, end: string): void;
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

const PLUS_ICON = "M12 5v14M5 12h14";
const CLOSED_PREFIX = "closed-";

function handle(side: "start" | "end") {
  const bar = element("span", `schedule-block__handle schedule-block__handle--${side}`);
  bar.dataset.slot = "schedule-handle";
  bar.setAttribute("aria-hidden", "true");
  return bar;
}

/** The hour marks across the top, in percent of the track so they line up with the blocks at any width. */
function Axis({ range, dayColumnLabel }: Pick<ScheduleTimelineProps, "range" | "dayColumnLabel">) {
  const first = range.startMinute / 60;
  const span = (range.endMinute - range.startMinute) / 60;
  const hours = Array.from({ length: Math.ceil(span) }, (_, index) => first + index);
  return (
    <div data-testid="schedule-axis" className="schedule-axis" aria-hidden="true">
      <div className="schedule-axis__day">{dayColumnLabel}</div>
      <div className="schedule-axis__track">
        {hours.map((hour) => (
          <span
            key={hour}
            data-hour={hour}
            className="schedule-axis__tick"
            style={{ left: `${((hour - first) / span) * 100}%` }}
          >
            {formatHourLabel(hour)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** One day's cell: React content mounted inside the row header the library draws. */
function DayCell({
  day,
  editable,
  addLabel,
  onAdd,
  onCopy,
  onToggle,
}: { day: ScheduleDay } & Pick<
  ScheduleTimelineProps,
  "editable" | "addLabel" | "onAdd" | "onCopy" | "onToggle"
>) {
  return (
    <div role="group" aria-label={day.title} className="schedule-day">
      {editable ? (
        <Switch
          checked={day.open}
          onCheckedChange={(on) => onToggle(day.weekday, on)}
          aria-label={day.switchLabel}
          className="h-[18px] w-[30px] data-[state=unchecked]:bg-muted-foreground/40 [&>span]:size-3.5 [&>span[data-state=checked]]:translate-x-[13px] [&>span[data-state=unchecked]]:translate-x-px"
        />
      ) : null}
      <span className="schedule-day__text">
        <span className="schedule-day__name" data-open={day.open}>
          {day.title}
        </span>
        <span className="schedule-day__hours">{day.hours}</span>
      </span>
      {editable ? (
        <>
          {/* Dragging is the way to draw a slot; this is the keyboard's, shown only while it has focus. */}
          <button
            type="button"
            className="schedule-day__add"
            aria-label={addLabel}
            onClick={() => onAdd(day.weekday)}
          >
            <Plus aria-hidden="true" />
          </button>
          <button
            type="button"
            className="schedule-day__action"
            aria-label={day.copyLabel}
            title={day.copyLabel}
            onClick={() => onCopy(day.weekday)}
          >
            <Copy aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
}

export default function ScheduleTimeline(props: ScheduleTimelineProps) {
  const { days, blocks, editable, range } = props;
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const latest = useLatest(props);
  const hours = (range.endMinute - range.startMinute) / 60;

  // The day cells are React, mounted into nodes the library places in its row headers (it owns those rows).
  const [cells] = useState(() => new Map<number, HTMLElement>());
  const cellOf = (weekday: number) => {
    let cell = cells.get(weekday);
    if (!cell) {
      cell = document.createElement("div");
      cell.className = "schedule-day-host";
      cells.set(weekday, cell);
    }
    return cell;
  };

  // The library sizes hours in pixels: they are recomputed from the track's width so the window fills it exactly.
  const [hourWidth, setHourWidth] = useState(64);
  useEffect(() => {
    const target = frame.current;
    if (!target || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const track = target.clientWidth - DAY_COLUMN_PX - GRID_LINE_PX;
      if (track > 0) setHourWidth(Math.max(track / hours, MIN_HOUR_PX));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [hours]);

  const calendarRef = useRef<Calendar | null>(null);
  const calendar = useEventCalendar(host, [ResourceTimeline, Interaction], () => {
    const weekdayOf = (resource?: { id: unknown } | null) => Number(resource?.id);
    return {
      view: "resourceTimelineDay",
      date: REFERENCE_MONDAY,
      timeZone: "UTC",
      locale: "es-NI",
      firstDay: 1,
      headerToolbar: { start: "", center: "", end: "" },
      // The axis is drawn above the calendar; the library's own day title would read as a stray "lunes".
      dayHeaderFormat: () => "",
      allDaySlot: false,
      height: "auto",
      slotDuration: { minutes: 60 },
      snapDuration: { minutes: 15 },
      slotWidth: hourWidth,
      slotEventOverlap: false,
      // Each block paints itself inside the event (see the CSS): the event box stays transparent.
      eventColor: "transparent",
      eventTextColor: "var(--color-accent-foreground)",
      selectable: latest.current.editable,
      editable: latest.current.editable,
      eventStartEditable: true,
      eventDurationEditable: true,
      eventResizableFromStart: true,
      resources: [],
      events: [],
      resourceLabelContent: ({ resource }: { resource: { id: unknown } }) => ({
        domNodes: [cellOf(weekdayOf(resource))],
      }),
      eventContent: ({ event }: { event: Calendar.Event }) => {
        const id = String(event.id);
        if (id.startsWith(CLOSED_PREFIX)) {
          const band = element("span", "schedule-closed", latest.current.closedLabel);
          band.dataset.slot = "schedule-closed";
          return { domNodes: [band] };
        }
        if (event.display === "preview") {
          const ghost = element("span", "schedule-ghost");
          ghost.append(
            icon(PLUS_ICON),
            formatCompactClockRange(clockOf(event.start), clockOf(event.end)),
          );
          return { domNodes: [ghost] };
        }
        const block = latest.current.blocks.find((item) => item.key === id);
        if (!block) return { domNodes: [] };
        const body = element("div", "schedule-block");
        if (latest.current.editable) body.append(handle("start"), handle("end"));
        body.append(
          element("span", "schedule-block__range", block.range),
          element("span", "schedule-block__duration", block.duration),
        );
        return { domNodes: [body] };
      },
      // The name and the error are part of the block's state, not only of what it shows.
      eventDidMount: ({ el, event }: { el: HTMLElement; event: Calendar.Event }) => {
        const block = latest.current.blocks.find((item) => item.key === String(event.id));
        if (!block) return;
        el.setAttribute("aria-label", block.label);
        if (block.invalid) el.setAttribute("aria-invalid", "true");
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
        // The new block takes the selection's place: left on screen, the ghost would cover it.
        calendarRef.current?.unselect();
        if (
          latest.current.editable &&
          Number.isInteger(selection.weekday) &&
          isUsableSlot(selection)
        ) {
          latest.current.onSelect(selection);
        }
      },
      eventResize: ({ event, oldEvent }: { event: Calendar.Event; oldEvent: Calendar.Event }) => {
        if (!latest.current.editable) return;
        const key = String(event.id);
        // A resize drags one edge only: the one that changed is the one to apply.
        if (event.start.getTime() !== oldEvent.start.getTime()) {
          latest.current.onResizeStart(key, clockOf(event.start));
        } else {
          latest.current.onResizeEnd(key, clockOf(event.end));
        }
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

  const resources = useMemo(
    () => days.map(({ weekday, title }) => ({ id: String(weekday), title })),
    [days],
  );
  const resourcesKey = JSON.stringify(resources);

  const bounds = {
    start: clockAt(range.startMinute),
    end: range.endMinute >= 24 * 60 ? END_OF_DAY : clockAt(range.endMinute),
  };
  // The events carry `Date`s, so they travel as they are; the key only tells when their content changed.
  const events = useMemo(
    () => [
      ...blocks.map((block) => ({
        id: block.key,
        resourceIds: [String(block.weekday)],
        start: instantOf(block.start),
        end: instantOf(block.end),
        title: block.label,
        classNames: [
          block.invalid ? "schedule-block--invalid" : "",
          block.selected ? "schedule-block--selected" : "",
        ].filter(Boolean),
      })),
      // A closed day is a background band across the whole window: it neither takes clicks nor stops a drag.
      ...days
        .filter((day) => !day.open)
        .map((day) => ({
          id: `${CLOSED_PREFIX}${day.weekday}`,
          resourceIds: [String(day.weekday)],
          start: instantOf(bounds.start),
          end: instantOf(bounds.end),
          display: "background" as const,
          classNames: ["schedule-closed-event"],
        })),
    ],
    [blocks, days, bounds.start, bounds.end],
  );

  useEffect(() => {
    calendarRef.current = calendar;
  }, [calendar]);

  useCalendarOption(calendar, "selectable", editable);
  useCalendarOption(calendar, "editable", editable);
  useCalendarOption(calendar, "slotWidth", hourWidth);
  useCalendarOption(calendar, "resources", resources, resourcesKey);
  // Edit mode changes what each block draws (its handles): the events are redrawn with it.
  useCalendarOption(calendar, "events", events, JSON.stringify([editable, events]));
  useCalendarRange(calendar, range.startMinute, range.endMinute);

  return (
    <div className="schedule-scroll">
      <div
        ref={frame}
        data-slot="schedule-timeline"
        data-editable={editable}
        className="schedule-timeline"
        style={
          {
            "--schedule-min-width": `${DAY_COLUMN_PX + GRID_LINE_PX + hours * MIN_HOUR_PX}px`,
          } as CSSProperties
        }
      >
        <Axis range={range} dayColumnLabel={props.dayColumnLabel} />
        <div ref={host} className="schedule-calendar" />
      </div>
      {days.map((day) =>
        createPortal(
          <DayCell
            day={day}
            editable={editable}
            addLabel={props.addLabel}
            onAdd={props.onAdd}
            onCopy={props.onCopy}
            onToggle={props.onToggle}
          />,
          cellOf(day.weekday),
          String(day.weekday),
        ),
      )}
    </div>
  );
}
