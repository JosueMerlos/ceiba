import { useMemo, useState } from "react";
import type { AgendaViewEvent } from "../components/agenda-view/types";
import type { AgendaBlock } from "./agenda-model";
import type { StatusTone } from "./agenda-status";

const NONE: ReadonlySet<StatusTone> = new Set();

/** Lowercase and without accents: «Martínez» is found typing «marti» or «MARTI». */
export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * The statuses switched off with the chips and the search: a filter of the screen, not of the data. The chips hide;
 * the search only fades what does not match, so the day keeps its shape. Off, everything shows.
 */
export function useStatusFilter(
  events: readonly AgendaViewEvent[],
  enabled: boolean,
  /** What the search looks in, per event: its customer and its professional. */
  searchTextOf: (event: AgendaViewEvent) => string = (event) => event.title,
) {
  const [hidden, setHidden] = useState(NONE);
  const [query, setQuery] = useState("");
  const counts = useMemo(() => {
    const byTone: Record<StatusTone, number> = {
      pending: 0,
      confirmed: 0,
      arrived: 0,
      done: 0,
      missed: 0,
    };
    for (const event of events) byTone[event.tone] += 1;
    return byTone;
  }, [events]);
  const visible = useMemo(
    () =>
      !enabled || hidden.size === 0 ? events : events.filter((event) => !hidden.has(event.tone)),
    [enabled, hidden, events],
  );
  const needle = enabled ? foldText(query.trim()) : "";
  const shown = useMemo(
    () =>
      needle
        ? visible.map((event) =>
            foldText(searchTextOf(event)).includes(needle) ? event : { ...event, dimmed: true },
          )
        : visible,
    [visible, needle, searchTextOf],
  );
  // Hiding an appointment does not free its time: a screen that offers gaps still treats it as taken.
  const hiddenBusy = useMemo(
    (): AgendaBlock[] =>
      visible === events
        ? []
        : events
            .filter((event) => hidden.has(event.tone))
            .map(({ resourceId, start, end }) => ({ resourceId, start, end })),
    [visible, events, hidden],
  );
  return {
    counts,
    hidden,
    shown,
    query,
    setQuery,
    hiddenBusy,
    toggle(tone: StatusTone) {
      setHidden((current) => {
        const next = new Set(current);
        if (!next.delete(tone)) next.add(tone);
        return next;
      });
    },
    showAll: () => setHidden(NONE),
  };
}
