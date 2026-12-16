import { useMediaQuery } from "@ceiba/ui";

/** Tailwind's `lg` breakpoint: what JS mounts and what `lg:` classes style switch at the same width. */
export const WIDE_SCREEN = "(min-width: 64rem)";

/** Whether the window is a computer's: from 1024 px the booking page lays its steps out beside «Su cita». */
export const useWideScreen = () => useMediaQuery(WIDE_SCREEN);
