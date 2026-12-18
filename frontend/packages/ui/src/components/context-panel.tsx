import { X } from "lucide-react";
import { useEffect, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button } from "./button";

const DEFAULT_ANCHOR_TOP_PX = 16;

interface ContextPanelProps {
  /** Also the target of the close button's `aria-controls`. */
  id: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  /** One short line under the title (a category, a status); it describes the panel without joining its name. */
  subtitle?: ReactNode;
  /** Shown above the title (e.g. a status badge) and left out of the panel's accessible name. */
  eyebrow?: ReactNode;
  /** Accessible text of the close button (already translated by the app). */
  closeLabel: string;
  /** Pinned under the content, e.g. save / discard. */
  footer?: ReactNode;
  /**
   * Pixels from the top of the sheet's area to the card's top edge (default 16). A screen whose own
   * header holds the panel's toggles passes where its content starts, so the card never covers them.
   */
  anchorTop?: number;
  className?: string;
  children: ReactNode;
}

/**
 * Non-modal side panel for the context of the current screen (upcoming arrivals, an appointment's detail). It never
 * traps focus and leaves the sheet usable. Pass it to `AppLayout` as `aside`: it floats over the sheet's right edge so
 * the screen keeps its width. Closing returns focus to whatever opened it.
 */
function ContextPanel({
  id,
  open,
  onOpenChange,
  title,
  subtitle,
  eyebrow,
  closeLabel,
  footer,
  anchorTop = DEFAULT_ANCHOR_TOP_PX,
  className,
  children,
}: ContextPanelProps) {
  const titleId = `${id}-title`;
  const subtitleId = `${id}-subtitle`;

  useEffect(() => {
    if (!open) return;
    // Runs after the click that opened the panel, so the opener still holds focus.
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body ? active : null;
    // The cleanup also runs on unmount: callers usually drop the panel instead of passing `open={false}`.
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // React bubbles keys from portals too: Escape in a menu opened from the panel closes the menu, not the panel.
    const inside = event.target instanceof Node && event.currentTarget.contains(event.target);
    if (event.key === "Escape" && inside && !event.defaultPrevented) {
      event.stopPropagation();
      onOpenChange(false);
    }
  }

  return (
    <aside
      id={id}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      data-slot="context-panel"
      data-variant="floating"
      onKeyDown={onKeyDown}
      style={{ "--context-panel-top": `${anchorTop}px` } as CSSProperties}
      className={cn(
        "z-40 flex flex-col rounded-2xl border bg-background",
        // A card as tall as its content, capped by the sheet: only its body scrolls past the cap.
        "absolute top-(--context-panel-top) right-4 max-h-[calc(100%-var(--context-panel-top)-1rem)] w-[min(20rem,calc(100%-2rem))] shadow-lg",
        className,
      )}
    >
      <div
        className={cn("flex gap-2 px-4 pt-4", eyebrow || subtitle ? "items-start" : "items-center")}
      >
        <div
          className={cn("flex min-w-0 flex-1 flex-col items-start", subtitle ? "gap-0.5" : "gap-1")}
        >
          {eyebrow}
          <h2 id={titleId} className="w-full truncate font-display text-lg font-semibold">
            {title}
          </h2>
          {subtitle ? (
            <p
              id={subtitleId}
              data-slot="context-panel-subtitle"
              className="w-full truncate text-xs text-muted-foreground"
            >
              {subtitle}
            </p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 bg-sidebar"
          aria-label={closeLabel}
          aria-expanded="true"
          aria-controls={id}
          onClick={() => onOpenChange(false)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div
        data-slot="context-panel-body"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-4"
      >
        {children}
      </div>
      {footer ? (
        <div data-slot="context-panel-footer" className="flex gap-2 border-t px-4 py-3">
          {footer}
        </div>
      ) : null}
    </aside>
  );
}

export { ContextPanel };
export type { ContextPanelProps };
