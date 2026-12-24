import {
  formatClockRange,
  formatNumber,
  formatShortClock,
  formatTime,
  useTranslation,
} from "@ceiba/i18n";
import { useCallback, useMemo } from "react";
import { useMe } from "../../../platform/me/me-provider";
import {
  useAgendaAppointments,
  useAgendaProfessionals,
  useAgendaResources,
  useAgendaServiceNames,
  useProfessionalProfiles,
  type AgendaAppointment,
} from "../api/agenda";
import { useSupportMode } from "../../../platform/support-mode";
import type { Branch } from "../api/catalog";
import { appointmentActions } from "./agenda-actions";
import { bandLabel } from "./agenda-bands";
import { refusalReason, type BookableSlot } from "./agenda-bookability";
import { toCalendarEvents, toCalendarResources } from "./agenda-calendar";
import { AGENDA_LENSES, type AgendaMode } from "./agenda-lens";
import {
  NO_RESOURCE,
  mergeProfessionalColumns,
  upcomingArrivals,
  visibleAppointments,
  type AgendaColumn,
} from "./agenda-model";
import { useAgendaPermissions } from "./agenda-permissions";
import {
  addDays,
  mondayOf,
  timeOfWall,
  toWallClock,
  todayInZone,
  type PlainDate,
} from "./agenda-time";
import { useAgendaAvailability } from "./use-agenda-availability";
import { useNow } from "./use-now";

const DEFAULT_STEP_MINUTES = 15;
const WEEK_DAYS = 7;

function useStepMinutes() {
  const { modules } = useMe();
  const step = modules.find((item) => item.key === "appointments")?.settings.slot_step_minutes;
  return typeof step === "number" ? step : DEFAULT_STEP_MINUTES;
}

interface AgendaScreenOptions {
  branch: Branch;
  mode: AgendaMode;
  date: PlainDate;
  weekProfessionalId: string | null;
  /** The screen offers free gaps (the phone list): time with unknown hours must not look free. */
  offersFreeGaps: boolean;
}

/** Everything the agenda page draws, derived from the API and from what this user may read. */
export function useAgendaScreen({
  branch,
  mode,
  date,
  weekProfessionalId,
  offersFreeGaps,
}: AgendaScreenOptions) {
  const { t } = useTranslation("appointments");
  const reasonsHidden = useSupportMode() !== null;
  const permissions = useAgendaPermissions();
  const now = useNow();
  const stepMinutes = useStepMinutes();
  const timeZone = branch.time_zone;
  const today = todayInZone(timeZone, now);
  const lens = AGENDA_LENSES[mode];
  const isWeek = mode === "week";
  const { readsBranch } = permissions;

  const professionals = useAgendaProfessionals(permissions.readsProfessionals);
  const assigned = useMemo(
    () => (professionals.data ?? []).filter((item) => item.branch_ids.includes(branch.id)),
    [professionals.data, branch.id],
  );

  const days = useMemo(() => {
    if (!isWeek) return [date];
    const monday = mondayOf(date);
    return Array.from({ length: WEEK_DAYS }, (_, index) => addDays(monday, index));
  }, [isWeek, date]);

  // Staff look at one person's week; a professional's listing is already only theirs.
  const professionalId =
    isWeek && readsBranch ? (weekProfessionalId ?? assigned[0]?.id) : undefined;
  const appointments = useAgendaAppointments(branch.id, days[0]!, days.at(-1)!, {
    professionalId,
    enabled: !isWeek || !readsBranch || !!professionalId,
  });
  const todays = useAgendaAppointments(branch.id, today, today);
  const all = appointments.data?.data;
  const todaysAll = todays.data?.data;
  const visible = useMemo(() => visibleAppointments(all ?? []), [all]);

  const unknownProfessionals = useMemo(() => {
    const known = new Set((professionals.data ?? []).map((item) => item.id));
    const everyone = [...visible, ...(todaysAll ?? [])];
    return [...new Set(everyone.map((item) => item.professional_id))].filter(
      (id) => !known.has(id),
    );
  }, [professionals.data, visible, todaysAll]);
  const profiles = useProfessionalProfiles(branch.id, unknownProfessionals);

  const professionalName = useMemo(() => {
    const names = new Map((professionals.data ?? []).map((item) => [item.id, item.display_name]));
    return (id: string) => names.get(id) ?? profiles.get(id) ?? t("agenda.professionalFallback");
  }, [professionals.data, profiles, t]);

  const resources = useAgendaResources(branch.id, permissions.readsResources);
  const activeResources = useMemo(
    () => (resources.data ?? []).filter((item) => item.active && !item.archived_at),
    [resources.data],
  );

  const columns = useMemo((): AgendaColumn[] => {
    if (professionalId) return [{ id: professionalId, title: professionalName(professionalId) }];
    if (lens.ownerKind === "professional") {
      return mergeProfessionalColumns({
        branchId: branch.id,
        professionals: professionals.data ?? [],
        appointments: visible,
        nameOf: professionalName,
      });
    }
    const known = new Set(activeResources.map((item) => item.id));
    const unplaced = visible.some((item) => !item.resource_id || !known.has(item.resource_id));
    return [
      ...activeResources.map(({ id, name }) => ({ id, title: name })),
      ...(unplaced ? [{ id: NO_RESOURCE, title: t("agenda.noResource") }] : []),
    ];
  }, [
    professionalId,
    lens,
    branch.id,
    professionals.data,
    visible,
    professionalName,
    activeResources,
    t,
  ]);

  const serviceNames = useAgendaServiceNames();
  const serviceLabel = useCallback(
    (appointment: AgendaAppointment) =>
      appointment.services
        .map((line) => serviceNames.get(line.service_id) ?? t("agenda.serviceFallback"))
        .join(", "),
    [serviceNames, t],
  );

  const events = useMemo(() => {
    const clock = (iso: string) => formatTime(iso, timeZone);
    const wall = (iso: string) => timeOfWall(toWallClock(iso, timeZone));
    // By resource the column does not say who attends, so the third line does.
    const caption = (appointment: AgendaAppointment) =>
      lens.ownerKind === "resource"
        ? `${professionalName(appointment.professional_id)} · ${formatShortClock(wall(appointment.starts_at))}`
        : formatClockRange(wall(appointment.starts_at), wall(appointment.ends_at));
    return toCalendarEvents({
      appointments: visible,
      columns,
      lens,
      timeZone,
      canMove: (appointment) =>
        appointmentActions(appointment, permissions.appointment, new Date()).canReschedule,
      labelsOf: (appointment) => ({
        title: appointment.customer_name ?? t("agenda.customerFallback"),
        subtitle: serviceLabel(appointment),
        // By resource the column does not say who attends: screen readers hear it on every card, whatever its height.
        meta: t(lens.ownerKind === "resource" ? "agenda.cardMetaWith" : "agenda.cardMeta", {
          range: t("agenda.timeRange", {
            start: clock(appointment.starts_at),
            end: clock(appointment.ends_at),
          }),
          professional: professionalName(appointment.professional_id),
          status: t(`agenda.status.${appointment.status}`),
        }),
        caption: caption(appointment),
      }),
    });
  }, [
    visible,
    columns,
    lens,
    timeZone,
    permissions.appointment,
    serviceLabel,
    professionalName,
    t,
  ]);

  const availability = useAgendaAvailability({
    branchId: branch.id,
    timeZone,
    lens,
    columns,
    days,
    appointments: visible,
    appointmentsReady: appointments.isSuccess,
    closeUnknown: offersFreeGaps,
  });
  const { range, openMinutes } = availability;
  const blocks = useMemo(
    () =>
      availability.blocks.map((block) => {
        const label = bandLabel(block, lens.ownerKind, t, reasonsHidden);
        return {
          ...block,
          label,
          ariaLabel: label ? t("agenda.band.notBookable", { text: label }) : undefined,
        };
      }),
    [availability.blocks, lens.ownerKind, t, reasonsHidden],
  );

  // Always the current time at the branch, whatever day is on screen: yesterday is as past as an hour ago.
  const bookableFrom = toWallClock(now.toISOString(), timeZone);
  const refusalOf = useCallback(
    (slot: BookableSlot, minutes?: number) =>
      refusalReason(blocks, slot, { bookableFrom, timeZone, window: range }, minutes),
    [blocks, bookableFrom, timeZone, range],
  );

  const viewResources = useMemo(
    () =>
      toCalendarResources({
        columns,
        events,
        openMinutesOf: (id) => openMinutes.get(id) ?? null,
        kind: lens.ownerKind,
        labels: {
          detail: (count, hours) =>
            t("agenda.columnMeta", {
              count,
              hours: formatNumber(hours, { maximumFractionDigits: 1 }),
            }),
          occupancy: (percent) => t("agenda.occupancy", { percent }),
        },
      }),
    [columns, events, openMinutes, lens.ownerKind, t],
  );

  const arrivals = useMemo(() => upcomingArrivals(todaysAll ?? [], now), [todaysAll, now]);

  // The search looks at who comes and who attends; the professional's name is not on the card in their own column.
  const searchTexts = useMemo(
    () =>
      new Map(
        visible.map((appointment) => [
          appointment.id,
          `${appointment.customer_name ?? ""} ${professionalName(appointment.professional_id)}`,
        ]),
      ),
    [visible, professionalName],
  );
  const searchTextOf = useCallback(
    (event: { id: string; title: string }) => searchTexts.get(event.id) ?? event.title,
    [searchTexts],
  );

  return {
    appointments,
    knownAppointments: [...(all ?? []), ...(todaysAll ?? [])],
    visible,
    assigned,
    /** Who can take a new or moved appointment: assigned to the branch and not paused. */
    bookable: assigned.filter((person) => person.active),
    resources: activeResources,
    columns,
    viewResources,
    events,
    blocks,
    range,
    today,
    stepMinutes,
    weekProfessionalId: professionalId ?? null,
    /** The week view needs a person and the branch has nobody (or the list has not arrived). */
    weekWithoutProfessional: isWeek && readsBranch && !professionalId,
    professionalsLoading: professionals.isLoading,
    pendingCount: visible.filter((item) => item.status === "scheduled").length,
    missedCount: visible.filter((item) => item.status === "no_show").length,
    /** The time at the branch, only while the day shown is today. */
    nowLabel: days.includes(today) ? formatTime(now.toISOString(), timeZone) : null,
    searchTextOf,
    /** The current-time line, only drawn while today is on screen. */
    nowLine: days.includes(today) ? bookableFrom : null,
    refusalOf,
    arrivals,
    professionalName,
    serviceLabel,
  };
}
