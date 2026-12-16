import { useCallback, useRef } from "react";
import { useBlocker, useNavigate } from "react-router";

/**
 * Holds a navigation away from a form with unsaved changes (the browser's Back, a link) until the user confirms it with
 * `LeaveConfirm`. The app's own ways out (close, save) go through `markLeaving` or `leaveTo`, so they never ask twice.
 */
export function useLeaveGuard() {
  const navigate = useNavigate();
  const dirty = useRef(false);
  const leaving = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty.current &&
      !leaving.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );

  /** The form reports whether it has unsaved changes. */
  const setDirty = useCallback((next: boolean) => {
    dirty.current = next;
  }, []);
  const markLeaving = useCallback(() => {
    leaving.current = true;
  }, []);
  /** Leaves without asking, replacing the form's entry (and keeping its history state, so Back still pops it). */
  const leaveTo = useCallback(
    (path: string, state?: unknown) => {
      leaving.current = true;
      void navigate(path, { replace: true, state });
    },
    [navigate],
  );
  /** A new form starts clean. */
  const reset = useCallback(() => {
    dirty.current = false;
    leaving.current = false;
  }, []);

  return { blocker, setDirty, markLeaving, leaveTo, reset };
}
