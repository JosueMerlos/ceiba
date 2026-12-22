import { useEffect, useRef } from "react";

/**
 * Focuses the element when `key` changes after the first render: content swapped in place (a dialog's next step) removes
 * what had focus, and keyboard and screen-reader users must land in what replaced it. While `enabled` is false (a dialog
 * on its way out) a change is only remembered: focus belongs to whatever the closing returns it to.
 */
export function useFocusOnChange<T extends HTMLElement>(key: unknown, enabled = true) {
  const ref = useRef<T>(null);
  const previous = useRef(key);
  useEffect(() => {
    if (Object.is(previous.current, key)) return;
    previous.current = key;
    if (enabled) ref.current?.focus();
  }, [key, enabled]);
  return ref;
}
