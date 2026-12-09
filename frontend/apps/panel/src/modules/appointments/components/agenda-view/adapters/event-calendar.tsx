import { formatShortClock } from "@ceiba/i18n";
import { Interaction, ResourceTimeGrid, TimeGrid, type Calendar } from "@event-calendar/core";
import "@event-calendar/core/index.css";
import { useEffect, useMemo, useRef } from "react";
import { initials } from "../../../../../platform/shell/initials";
import type { MinuteRange } from "../../../lib/agenda-model";
import {
  clockOfMinutes,
  localDateToInstant,
  minutesBetweenWalls,
  minutesOfWall,
  nextMinute,
  timeOfWall,
} from "../../../lib/agenda-time";
import { element } from "../../../lib/calendar-dom";
import {
  useCalendarOption,
  useCalendarRange,
  useEventCalendar,
  useLatest,
} from "../../../lib/use-event-calendar";
import { cardTier, HOUR_HEIGHT, type CardTier } from "../card-tier";
import { useAgendaViewDensity } from "../density";
import "../agenda-view.css";
import type { RefusalReason } from "../../../lib/agenda-bookability";
import type {
  AgendaDensity,
  AgendaSlot,
  AgendaViewBlock,
  AgendaViewEvent,
  AgendaViewProps,
  AgendaViewResource,
} from "../types";

const SLOT_MINUTES = 30;
const WEEK_SLOT_HEIGHT_PX = 32;
// Columns never narrower than a full client name and service; they stretch while they fit, then the grid scrolls.
const DAY_COLUMN_WIDTH = "minmax(176px, 1fr)";
const TWO_LINES_FROM_MINUTES = 45;
const THREE_LINES_FROM_MINUTES = 60;
// The day view opens scrolled to an hour before now, so the next arrivals are on screen.
const SCROLL_BEFORE_NOW_MINUTES = 60;

const VIEW = { day: "resourceTimeGridDay", week: "timeGridWeek" } as const;

/** Slot height and column width of each view: only the day follows the density. */
const slotHeight = (mode: AgendaViewProps["mode"], density: AgendaDensity) =>
  mode === "day" ? (HOUR_HEIGHT[density] * SLOT_MINUTES) / 60 : WEEK_SLOT_HEIGHT_PX;
const columnWidth = (mode: AgendaViewProps["mode"]) =>
  mode === "day" ? DAY_COLUMN_WIDTH : undefined;

function part(name: string, className: string, text: string) {
  const node = element("span", className, text);
  node.dataset.part = name;
  return node;
}

/** Everything a card says, in one sentence: its tooltip and its accessible name. */
const fullLabel = (event: AgendaViewEvent) => [event.title, event.subtitle, event.meta].join(", ");

function cardShell(event: AgendaViewEvent) {
  const card = element("div", "agenda-card");
  card.dataset.tone = event.tone;
  if (event.dimmed) card.dataset.dimmed = "true";
  card.title = fullLabel(event);
  return card;
}

/** The status dot and the customer's name, the first line of every card that has room for a name. */
function cardHeading(event: AgendaViewEvent) {
  const heading = element("span", "agenda-card__title");
  heading.append(
    element("span", "agenda-card__dot"),
    part("name", "agenda-card__name", event.title),
  );
  return heading;
}

/**
 * A day card shows what fits its height: client, service and time; client and service; the client; or a minimal line.
 * The status is only its color and dot. What is drawn is hidden from screen readers, which get the whole sentence once.
 * With `eventClick` set, the library's event element is already the focusable button around it.
 */
function dayCard(event: AgendaViewEvent, tier: CardTier) {
  const card = cardShell(event);
  card.dataset.tier = tier;
  const drawn = element("span", "agenda-card__drawn");
  drawn.setAttribute("aria-hidden", "true");
  drawn.append(cardHeading(event));
  if (tier === "full" || tier === "two") {
    drawn.append(part("service", "agenda-card__line", event.subtitle));
  }
  if (tier === "full") drawn.append(part("caption", "agenda-card__meta", event.caption));
  card.append(drawn, element("span", "sr-only", fullLabel(event)));
  return card;
}

// In the week the days are columns, so what fits depends on the appointment's height.
function weekCard(event: AgendaViewEvent) {
  const minutes = minutesBetweenWalls(event.start, event.end);
  const lines = minutes >= THREE_LINES_FROM_MINUTES ? 3 : minutes >= TWO_LINES_FROM_MINUTES ? 2 : 1;
  const card = cardShell(event);
  card.append(
    cardHeading(event),
    element("span", lines >= 2 ? "agenda-card__line" : "sr-only", event.subtitle),
    element("span", lines >= 3 ? "agenda-card__meta" : "sr-only", event.meta),
  );
  return card;
}

/** A closed stretch or an absence: a striped band, with its text, tooltip and accessible name when it has one. */
function band(block: AgendaViewBlock) {
  const node = element("div", "agenda-band", block.label ?? "");
  node.dataset.kind = block.kind;
  if (block.kind === "closed" && block.reason) node.dataset.reason = block.reason;
  if (block.label) {
    node.title = block.label;
    // A generic div cannot carry a name: as a note, screen readers announce why it cannot be booked.
    if (block.ariaLabel) {
      node.setAttribute("role", "note");
      node.setAttribute("aria-label", block.ariaLabel);
    }
  }
  return node;
}

/** The column's header: avatar, name, the day's appointments and hours, and how full the day is. */
function columnHeader(resource: AgendaViewResource) {
  const header = element("span", "agenda-col");
  header.setAttribute("role", "group");
  header.setAttribute("aria-label", resource.title);
  if (resource.kind === "resource") header.dataset.kind = "resource";
  const text = element("span", "agenda-col__text");
  const meta = element("span", "agenda-col__meta");
  meta.append(element("span", "agenda-col__detail", resource.detail));
  if (resource.occupancy) {
    const bar = element("span", "agenda-col__bar");
    bar.setAttribute("role", "meter");
    bar.setAttribute("aria-label", resource.occupancy.label);
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", String(resource.occupancy.percent));
    const fill = element("span", "agenda-col__fill");
    fill.dataset.part = "fill";
    fill.style.width = `${resource.occupancy.percent}%`;
    bar.append(fill);
    meta.append(bar);
  }
  text.append(element("span", "agenda-col__name", resource.title), meta);
  header.append(element("span", "agenda-col__avatar", initials(resource.title)), text);
  return header;
}

/** The appointment or the block a calendar event was built from. */
const parts = (event: Calendar.Event) =>
  event.extendedProps as { card?: AgendaViewEvent; block?: AgendaViewBlock };

/** The outline of the card whose detail is open, for sight and for screen readers. */
function markSelected(node: HTMLElement, selected: boolean | undefined) {
  if (selected) node.setAttribute("aria-current", "true");
  else node.removeAttribute("aria-current");
}

/** Where the current time sits in the day's hour column, in pixels from the first hour. */
function nowOffset(now: string, range: MinuteRange, density: AgendaDensity) {
  const minutes = minutesOfWall(now);
  if (minutes < range.startMinute || minutes > range.endMinute) return null;
  return ((minutes - range.startMinute) * HOUR_HEIGHT[density]) / 60;
}

/** What the handlers read from the page, fresh on every call: the policy is the page's, the adapter only asks it. */
export type AgendaHandlersDeps = Pick<
  AgendaViewProps,
  "timeZone" | "refusalOf" | "onSelectSlot" | "onMoveEvent" | "onRefuseMove"
>;

/** The part of the library's drop info the handlers read, kept small so the tests need no calendar. */
export interface AgendaDropInfo {
  event: { id: unknown; start: Date; end: Date };
  oldEvent: { resourceIds?: readonly unknown[] };
  newResource?: { id: unknown } | null;
  revert(): void;
}

const MINUTE_MS = 60_000;

/**
 * The four handlers of the library, separated from the calendar so they can be tested without geometry. A click on a
 * slot the page refuses does nothing; a drag over one is denied while it happens (the cursor says so) and, if it ends
 * there, the appointment stays and the page is told. The library reports that ending only through `eventDragStop`,
 * which carries no position, so the last verdict of `dragConstraint` is kept for it; `eventDrop` asks once more, as the
 * last guard before a request.
 */
export function agendaHandlers(get: () => AgendaHandlersDeps) {
  let refused: RefusalReason | null = null;

  const toSlot = (start: Date, resource?: { id: unknown } | null): AgendaSlot | null => {
    const startsAt = localDateToInstant(start, get().timeZone);
    return startsAt ? { startsAt, resourceId: resource ? String(resource.id) : null } : null;
  };

  // A drag inside the same column may come without `newResource`: the event keeps its own.
  const dropSlot = (info: AgendaDropInfo) => {
    const own = info.oldEvent.resourceIds?.[0];
    const resource = info.newResource ?? (own === undefined ? null : { id: own });
    return toSlot(info.event.start, resource);
  };

  const refusalOf = (slot: AgendaSlot, minutes?: number) =>
    get().refusalOf?.(slot, minutes) ?? null;
  const minutesOf = ({ event }: AgendaDropInfo) =>
    Math.round((event.end.getTime() - event.start.getTime()) / MINUTE_MS);

  return {
    dateClick: ({ date, resource }: { date: Date; resource?: { id: unknown } | null }) => {
      const slot = toSlot(date, resource);
      if (slot && refusalOf(slot) === null) get().onSelectSlot?.(slot);
    },
    dragConstraint: (info: AgendaDropInfo) => {
      const slot = dropSlot(info);
      // Written on every call, so a drag that ends on a free hour does not report the previous refusal.
      refused = slot ? refusalOf(slot, minutesOf(info)) : null;
      return refused === null;
    },
    eventDragStop: () => {
      const reason = refused;
      refused = null;
      if (reason) get().onRefuseMove?.(reason);
    },
    eventDrop: (info: AgendaDropInfo) => {
      const slot = dropSlot(info);
      const move = get().onMoveEvent;
      if (!slot || !move || refusalOf(slot, minutesOf(info)) !== null) return info.revert();
      void move(String(info.event.id), slot).then((moved) => {
        if (!moved) info.revert();
      });
    },
  };
}

/** `@event-calendar/core` behind AgendaView. It runs in UTC and receives the branch's wall clock as floating times. */
export default function EventCalendarAdapter(props: AgendaViewProps) {
  const { mode, date, resources, events, blocks, range, stepMinutes, now } = props;
  const density = useAgendaViewDensity();
  const host = useRef<HTMLDivElement>(null);
  const selectedId = props.events.find((event) => event.selected)?.id ?? null;
  const latest = useLatest({ ...props, density, selectedId });

  const calendarEvents = useMemo(() => {
    // What a card shows travels with it; its selection does not (see the redraw key below).
    const cards = events.map(({ selected: _selected, ...card }) => ({
      id: card.id,
      extendedProps: { card },
      resourceIds: [card.resourceId],
      start: card.start,
      end: card.end,
      title: card.title,
      startEditable: card.movable,
      durationEditable: false,
    }));
    const closed = blocks.map((block, index) => ({
      id: `block-${index}`,
      extendedProps: { block },
      resourceIds: [block.resourceId],
      start: block.start,
      end: block.end,
      display: "background" as const,
      classNames: ["agenda-block"],
    }));
    // The library's own indicator would read the time in UTC, where it runs; this one is the branch's wall clock.
    const line = now
      ? [
          {
            id: "now",
            resourceIds: resources.map((item) => item.id),
            start: now,
            end: nextMinute(now),
            display: "background" as const,
            classNames: ["agenda-now"],
          },
        ]
      : [];
    return [...closed, ...line, ...cards];
  }, [events, blocks, now, resources]);

  const calendarResources = useMemo(
    () => resources.map(({ id, title }) => ({ id, title })),
    [resources],
  );

  const calendar = useEventCalendar(host, [ResourceTimeGrid, TimeGrid, Interaction], () => {
    const handlers = agendaHandlers(() => latest.current);
    return {
      view: VIEW[latest.current.mode],
      date: latest.current.date,
      // Floating times in UTC: nothing the calendar computes can depend on the browser's zone or its DST jumps.
      timeZone: "UTC",
      locale: "es-NI",
      firstDay: 1,
      headerToolbar: { start: "", center: "", end: "" },
      allDaySlot: false,
      // The agenda's box has a fixed height; the calendar scrolls inside it and keeps its hour header in place.
      height: "100%",
      slotDuration: { minutes: SLOT_MINUTES },
      // "8 a. m.": the axis of the prototype; the minutes are always :00 on an hour line.
      slotLabelFormat: { hour: "numeric" },
      slotHeight: slotHeight(latest.current.mode, latest.current.density),
      columnWidth: columnWidth(latest.current.mode),
      slotEventOverlap: false,
      eventDurationEditable: false,
      resourceLabelContent: ({ resource }: { resource: { id: unknown } }) => {
        const column = latest.current.resources.find((item) => item.id === String(resource.id));
        return { domNodes: column ? [columnHeader(column)] : [] };
      },
      eventContent: ({ event }: { event: Calendar.Event }) => {
        const { card, block } = parts(event);
        if (block) return { domNodes: [band(block)] };
        if (!card) return { domNodes: [] };
        const current = latest.current;
        if (current.mode === "week") return { domNodes: [weekCard(card)] };
        const tier = cardTier(minutesBetweenWalls(card.start, card.end), current.density);
        return { domNodes: [dayCard(card, tier)] };
      },
      eventDidMount: ({ event, el }: { event: Calendar.Event; el: HTMLElement }) => {
        const id = String(event.id);
        el.dataset.eventId = id;
        markSelected(el, id === latest.current.selectedId);
      },
      eventClick: ({ event }: { event: Calendar.Event }) => {
        const { card } = parts(event);
        if (card) latest.current.onOpenEvent?.(card.id);
      },
      dateClick: handlers.dateClick,
      dragConstraint: handlers.dragConstraint,
      eventDragStop: handlers.eventDragStop,
      eventDrop: handlers.eventDrop,
    };
  });

  // One option per change: each makes the library recompute the whole grid, so only what changed is sent.
  useCalendarOption(calendar, "view", VIEW[mode]);
  useCalendarOption(calendar, "date", date);
  useCalendarOption(calendar, "snapDuration", { minutes: stepMinutes }, stepMinutes);
  const { startMinute, endMinute } = range;
  useCalendarRange(calendar, startMinute, endMinute);
  // Read once per day shown: a minute tick must not pull the agenda away from where the person scrolled.
  const nowAtOpen = useRef(now);
  useEffect(() => {
    nowAtOpen.current = latest.current.now;
  }, [date, latest]);
  useEffect(() => {
    const opened = nowAtOpen.current;
    if (!calendar || !opened) return;
    const minute = Math.max(startMinute, minutesOfWall(opened) - SCROLL_BEFORE_NOW_MINUTES);
    calendar.setOption("scrollTime", clockOfMinutes(minute));
  }, [calendar, date, startMinute]);
  // Compared by content: a refetch or a late label lookup builds equal arrays, and redrawing them would replace the cards
  // under the pointer and swallow a click. The cards' texts are read from `events` when drawn, so they are in the key.
  useCalendarOption(calendar, "resources", calendarResources, JSON.stringify(calendarResources));
  // Selection is left out of the cards: it only outlines one (below), and redrawing would replace the card that opened
  // the detail, which then could not take the focus back when the detail closes.
  const drawnKey = JSON.stringify(calendarEvents);
  useCalendarOption(calendar, "events", calendarEvents, drawnKey);
  const latestEvents = useLatest(calendarEvents);
  const drawnDensity = useRef(density);
  useEffect(() => {
    if (!calendar) return;
    calendar.setOption("slotHeight", slotHeight(mode, density));
    calendar.setOption("columnWidth", columnWidth(mode));
    if (drawnDensity.current === density) return;
    drawnDensity.current = density;
    // A card's tier depends on the density, and the library only redraws card contents when the events are set again.
    calendar.setOption("events", [...latestEvents.current]);
  }, [calendar, mode, density, latestEvents]);

  useEffect(() => {
    const target = host.current;
    if (!calendar || !target) return;
    for (const node of target.querySelectorAll<HTMLElement>("[data-event-id]")) {
      markSelected(node, node.dataset.eventId === selectedId);
    }
  }, [calendar, selectedId, drawnKey]);

  // A redraw while the detail was open (the minute tick, a new status, the search) replaced the card that opened it, so
  // the panel cannot hand the focus back: when the detail closes and the focus fell to the page, the card takes it.
  const openedId = useRef<string | null>(null);
  useEffect(() => {
    const closed = openedId.current;
    openedId.current = selectedId;
    const target = host.current;
    if (!closed || selectedId || !target) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    target.querySelector<HTMLElement>(`[data-event-id="${CSS.escape(closed)}"]`)?.focus();
  }, [selectedId]);

  // The time of the now line, in the hour column. The library owns that column, so the label is placed after it draws.
  useEffect(() => {
    const target = host.current;
    if (!calendar || !target || mode !== "day" || !now) return;
    const offset = nowOffset(now, { startMinute, endMinute }, density);
    if (offset === null) return;
    const label = element("span", "agenda-now-label", formatShortClock(timeOfWall(now)));
    label.setAttribute("aria-hidden", "true");
    label.style.setProperty("--agenda-now-y", `${offset}px`);
    // The library may rebuild its columns (another day, range or density): the label goes back whenever it is gone.
    const place = () => {
      if (label.isConnected) return;
      target.querySelector(".ec-body .ec-sidebar")?.append(label);
    };
    const observer = new MutationObserver(place);
    observer.observe(target, { childList: true, subtree: true });
    place();
    return () => {
      observer.disconnect();
      label.remove();
    };
  }, [calendar, mode, now, startMinute, endMinute, density]);

  return <div ref={host} data-slot="agenda-view" data-density={density} className="agenda-view" />;
}
