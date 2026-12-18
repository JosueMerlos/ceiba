import { vi } from "vitest";

/**
 * A 360 px phone: every `max-width` query of the panel matches. The test's `afterEach` restores it with
 * `vi.restoreAllMocks()`; without it the default stub answers as a computer.
 */
export function phoneScreen() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query.includes("max-width"),
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

/**
 * A screen whose width can change mid-test, as a tablet rotating across the panel's breakpoint: starts as a phone and
 * `toComputer()` and `toPhone()` notify every listener.
 */
export function rotatingScreen() {
  let phone = true;
  const listeners = new Set<() => void>();
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return phone && query.includes("max-width");
        },
        media: query,
        onchange: null,
        addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  const turn = (toPhone: boolean) => {
    phone = toPhone;
    listeners.forEach((listener) => listener());
  };
  return { toComputer: () => turn(false), toPhone: () => turn(true) };
}
