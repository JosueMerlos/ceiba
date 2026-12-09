import { useTranslation } from "@ceiba/i18n";
import { LoadingState, PageBody, PageFrame, PageHeader, toast } from "@ceiba/ui";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ContextBranchGate } from "../../../platform/context/context-branch-gate";
import { useMe } from "../../../platform/me/me-provider";
import { asideFrame, useAsideSlot } from "../../../platform/shell/aside-slot";
import type { Branch } from "../api/catalog";
import { AgendaPanelAnchorContext } from "../components/agenda/agenda-side-panel";
import { AppointmentDetailPanel } from "../components/agenda/appointment-detail-panel";
import { NewAppointmentDialog } from "../components/agenda/new-appointment/new-appointment-dialog";
import { AgendaDateTitle } from "../components/agenda-date-title";
import { AgendaDayFilters } from "../components/agenda-day-filters";
import { AgendaToolbar, WeekProfessionalPicker } from "../components/agenda-toolbar";
import { AgendaView, preloadAgendaView } from "../components/agenda-view/agenda-view";
import { AgendaDensityContext } from "../components/agenda-view/density";
import { useNarrowScreen } from "../components/agenda-view/use-narrow-screen";
import type { AgendaSlot } from "../components/agenda-view/types";
import { NewAppointmentFab } from "../components/new-appointment-fab";
import { QueryBoundary } from "../../../platform/ui/query-boundary";
import { UpcomingArrivals } from "../components/upcoming-arrivals";
import { useAgendaDensity } from "../lib/use-agenda-density";
import { useAgendaPermissions } from "../lib/agenda-permissions";
import { addDays, mondayOf } from "../lib/agenda-time";
import { BOOKED_TOAST_ID, newAppointmentProfessional } from "../lib/new-appointment-defaults";
import { useAgendaScreen } from "../lib/use-agenda-screen";
import { useAgendaUrlState } from "../lib/use-agenda-url-state";
import { useMoveAppointment } from "../lib/use-move-appointment";
import { useAgendaSearch } from "../lib/use-agenda-search";
import { useStatusFilter } from "../lib/use-status-filter";

// The date is a calendar day, so it is formatted in UTC: no zone may move it to the neighboring day.
const shortDayFormat = new Intl.DateTimeFormat("es-NI", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const canCreateFromSlot = (canCreate: boolean, narrow: boolean, mode: string) =>
  canCreate && !(narrow && mode === "resources");

type SidePanel = { kind: "arrivals" } | { kind: "detail"; appointmentId: string } | null;

/** What opened the booking modal: the button, a gap of the agenda or a customer's file. */
interface Booking {
  slot: AgendaSlot | null;
  customerId: string | null;
}

export function AgendaPage() {
  const { t } = useTranslation("appointments");
  // The branch comes only from the global selector: /me's permissions depend on the context's branch.
  return (
    <ContextBranchGate
      what={t("catalog.branchScope.agenda")}
      header={<PageHeader title={t("agenda.title")} />}
    >
      {(branch) => <BranchAgenda key={branch.id} branch={branch} />}
    </ContextBranchGate>
  );
}

/**
 * The agenda box's top edge, measured from where the floating panels are placed (the containing block of the shell's
 * panel slot), so they open level with the grid instead of over the page's header.
 */
function useAnchorTop() {
  const ref = useRef<HTMLDivElement>(null);
  const slot = useAsideSlot();
  const [top, setTop] = useState<number>();
  useLayoutEffect(() => {
    const box = ref.current;
    const frame = asideFrame(slot);
    if (!box || !frame) return;
    const measure = () =>
      setTop(Math.round(box.getBoundingClientRect().top - frame.getBoundingClientRect().top));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(box);
    return () => observer.disconnect();
  }, [slot]);
  return { ref, top };
}

function BranchAgenda({ branch }: { branch: Branch }) {
  const { t } = useTranslation("appointments");
  const { principal } = useMe();
  const permissions = useAgendaPermissions();
  const panelId = useId();
  // A phone draws the list: no calendar library, no density, and New appointment floats.
  const narrow = useNarrowScreen();
  useEffect(() => {
    if (!narrow) preloadAgendaView();
  }, [narrow]);
  // One side panel at a time. It floats over the agenda, so it only opens when asked for.
  const [panel, setPanel] = useState<SidePanel>(null);
  const closePanel = () => setPanel(null);
  const [density, setDensity] = useAgendaDensity(principal.id);

  const url = useAgendaUrlState(branch.time_zone, { canViewResources: permissions.readsResources });
  const { date, mode, customerId, clearCustomer } = url;
  const [booking, setBooking] = useState<Booking | null>(() =>
    customerId && permissions.canCreate && permissions.readsCustomers
      ? { slot: null, customerId }
      : null,
  );
  // Read once: reloading or sharing the agenda must not open the modal again.
  useEffect(() => {
    if (customerId) clearCustomer();
  }, [customerId, clearCustomer]);
  useEffect(() => () => void toast.dismiss(BOOKED_TOAST_ID), []);
  function openBooking(slot: AgendaSlot | null) {
    setPanel(null);
    setBooking({ slot, customerId: null });
  }
  const openNew = () => openBooking(null);
  const isWeek = mode === "week";
  const screen = useAgendaScreen({
    branch,
    mode,
    date,
    weekProfessionalId: url.weekProfessionalId,
    offersFreeGaps: narrow,
  });
  const filter = useStatusFilter(screen.events, !isWeek);
  const search = useAgendaSearch(filter.shown, screen.searchTextOf, !isWeek && !narrow);
  const { ref: agendaBoxRef, top: anchorTop } = useAnchorTop();
  // The phone list offers free gaps: what the chips hide is still taken there.
  const blocks = useMemo(
    () => (narrow ? [...screen.blocks, ...filter.hiddenBusy] : screen.blocks),
    [narrow, screen.blocks, filter.hiddenBusy],
  );
  // A gap tapped on a phone books with the person whose list it is; a resource's gap names no one to book with.
  const booksFromSlot = canCreateFromSlot(permissions.canCreate, narrow, mode);
  const moveEvent = useMoveAppointment(branch.id, {
    changesProfessional: mode === "professionals",
  });

  const step = isWeek ? 7 : 1;
  const title = isWeek ? (
    t("agenda.weekTitle", {
      date: shortDayFormat.format(new Date(`${mondayOf(date)}T12:00:00Z`)),
    })
  ) : (
    <AgendaDateTitle date={date} today={screen.today} onChange={url.setDate} />
  );
  const selected =
    panel?.kind === "detail"
      ? screen.knownAppointments.find((item) => item.id === panel.appointmentId)
      : undefined;
  const drawnEvents = useMemo(
    () =>
      selected
        ? search.shown.map((event) =>
            event.id === selected.id ? { ...event, selected: true } : event,
          )
        : search.shown,
    [search.shown, selected],
  );
  const summary = t("agenda.summary", {
    count: screen.visible.length,
    pending: screen.pendingCount,
    missed: screen.missedCount,
  });
  const { canCreate } = permissions;
  const emptyMessage = (
    <p className="rounded-xl border border-dashed px-6 py-14 text-center text-muted-foreground">
      {t(permissions.readsBranch ? "agenda.empty" : "agenda.emptyOwn")}
    </p>
  );

  function renderAgenda() {
    if (screen.weekWithoutProfessional) {
      return screen.professionalsLoading ? (
        <LoadingState label={t("agenda.title")} />
      ) : (
        emptyMessage
      );
    }
    return (
      <QueryBoundary
        query={screen.appointments}
        isEmpty={() => !isWeek && screen.columns.length === 0}
        empty={emptyMessage}
      >
        {() => (
          <div className="h-full overflow-hidden rounded-xl border">
            <AgendaDensityContext.Provider value={density}>
              <AgendaView
                mode={isWeek ? "week" : "day"}
                date={date}
                timeZone={branch.time_zone}
                resources={screen.viewResources}
                events={drawnEvents}
                blocks={blocks}
                range={screen.range}
                stepMinutes={screen.stepMinutes}
                now={screen.nowLine}
                refusalOf={screen.refusalOf}
                onSelectSlot={booksFromSlot ? openBooking : undefined}
                onOpenEvent={(appointmentId) => setPanel({ kind: "detail", appointmentId })}
                onMoveEvent={moveEvent}
                onRefuseMove={(reason) =>
                  toast.error(t(reason === "closed" ? "agenda.move.closed" : "agenda.move.past"))
                }
              />
            </AgendaDensityContext.Provider>
          </div>
        )}
      </QueryBoundary>
    );
  }

  return (
    <PageFrame>
      <PageHeader
        title={title}
        description={
          screen.nowLabel ? t("agenda.summaryNow", { summary, time: screen.nowLabel }) : summary
        }
        actions={
          <AgendaToolbar
            mode={mode}
            onModeChange={url.setMode}
            canViewResources={permissions.readsResources}
            onPrevious={() => url.setDate(addDays(date, -step))}
            onToday={() => url.setDate(screen.today)}
            onNext={() => url.setDate(addDays(date, step))}
            arrivalsCount={screen.arrivals.length}
            arrivalsOpen={panel?.kind === "arrivals"}
            onToggleArrivals={() =>
              setPanel((current) => (current?.kind === "arrivals" ? null : { kind: "arrivals" }))
            }
            arrivalsPanelId={panelId}
            onNewAppointment={canCreate && !narrow ? openNew : undefined}
          />
        }
      />
      {isWeek ? (
        <WeekProfessionalPicker
          professionals={screen.assigned}
          value={screen.weekProfessionalId}
          onChange={url.setWeekProfessional}
        />
      ) : (
        <AgendaDayFilters
          filter={filter}
          search={narrow ? null : search}
          density={narrow ? null : density}
          onDensityChange={setDensity}
        />
      )}
      <PageBody ref={agendaBoxRef} className="overflow-hidden">
        {renderAgenda()}
      </PageBody>
      {narrow && canCreate ? <NewAppointmentFab onClick={openNew} /> : null}
      <AgendaPanelAnchorContext.Provider value={anchorTop}>
        {panel?.kind === "arrivals" ? (
          <UpcomingArrivals
            id={panelId}
            branchId={branch.id}
            arrivals={screen.arrivals}
            timeZone={branch.time_zone}
            professionalName={screen.professionalName}
            serviceLabel={screen.serviceLabel}
            onClose={closePanel}
          />
        ) : null}
        {selected ? (
          <AppointmentDetailPanel
            key={selected.id}
            id={panelId}
            branch={branch}
            appointment={selected}
            professionals={screen.bookable}
            professionalName={screen.professionalName}
            serviceLabel={screen.serviceLabel}
            onClose={closePanel}
          />
        ) : null}
      </AgendaPanelAnchorContext.Provider>
      {booking ? (
        <NewAppointmentDialog
          branch={branch}
          professionals={screen.bookable}
          resources={screen.resources}
          date={date}
          slot={booking.slot}
          professionalId={newAppointmentProfessional({
            mode,
            slot: booking.slot,
            weekProfessionalId: screen.weekProfessionalId,
            professionals: screen.bookable,
          })}
          customerId={booking.customerId}
          professionalName={screen.professionalName}
          serviceLabel={screen.serviceLabel}
          onClose={() => setBooking(null)}
          onBookAnother={openNew}
        />
      ) : null}
    </PageFrame>
  );
}
