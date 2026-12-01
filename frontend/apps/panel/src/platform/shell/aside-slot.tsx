import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

// The layout owns the contextual panel's place (to the right of the sheet), but each screen decides what goes there.
// The shell publishes that place as a DOM node and screens portal their `ContextPanel` into it.
const AsideSlotContext = createContext<HTMLElement | null>(null);

export const AsideSlotProvider = AsideSlotContext.Provider;

/** The slot's DOM node, or null outside the shell. */
export const useAsideSlot = () => useContext(AsideSlotContext);

/** Renders its children in the layout's contextual-panel slot. Outside the shell (no slot) it renders nothing. */
export function AsidePortal({ children }: { children: ReactNode }) {
  const slot = useContext(AsideSlotContext);
  return slot ? createPortal(children, slot) : null;
}

/** Where the slot's floating panels are measured from: the first positioned ancestor of the slot. */
export function asideFrame(slot: HTMLElement | null) {
  let current = slot?.parentElement ?? null;
  while (current && getComputedStyle(current).position === "static")
    current = current.parentElement;
  return current;
}
