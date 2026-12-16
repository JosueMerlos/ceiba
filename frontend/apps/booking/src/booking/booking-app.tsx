import { fromBranding } from "@ceiba/branding";
import { useApplyBranding } from "@ceiba/branding/react";
import { useTranslation } from "@ceiba/i18n";
import { CeibaMark } from "@ceiba/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { fetchBookingPage, type PageResult } from "../api/public-api";
import type { BookingPage } from "../flow/model";
import { useBookingFlow } from "../flow/use-booking-flow";
import { BookedScreen } from "./booked-screen";
import { BookingColumn } from "./booking-column";
import { CompactHeader, FullHeader } from "./booking-header";
import { BookingSheets } from "./booking-sheets";
import { ClosedBody, ClosedHeader, ClosedScreen } from "./closed-screen";
import { DetailsStep } from "./details-step";
import { LoadingSkeleton } from "./loading-skeleton";
import { ScheduleStep } from "./schedule-step";
import { ServicesStep } from "./services-step";
import { StepNav } from "./step-nav";
import { SummaryCard } from "./summary-card";
import { SummaryFooter } from "./summary-footer";
import { ui } from "./ui";
import { useWideScreen } from "./use-wide-screen";
import { WideHeader } from "./wide-header";

const SHELL =
  "booking-shell mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-background text-[15px] text-foreground";

/** The public booking page of one company: one request for the whole catalog, then the flow on the phone. */
export function BookingApp({ slug, now = new Date() }: { slug: string; now?: Date }) {
  const wide = useWideScreen();
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<{ slug: string; round: number; value: PageResult } | null>(
    null,
  );
  const current = result?.slug === slug && result.round === round ? result.value : null;

  useEffect(() => {
    const controller = new AbortController();
    fetchBookingPage(slug, controller.signal)
      .then((value) => setResult({ slug, round, value }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [slug, round]);

  const page = current?.status === "ready" ? current.page : null;
  useApplyBranding(
    page ? fromBranding(page.branding) : null,
    page?.branding.assets.favicon?.icon32,
  );

  if (!current)
    return wide ? (
      <WideColumn>
        <LoadingSkeleton className="flex flex-col" />
      </WideColumn>
    ) : (
      <LoadingSkeleton className={SHELL} />
    );
  if (current.status === "not-found") return <NotFound />;
  if (current.status === "error")
    return <LoadError onRetry={() => setRound((value) => value + 1)} />;
  // Nothing to book (booking off, no branch takes it, or no service anyone does) reads the same: call the business.
  const { company, branches, services } = current.page;
  if (!company.booking_enabled || branches.length === 0 || services.length === 0) {
    return <Closed page={current.page} wide={wide} />;
  }
  return <BookingFlowView page={current.page} slug={slug} now={now} wide={wide} />;
}

/** From 1024 px, a page that is not one of the three steps: one centered column, with no side card. */
function WideColumn({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <BookingColumn header={header} wideHeader>
      {children}
    </BookingColumn>
  );
}

function Closed({ page, wide }: { page: BookingPage; wide: boolean }) {
  return wide ? (
    <WideColumn header={<ClosedHeader page={page} />}>
      <ClosedBody page={page} />
    </WideColumn>
  ) : (
    <ClosedScreen page={page} className={SHELL} />
  );
}

function BookingFlowView({
  page,
  slug,
  now,
  wide,
}: {
  page: BookingPage;
  slug: string;
  now: Date;
  wide: boolean;
}) {
  const { t } = useTranslation("booking");
  const flow = useBookingFlow(page, slug, now);
  const { step, booked, submission } = flow.state;

  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [step]);

  if (submission.status === "closed") return <Closed page={page} wide={wide} />;
  if (wide) {
    if (step === 4 && booked)
      return (
        <WideColumn header={<WideHeader flow={flow} />}>
          <BookedScreen flow={flow} appointment={booked} wide />
          <BookingSheets flow={flow} />
        </WideColumn>
      );
    return (
      <div className="booking-shell flex h-dvh w-full flex-col overflow-hidden bg-background text-[15px] text-foreground">
        <div className="shrink-0 border-b border-border">
          <WideHeader flow={flow} />
        </div>
        <main ref={main} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-6 px-8 pt-5 pb-12">
            <StepNav flow={flow} />
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,380px)] items-start gap-10">
              <div className="min-w-0">
                {step === 1 && <ServicesStep flow={flow} wide />}
                {step === 2 && <ScheduleStep flow={flow} wide />}
                {step === 3 && <DetailsStep flow={flow} wide />}
              </div>
              <SummaryCard flow={flow} />
            </div>
          </div>
        </main>
        <BookingSheets flow={flow} />
      </div>
    );
  }
  return (
    <div className={SHELL}>
      {step === 1 && <FullHeader flow={flow} />}
      {step === 2 && <CompactHeader flow={flow} step={2} label={t("header.step2")} />}
      {step === 3 && <CompactHeader flow={flow} step={3} label={t("header.step3")} />}
      {step === 4 && <CompactHeader flow={flow} label={flow.branch.name} />}
      <main ref={main} className="booking-row min-h-0 flex-1 overflow-y-auto">
        {step === 1 && <ServicesStep flow={flow} />}
        {step === 2 && <ScheduleStep flow={flow} />}
        {step === 3 && <DetailsStep flow={flow} />}
        {step === 4 && booked && <BookedScreen flow={flow} appointment={booked} />}
      </main>
      {step <= 3 && <SummaryFooter flow={flow} />}
      <BookingSheets flow={flow} />
    </div>
  );
}

function NotFound() {
  const { t } = useTranslation("booking");
  return (
    <main className="mx-auto grid min-h-svh max-w-md place-content-center gap-4 px-4 text-center">
      <CeibaMark className="mx-auto size-14" />
      <h1 className="font-display text-3xl font-semibold">{t("notFound.title")}</h1>
      <p className="text-muted-foreground">{t("notFound.description")}</p>
    </main>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("booking");
  return (
    <main className="mx-auto grid min-h-svh max-w-md place-content-center gap-4 px-6 text-center">
      <h1 className="font-display text-2xl font-semibold">{t("loadError.title")}</h1>
      <p className="text-muted-foreground">{t("loadError.description")}</p>
      <button type="button" onClick={onRetry} className={ui.primary}>
        {t("loadError.retry")}
      </button>
    </main>
  );
}
