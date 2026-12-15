import { useMediaQuery } from "@ceiba/ui";

// Below the panel's `lg` breakpoint, catalogs read and edit over the whole screen: a table, a floating card or a
// centered modal does not fit a phone.
const COMPACT = "(max-width: 1023.98px)";

/** Whether the catalogs use their full-screen phone presentation. */
export function useCompactScreen() {
  return useMediaQuery(COMPACT);
}
