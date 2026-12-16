import { act } from "@testing-library/react";
import { WIDE_SCREEN } from "../booking/use-wide-screen";

let wide = false;
const listeners = new Set<() => void>();

/**
 * jsdom has no `matchMedia`. This one answers the computer breakpoint with the simulated window, a phone unless a test
 * widens it, so the specs written for 360 px keep running on the phone's layout; any other query never matches.
 */
export function installMatchMedia() {
  window.matchMedia = (query: string) =>
    ({
      matches: wide && query === WIDE_SCREEN,
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      addListener: (listener: () => void) => listeners.add(listener),
      removeListener: (listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

/** Resizes the simulated window across the computer breakpoint, as dragging the window's edge would. */
export function setWideScreen(on: boolean) {
  if (wide === on) return;
  act(() => {
    wide = on;
    listeners.forEach((listener) => listener());
  });
}

export function resetWideScreen() {
  wide = false;
  listeners.clear();
}
