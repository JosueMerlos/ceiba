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
