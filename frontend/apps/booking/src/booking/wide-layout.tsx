import type { ReactNode, RefObject } from "react";
import type { BookingFlow } from "../flow/use-booking-flow";
import { FRAME } from "./booking-column";
import { StepNav } from "./step-nav";
import { SummaryCard } from "./summary-card";
import { WideHeader } from "./wide-header";

// The header and the steps share one width, so nothing jumps between the steps and the booked page.
const WIDE_PAGE = "mx-auto w-full max-w-[1160px] px-8";
// The content on the left and the fixed card on the right; `items-start` leaves the card room to stick.
const BESIDE_CARD = "grid grid-cols-[minmax(0,1fr)_minmax(320px,380px)] items-start gap-10";

/**
 * A computer's page: an optional header (the page's banner) across the window and, below it, the content that scrolls.
 * A `header` that brings its own banner landmark sets `ownBanner`, so the page has only one.
 */
function WideFrame({
  header,
  ownBanner = false,
  mainRef,
  children,
}: {
  header?: ReactNode;
  ownBanner?: boolean;
  mainRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const Bar = ownBanner ? "div" : "header";
  return (
    <div className={FRAME}>
      {header && (
        <Bar className="shrink-0 border-b border-border">
          <div className={WIDE_PAGE}>{header}</div>
        </Bar>
      )}
      <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}

/** A page that is not one of the three steps: one centered column up to 760 px, with no side card. */
export function WideColumn({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <WideFrame header={header}>
      <div data-testid="booking-column" className="mx-auto w-full max-w-[760px] px-4 py-6">
        {children}
      </div>
    </WideFrame>
  );
}

/** The three steps: the step indicator above, the step on the left and «Su cita» fixed on the right. */
export function WideSteps({
  flow,
  mainRef,
  children,
}: {
  flow: BookingFlow;
  mainRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <WideFrame header={<WideHeader flow={flow} />} mainRef={mainRef}>
      <div className={`${WIDE_PAGE} flex flex-col gap-6 pt-5 pb-12`}>
        <StepNav flow={flow} />
        <div className={BESIDE_CARD}>
          <div className="min-w-0">{children}</div>
          <SummaryCard flow={flow} />
        </div>
      </div>
    </WideFrame>
  );
}

/**
 * A page about one appointment with what can be done with it: the appointment on the left and `card` fixed on the
 * right, at the steps' width. `header` brings its own banner landmark.
 */
export function WideBesideCard({
  header,
  card,
  children,
}: {
  header: ReactNode;
  card: ReactNode;
  children: ReactNode;
}) {
  return (
    <WideFrame header={header} ownBanner>
      <div data-testid="booking-wide-page" className={`${WIDE_PAGE} ${BESIDE_CARD} pt-8 pb-14`}>
        <div className="flex min-w-0 flex-col gap-7">{children}</div>
        {card}
      </div>
    </WideFrame>
  );
}
