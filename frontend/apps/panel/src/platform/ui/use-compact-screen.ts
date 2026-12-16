import { useMediaQuery } from "@ceiba/ui";
import { useState } from "react";

// Below the panel's `lg` breakpoint, catalogs read and edit over the whole screen: a table, a floating card or a
// centered modal does not fit a phone.
const COMPACT = "(max-width: 1023.98px)";

/** Whether the catalogs use their full-screen phone presentation. */
export function useCompactScreen() {
  return useMediaQuery(COMPACT);
}

/**
 * The presentation chosen when a form opened, kept while it stays open: a tablet rotating across the breakpoint would
 * otherwise swap the full screen for the modal (or the other way) and remount the form, losing what was typed.
 */
export function useCompactScreenWhileOpen(open: boolean) {
  const live = useCompactScreen();
  const [locked, setLocked] = useState<boolean | null>(null);
  // Derived state, adjusted during render: React re-renders at once without committing the stale value.
  if (open && locked === null) setLocked(live);
  if (!open && locked !== null) setLocked(null);
  return open && locked !== null ? locked : live;
}
