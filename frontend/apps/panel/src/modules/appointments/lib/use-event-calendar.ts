import { createCalendar, type Calendar } from "@event-calendar/core";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { clockOfMinutes } from "./agenda-time";
import { afterPendingTeardown, teardownCalendar } from "./calendar-teardown";

type Options = Calendar.Options;

/** The value of the latest render, for the callbacks the library keeps from the first one. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Mounts a calendar on `host` once and destroys it on unmount; null until it is mounted. The mount waits for every
 * calendar still leaving (see calendar-teardown). `initialOptions` runs once, at the mount: its callbacks must read the
 * current props through a `useLatest` ref.
 */
export function useEventCalendar(
  host: RefObject<HTMLElement | null>,
  plugins: Calendar.Plugin[],
  initialOptions: () => Options,
): Calendar | null {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const setup = useLatest({ plugins, initialOptions });
  useEffect(() => {
    const target = host.current;
    if (!target) return;
    let instance: Calendar | null = null;
    let unmounted = false;
    void afterPendingTeardown().then(() => {
      if (unmounted) return;
      instance = createCalendar(target, setup.current.plugins, setup.current.initialOptions());
      setCalendar(instance);
    });
    return () => {
      unmounted = true;
      setCalendar(null);
      if (instance) teardownCalendar(instance);
    };
  }, [host, setup]);
  return calendar;
}

/**
 * Pushes one option into the calendar when it changes. Each change makes the library recompute the whole grid, so a
 * value rebuilt on every render passes a `compareKey` that only changes with its content.
 */
export function useCalendarOption<K extends keyof Options>(
  calendar: Calendar | null,
  name: K,
  value: Options[K],
  compareKey: unknown = value,
) {
  const latest = useLatest(value);
  useEffect(() => {
    calendar?.setOption(name, latest.current);
  }, [calendar, name, compareKey, latest]);
}

const FULL_DAY = { startMinute: 0, endMinute: 24 * 60 };

/**
 * The hours on screen. The library fails on an empty range, so the new limits are applied in the order that never
 * crosses the ones already drawn (a new calendar draws the whole day).
 */
export function useCalendarRange(
  calendar: Calendar | null,
  startMinute: number,
  endMinute: number,
) {
  const drawn = useRef({ calendar: null as Calendar | null, ...FULL_DAY });
  useEffect(() => {
    if (!calendar) return;
    const onScreen = drawn.current.calendar === calendar ? drawn.current : FULL_DAY;
    const start = clockOfMinutes(startMinute);
    const end = clockOfMinutes(endMinute);
    if (startMinute >= onScreen.endMinute) {
      calendar.setOption("slotMaxTime", end);
      calendar.setOption("slotMinTime", start);
    } else {
      calendar.setOption("slotMinTime", start);
      calendar.setOption("slotMaxTime", end);
    }
    drawn.current = { calendar, startMinute, endMinute };
  }, [calendar, startMinute, endMinute]);
}
