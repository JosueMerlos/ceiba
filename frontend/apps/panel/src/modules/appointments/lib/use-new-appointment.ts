import { isApiError } from "@ceiba/api-client";
import { useMemo, useState } from "react";
import { useCustomerQuery } from "../../../platform/customers/api";
import type { AgendaProfessional } from "../api/agenda";
import { useAgendaBranchSchedule, useFreeSlots } from "../api/agenda-availability";
import { useBookAppointment, type AppointmentInput } from "../api/agenda-mutations";
import {
  useEveryActiveServiceQuery,
  useEveryServiceOverrideQuery,
  type Branch,
} from "../api/catalog";
import { useAgendaPermissions } from "./agenda-permissions";
import { todayInZone, type PlainDate } from "./agenda-time";
import { createIdempotencyKeys } from "./idempotency-keys";
import {
  ANYONE,
  dayCells,
  effectiveServices,
  findWanted,
  lostKey,
  missingParts,
  missingService,
  offeredSlots,
  seedFromAgenda,
  shownDay,
  slotsByDay,
  stripDays,
  type ProfessionalChoice,
  type WantedSlot,
} from "./new-appointment-model";
import { useNow } from "./use-now";

/** What the API accepts in one appointment. */
export const MAX_SERVICES = 5;

const SLOT_TAKEN = new Set(["appointments.slot_unavailable", "appointments.person_unavailable"]);

export interface PickedCustomer {
  id: string;
  name: string;
  phone: string;
  /** Just created here: there is no history to ask for. */
  isNew: boolean;
}

/** How the last attempt to book ended, when it did not book. */
export type BookingOutcome =
  | { kind: "conflict"; startsAt: string }
  /** Nobody knows whether it was saved: only the very same request may be sent again. */
  | { kind: "uncertain"; body: AppointmentInput }
  | { kind: "rejected"; error: unknown };

// A 4xx is a definitive answer, except the one that says the first request is still running.
const isUncertain = (error: unknown) =>
  !isApiError(error) || error.status >= 500 || error.code === "idempotency.request_in_progress";

/** The customer of the booking: the one picked here or, until someone touches it, the one whose file opened the modal. */
function useBookingCustomer(branchId: string, customerId: string | null) {
  const [picked, pick] = useState<PickedCustomer | null | undefined>(undefined);
  const fromFile = useCustomerQuery(branchId, customerId ?? "", {
    enabled: customerId !== null,
    throwOnError: false,
  });
  const record = fromFile.data?.data;
  const initial =
    record && !record.archived_at
      ? { id: record.id, name: record.full_name, phone: record.phone_e164, isNew: false }
      : null;
  return {
    customer: picked === undefined ? initial : picked,
    customerLoading: picked === undefined && fromFile.isLoading,
    pick,
  };
}

interface NewAppointmentOptions {
  branch: Branch;
  professionals: readonly AgendaProfessional[];
  /** The agenda's day. */
  date: PlainDate;
  /** The gap that opened the modal, if any. */
  startsAt: string | null;
  professionalId: string | null;
  customerId: string | null;
}

/** The selection of a new appointment, the hours the engine offers for it and the attempt to book it. */
export function useNewAppointment({
  branch,
  professionals,
  date,
  startsAt,
  professionalId,
  customerId,
}: NewAppointmentOptions) {
  const timeZone = branch.time_zone;
  const permissions = useAgendaPermissions();
  const now = useNow();
  const today = todayInZone(timeZone, now);
  const [keys] = useState(() => createIdempotencyKeys());
  const [seed] = useState(() =>
    seedFromAgenda({ date, startsAt, professionalId, now: new Date(), timeZone }),
  );
  const { customer, customerLoading, pick } = useBookingCustomer(branch.id, customerId);
  const [serviceIds, setServiceIds] = useState<readonly string[]>([]);
  const [choice, setChoice] = useState<ProfessionalChoice>(seed.choice);
  const [start, setStart] = useState(seed.day);
  const [pickedDay, setPickedDay] = useState(seed.wanted ? seed.day : null);
  const [wanted, setWanted] = useState<WantedSlot | null>(seed.wanted);
  const [notes, setNotes] = useState("");
  const [lost, setLost] = useState<ReadonlySet<string>>(new Set());
  const [outcome, setOutcome] = useState<BookingOutcome | null>(null);

  const catalog = useEveryActiveServiceQuery();
  const overrides = useEveryServiceOverrideQuery(branch.id);
  const services = useMemo(
    () => effectiveServices(catalog.data ?? [], overrides.data ?? []),
    [catalog.data, overrides.data],
  );
  const chosenServices = serviceIds.flatMap((id) => services.find((item) => item.id === id) ?? []);

  const professional = professionals.find((person) => person.id === choice) ?? null;
  const canAttend =
    choice === ANYONE || (!!professional && missingService(professional, serviceIds) === null);
  const days = stripDays(start, today);
  // One query for the whole strip: the tiles count from the same answer the hours are listed from.
  const availability = useFreeSlots({
    branchId: branch.id,
    serviceIds,
    // Asking for someone who does not do a service is a 422, not an empty list.
    professionalId: canAttend ? choice : null,
    from: days[0]!,
    to: days.at(-1)!,
  });
  const schedule = useAgendaBranchSchedule(branch.id, permissions.readsSchedules).data?.data;

  const hasServices = serviceIds.length > 0;
  const answer = canAttend ? availability.data?.data : [];
  const byDay =
    hasServices && answer
      ? slotsByDay(offeredSlots(answer, { now, choice, lost }), timeZone)
      : null;
  const cells = dayCells({ days, today, byDay, schedule: schedule ?? null });
  const day = shownDay(cells, pickedDay);
  const slots = byDay?.get(day) ?? [];
  const chosen = findWanted(slots, wanted);
  const missing = missingParts({ customer, serviceIds, chosen });

  const meta = hasServices && canAttend ? availability.data?.meta : undefined;
  const sum = (field: "duration_minutes" | "price_minor") =>
    chosenServices.reduce((total, item) => total + item[field], 0);
  const currency = chosenServices[0]?.currency;
  const total =
    hasServices && currency
      ? {
          minutes: meta?.duration_minutes ?? sum("duration_minutes"),
          priceMinor: meta?.price.amount_minor ?? sum("price_minor"),
          currency,
        }
      : null;

  const book = useBookAppointment(branch.id);

  /** Sends the appointment; resolves with the hour booked, or null when it was not. */
  async function submit() {
    if (book.isPending) return null;
    const retried = outcome?.kind === "uncertain" ? outcome.body : null;
    if (!retried && (!chosen || !customer)) return null;
    const body: AppointmentInput = retried ?? {
      customer_id: customer!.id,
      service_ids: [...serviceIds],
      // The person the summary shows, not "any": the engine could pick someone else meanwhile.
      professional_id: chosen!.professional_id,
      starts_at: chosen!.starts_at,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    try {
      await book.mutateAsync({ body, key: keys.keyFor(body) });
      return { startsAt: body.starts_at, professionalId: body.professional_id };
    } catch (error) {
      if (isUncertain(error)) {
        setOutcome({ kind: "uncertain", body });
        return null;
      }
      keys.settle();
      if (isApiError(error) && SLOT_TAKEN.has(error.code)) {
        setLost((current) => new Set(current).add(lostKey(choice, body.starts_at)));
        setWanted(null);
        setPickedDay(day);
        setOutcome({ kind: "conflict", startsAt: body.starts_at });
      } else {
        setOutcome({ kind: "rejected", error });
      }
      return null;
    }
  }

  /** Any change makes the last answer old news. */
  function changing<Args extends unknown[]>(change: (...args: Args) => void) {
    return (...args: Args) => {
      setOutcome(null);
      change(...args);
    };
  }

  const pickDay = changing((next: PlainDate) => {
    if (!days.includes(next)) setStart(next);
    setPickedDay(next);
    setWanted(null);
  });

  return {
    timeZone,
    today,
    seed,
    services,
    servicesLoading: catalog.isPending,
    customer,
    customerLoading,
    serviceIds,
    chosenServices,
    choice,
    day,
    cells,
    slots,
    chosen,
    /** Who attends the chosen hour, according to the answer. */
    assigned: professionals.find((person) => person.id === chosen?.professional_id) ?? null,
    /** The hour asked for, also while it cannot be checked yet. */
    shownStart: chosen?.starts_at ?? (byDay ? null : (wanted?.startsAt ?? null)),
    slotsLoading: hasServices && canAttend && availability.isPending,
    slotsError: hasServices && canAttend ? availability.error : null,
    retrySlots: () => void availability.refetch(),
    total,
    notes,
    missing,
    outcome,
    isBooking: book.isPending,
    submit,
    pickCustomer: changing(pick),
    toggleService: changing((id: string) =>
      setServiceIds((current) =>
        current.includes(id)
          ? current.filter((item) => item !== id)
          : current.length < MAX_SERVICES
            ? [...current, id]
            : current,
      ),
    ),
    pickProfessional: changing((next: ProfessionalChoice) => {
      // The hour stays asked for: it survives if the new person has it free too.
      setWanted((current) =>
        current
          ? { startsAt: current.startsAt, professionalId: next === ANYONE ? null : next }
          : null,
      );
      setPickedDay(day);
      setChoice(next);
    }),
    pickDay,
    pickHour: changing((startsAtPicked: string) => {
      const slot = slots.find((item) => item.starts_at === startsAtPicked);
      if (!slot) return;
      setPickedDay(day);
      setWanted({ startsAt: slot.starts_at, professionalId: slot.professional_id });
    }),
    setNotes: changing(setNotes),
  };
}

export type NewAppointment = ReturnType<typeof useNewAppointment>;
