import { Interaction, ResourceTimeline, createCalendar, type Calendar } from "@event-calendar/core";
import "@event-calendar/core/index.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clockOfMinutes } from "../../lib/agenda-time";
import { afterPendingTeardown, teardownCalendar } from "../../lib/calendar-teardown";
import "./schedule-timeline.css";

/**
 * A week drawn as seven rows (the days) with the hours across, which is what makes a schedule readable at a glance.
 *
 * The hours are floating wall-clock times, never instants: a week from 9:00 to 12:00 must read the same in every
 * browser, because wall times ("09:00") are what the API stores. Two things keep the browser's zone out of it:
 * - the library turns a `Date` into a wall time by reading its LOCAL fields, and hands callbacks back `Date`s whose
 *   local fields are that wall time. Building and reading with UTC fields shifted every block by the browser's offset:
 *   in Managua a 9:00 drag was stored as 15:00, and a stored 9:00 was drawn at 3:00.
 * - `timeZone: "UTC"` pins the calendar's own offset at zero, so everything it derives from those dates (ranges,
 *   "today", clones, the 15-minute snapping) is plain arithmetic there: neither the browser's zone nor its DST jumps
 *   can move a column or change the length of a block.
 */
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

const pad = (value: number) => String(value).padStart(2, "0");

/** Minutes-since-midnight that a wall-clock "HH:MM" names. */
const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

const REFERENCE = new Date(`${REFERENCE_MONDAY}T00:00:00Z`);
const REFERENCE_DAY = {
  year: REFERENCE.getUTCFullYear(),
  month: REFERENCE.getUTCMonth(),
  day: REFERENCE.getUTCDate(),
};

/**
 * A wall-clock "HH:MM" as the `Date` the library expects. It reads the browser's local fields as the wall time, so
 * building the instant from UTC fields would draw every block shifted by the browser's offset.
 */
function instantOf(clock: string) {
  const [hours, minutes] = clock.split(":").map(Number);
  return new Date(REFERENCE_DAY.year, REFERENCE_DAY.month, REFERENCE_DAY.day, hours, minutes);
}

/**
 * The wall clock of a calendar instant: the library hands every callback a `Date` in the browser's zone, so its local
 * fields are the wall time. A drag that ends at midnight lands on the next day, which is the last minute of this one.
 */
function clockOf(date: Date) {
  const sameDay =
    date.getFullYear() === REFERENCE_DAY.year &&
    date.getMonth() === REFERENCE_DAY.month &&
    date.getDate() === REFERENCE_DAY.day;
  return sameDay ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : "23:59";
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A 24×24 stroke icon, drawn without pulling a React icon library into the calendar's DOM. */
function icon(path: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

const ADD_ICON = "M12 5v14M5 12h14";
const COPY_ICON = "M9 9h10v10H9zM5 15V5h10";

export default function ScheduleTimeline(props: ScheduleTimelineProps) {
  const { days, blocks, editable, range } = props;
  const host = useRef<HTMLDivElement>(null);
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  // The library keeps the callbacks of the first render; they read the current props through this ref.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  // The header (day name, summary and the edit buttons) is rebuilt only when the resources change: the key covers
  // everything it prints, including whether the week is editable.
  const resources = useMemo(
    () => days.map(({ weekday, title }) => ({ id: String(weekday), title })),
    [days],
  );
  const resourcesKey = JSON.stringify([
    editable,
    days.map(({ weekday, title, summary }) => [weekday, title, summary]),
  ]);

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
  const eventsKey = JSON.stringify(events);

  useEffect(() => {
    if (!host.current) return;
    const toSelection = (start: Date, end: Date, resource?: { id: unknown } | null) => ({
      weekday: Number(resource?.id),
      start: clockOf(start),
      end: clockOf(end),
    });
    const move = (info: {
      event: Calendar.Event;
      newResource?: { id: unknown } | null;
      oldEvent: Calendar.Event;
      revert(): void;
    }) => {
      const current = latest.current;
      const resourceId = info.newResource?.id ?? info.oldEvent.resourceIds?.[0];
      const weekday = Number(resourceId);
      if (!current.editable || !Number.isInteger(weekday)) return info.revert();
      current.onMove(String(info.event.id), weekday, clockOf(info.event.start as Date));
    };
    const target = host.current;
    const create = () =>
      createCalendar(target, [ResourceTimeline, Interaction], {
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
        resources: latest.current.days.map(({ weekday, title }) => ({
          id: String(weekday),
          title,
        })),
        events: [],
        resourceLabelContent: ({ resource }: { resource: { id: unknown } }) => {
          const current = latest.current;
          const weekday = Number(resource.id);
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
            const add = element("button", "schedule-day__action");
            add.type = "button";
            add.setAttribute("aria-label", current.addLabel);
            add.append(icon(ADD_ICON));
            add.addEventListener("click", (event) => {
              event.stopPropagation();
              latest.current.onAdd(weekday);
            });
            const copy = element("button", "schedule-day__action");
            copy.type = "button";
            copy.setAttribute("aria-label", current.copyLabels[weekday] ?? "");
            copy.append(icon(COPY_ICON));
            copy.addEventListener("click", (event) => {
              event.stopPropagation();
              latest.current.onCopy(weekday);
            });
            header.append(add, copy);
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
          resource?: { id: unknown } | null;
        }) => {
          const current = latest.current;
          if (!current.editable) return;
          const selection = toSelection(start, end, resource);
          if (
            Number.isInteger(selection.weekday) &&
            minutesOf(selection.end) > minutesOf(selection.start)
          ) {
            current.onSelect(selection);
          }
        },
        eventResize: ({ event }: { event: Calendar.Event }) => {
          const current = latest.current;
          if (!current.editable) return;
          current.onResize(String(event.id), clockOf(event.end as Date));
        },
        eventDrop: move,
      });
    let instance: Calendar | null = null;
    let unmounted = false;
    void afterPendingTeardown().then(() => {
      if (unmounted) return;
      instance = create();
      setCalendar(instance);
    });
    return () => {
      unmounted = true;
      setCalendar(null);
      if (instance) teardownCalendar(instance);
    };
  }, []);

  // The library keeps its own copy of the callbacks, so a mode change has to be pushed into it.
  useEffect(() => {
    if (!calendar) return;
    calendar.setOption("selectable", editable);
    calendar.setOption("editable", editable);
  }, [calendar, editable]);

  const sentResources = useRef("");
  useEffect(() => {
    if (!calendar || sentResources.current === resourcesKey) return;
    sentResources.current = resourcesKey;
    calendar.setOption("resources", resources);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `resourcesKey` already encodes the resources.
  }, [calendar, resourcesKey]);

  // The events carry `Date`s, so they travel as they are: serializing and parsing them back would hand the library
  // strings and it would silently drop every block.
  const sentEvents = useRef("");
  useEffect(() => {
    if (!calendar || sentEvents.current === eventsKey) return;
    sentEvents.current = eventsKey;
    calendar.setOption("events", events);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `eventsKey` already encodes the events.
  }, [calendar, eventsKey]);

  const { startMinute, endMinute } = range;
  useEffect(() => {
    if (!calendar) return;
    const start = clockOfMinutes(startMinute);
    const end = clockOfMinutes(endMinute);
    calendar.setOption("slotMinTime", start);
    calendar.setOption("slotMaxTime", end);
  }, [calendar, startMinute, endMinute]);

  return (
    <div
      ref={host}
      data-slot="schedule-timeline"
      className="schedule-timeline"
      style={{ height: `${7 * ROW_HEIGHT_PX + HEADER_HEIGHT_PX}px` }}
    />
  );
}
