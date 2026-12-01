import { useTranslation } from "@ceiba/i18n";
import { ContextPanel } from "@ceiba/ui";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { AsidePortal, asideFrame, useAsideSlot } from "../../../platform/shell/aside-slot";

/**
 * Where the page's content starts under its header, in pixels from the top of the sheet's area: the card opens there
 * so it never covers the header's actions (New, Edit). Undefined, the panel's own default, while there is no header in
 * view (none rendered, or scrolled away).
 */
function usePanelTopBelowHeader() {
  const slot = useAsideSlot();
  const [top, setTop] = useState<number>();
  useLayoutEffect(() => {
    const frame = asideFrame(slot);
    const header = frame?.querySelector<HTMLElement>('[data-slot="page-header"]');
    if (!frame || !header) return;
    const measure = () => {
      const below =
        header.getBoundingClientRect().bottom -
        frame.getBoundingClientRect().top +
        (parseFloat(getComputedStyle(header).marginBottom) || 0);
      setTop(below > 0 ? Math.round(below) : undefined);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(header);
    return () => observer.disconnect();
  }, [slot]);
  return top;
}

/** The context panel of a catalog page, rendered in the shell's aside slot. Mount it only while it is open. */
export function CatalogAside({
  id,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  id: string;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose(): void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("appointments");
  const anchorTop = usePanelTopBelowHeader();
  return (
    <AsidePortal>
      <ContextPanel
        id={id}
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={title}
        subtitle={subtitle}
        closeLabel={t("catalog.closePanel")}
        footer={footer}
        anchorTop={anchorTop}
      >
        {children}
      </ContextPanel>
    </AsidePortal>
  );
}
