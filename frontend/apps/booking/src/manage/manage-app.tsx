import { fromBranding } from "@ceiba/branding";
import { useApplyBranding } from "@ceiba/branding/react";
import { useTranslation } from "@ceiba/i18n";
import { useCallback, useEffect, useState } from "react";
import { fetchManaged, type ManagedAppointment } from "../api/manage-api";
import { fetchBookingPage } from "../api/public-api";
import { LoadingSkeleton } from "../booking/loading-skeleton";
import { ui } from "../booking/ui";
import type { BookingPage } from "../flow/model";
import { managePath } from "../slug";
import { AppointmentView } from "./appointment-view";
import { CancelledView } from "./cancelled-view";
import { InvalidLinkView } from "./invalid-link-view";
import { RescheduleView } from "./reschedule-view";

const SKELETON =
  "booking-shell mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-background text-[15px] text-foreground lg:max-w-[760px]";

type View =
  | { name: "loading" }
  | { name: "error" }
  | { name: "invalid" }
  | { name: "appointment"; appointment: ManagedAppointment; justMoved: boolean }
  | { name: "reschedule"; appointment: ManagedAppointment }
  | { name: "cancelled"; appointment: ManagedAppointment };

/** What the context of every view of the link holds: where it is, the company's page and how to leave a view. */
export interface ManageContext {
  slug: string;
  token: string;
  page: BookingPage | null;
  /** The company's booking page does not exist: there is nowhere to send the customer for a new booking. */
  pageClosed: boolean;
  now: Date;
  /** The appointment changed (or the link stopped working): show what the server says now. */
  reload: () => void;
  invalid: () => void;
}

/**
 * The customer's own appointment, from the signed link of its messages or of the booking: see it, move it or cancel it
 * while the company's window is open, and turn each reminder channel off or on again. The company's page (brand, phones,
 * branch hours) is loaded in parallel; the booking page's prefetch already started it.
 */
export function ManageApp({
  slug,
  token: initialToken,
  now = new Date(),
}: {
  slug: string;
  token: string;
  now?: Date;
}) {
  const [token, setToken] = useState(initialToken);
  const [page, setPage] = useState<BookingPage | null>(null);
  const [pageClosed, setPageClosed] = useState(false);
  const [view, setView] = useState<View>({ name: "loading" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchBookingPage(slug, controller.signal)
      .then((result) => {
        if (result.status === "ready") setPage(result.page);
        else if (result.status === "not-found") setPageClosed(true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    const controller = new AbortController();
    fetchManaged(slug, token, controller.signal)
      .then((result) => {
        if (result.status === "ready") {
          const { appointment } = result;
          setView((current) =>
            appointment.status === "cancelled"
              ? { name: "cancelled", appointment }
              : {
                  name: "appointment",
                  appointment,
                  justMoved: current.name === "appointment" && current.justMoved,
                },
          );
        } else setView(result.status === "invalid" ? { name: "invalid" } : { name: "error" });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [slug, token, round]);

  useApplyBranding(
    page ? fromBranding(page.branding) : null,
    page?.branding.assets.favicon?.icon32,
  );

  const reload = useCallback(() => setRound((value) => value + 1), []);
  const invalid = useCallback(() => setView({ name: "invalid" }), []);
  const context: ManageContext = { slug, token, page, pageClosed, now, reload, invalid };

  switch (view.name) {
    case "loading":
      return <LoadingSkeleton className={SKELETON} />;
    case "error":
      return <LoadError onRetry={reload} />;
    case "invalid":
      return <InvalidLinkView context={context} />;
    case "cancelled":
      return <CancelledView context={context} appointment={view.appointment} />;
    case "reschedule":
      return (
        <RescheduleView
          context={context}
          appointment={view.appointment}
          onBack={() =>
            setView({ name: "appointment", appointment: view.appointment, justMoved: false })
          }
          onMoved={(appointment, movedToken) => {
            // The page keeps working on the new link, and a reload lands on it: the old one stopped working.
            window.history.replaceState(null, "", managePath(slug, movedToken));
            setToken(movedToken);
            setView({ name: "appointment", appointment, justMoved: true });
          }}
        />
      );
    case "appointment":
      return (
        <AppointmentView
          context={context}
          appointment={view.appointment}
          justMoved={view.justMoved}
          onReschedule={() => setView({ name: "reschedule", appointment: view.appointment })}
          onCancelled={(appointment) => setView({ name: "cancelled", appointment })}
        />
      );
  }
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("booking");
  return (
    <main className="mx-auto grid min-h-svh max-w-md place-content-center gap-4 px-6 text-center">
      <h1 className="font-display text-2xl font-semibold">{t("manage.loadError")}</h1>
      <button type="button" onClick={onRetry} className={ui.primary}>
        {t("manage.retry")}
      </button>
    </main>
  );
}
