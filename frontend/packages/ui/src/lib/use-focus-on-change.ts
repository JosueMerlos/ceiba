import { useEffect, useRef } from "react";

/**
 * Focuses the element when `key` changes after the first render: content swapped in place (a dialog's next step) removes
 * what had focus, and keyboard and screen-reader users must land in what replaced it.
 */
export function useFocusOnChange<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const previous = useRef(key);
  useEffect(() => {
    if (Object.is(previous.current, key)) return;
    previous.current = key;
    ref.current?.focus();
  }, [key]);
  return ref;
}
