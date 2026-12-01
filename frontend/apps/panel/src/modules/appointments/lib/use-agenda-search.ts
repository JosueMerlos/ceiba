import { useMemo, useState } from "react";
import type { AgendaViewEvent } from "../components/agenda-view/types";

/** Lowercase and without accents: «Martínez» is found typing «marti» or «MARTI». */
export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * The agenda's search, over the appointments already on screen: no request. What does not match is only faded, so
 * the day keeps its shape and the status chips still decide what is drawn.
 */
export function useAgendaSearch(
  events: readonly AgendaViewEvent[],
  /** What the search looks in, per event: its customer and its professional. */
  searchTextOf: (event: AgendaViewEvent) => string,
  enabled: boolean,
) {
  const [query, setQuery] = useState("");
  const needle = enabled ? foldText(query.trim()) : "";
  const shown = useMemo(
    () =>
      needle
        ? events.map((event) =>
            foldText(searchTextOf(event)).includes(needle) ? event : { ...event, dimmed: true },
          )
        : events,
    [events, needle, searchTextOf],
  );
  return { query, setQuery, shown };
}
