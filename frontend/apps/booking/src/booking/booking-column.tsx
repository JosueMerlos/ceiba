import type { ReactNode } from "react";

// Below 1024 px, the phone's column: one screen tall, the header and the footer fixed, the content scrolling between them.
// From 1024 px, the same column centered and up to 760 px wide, with no side card: a page about one appointment.
const WIDTH = "mx-auto w-full max-w-md lg:max-w-[760px]";
const HEADER_WIDE = "mx-auto w-full max-w-md lg:max-w-[1160px]";

/**
 * The page frame shared by the booking page's single-column screens. `header` and `footer` stay put while `children`
 * scroll; the rules around them span the window, the content keeps the column's width.
 */
export function BookingColumn({
  header,
  footer,
  children,
  className = "",
  wideHeader = false,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The header keeps the booking steps' 1160 px from 1024 px, so it does not jump when the booking ends. */
  wideHeader?: boolean;
}) {
  return (
    <div
      className={`booking-shell flex h-dvh w-full flex-col overflow-hidden bg-background text-[15px] text-foreground ${className}`}
    >
      {header && (
        <div className="shrink-0 border-b border-border">
          <div className={wideHeader ? HEADER_WIDE : WIDTH}>{header}</div>
        </div>
      )}
      <main className="booking-row min-h-0 flex-1 overflow-y-auto">
        <div data-testid="booking-column" className={`${WIDTH} lg:px-4 lg:py-6`}>
          {children}
        </div>
      </main>
      {footer && (
        <div className="shrink-0 border-t border-border shadow-[0_-8px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)]">
          <div className={WIDTH}>{footer}</div>
        </div>
      )}
    </div>
  );
}
