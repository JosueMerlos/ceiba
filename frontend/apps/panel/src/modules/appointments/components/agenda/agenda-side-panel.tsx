import { ContextPanel } from "@ceiba/ui";
import { createContext, useContext, type ComponentProps } from "react";
import { AsidePortal } from "../../../../platform/shell/aside-slot";

/**
 * Where the agenda's panels start, in pixels from the top of the sheet: under the page's header, like the prototype,
 * so the card never covers the buttons that open it. Undefined keeps the panel's own default.
 */
export const AgendaPanelAnchorContext = createContext<number | undefined>(undefined);

type AgendaSidePanelProps = Omit<ComponentProps<typeof ContextPanel>, "open" | "onOpenChange"> & {
  onClose(): void;
};

/** A panel of the agenda, in the shell's contextual slot. Mount it only while it is open. */
export function AgendaSidePanel({ onClose, ...panel }: AgendaSidePanelProps) {
  const anchorTop = useContext(AgendaPanelAnchorContext);
  return (
    <AsidePortal>
      <ContextPanel
        anchorTop={anchorTop}
        {...panel}
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      />
    </AsidePortal>
  );
}
