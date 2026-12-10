import { useMemo, useState } from "react";
import { useCustomerQuery } from "../../../platform/customers/api";
import type { AgendaProfessional } from "../api/agenda";
import { useAgendaBranchSchedule, useFreeSlots } from "../api/agenda-availability";
import type { AppointmentInput } from "../api/agenda-mutations";
import {
  useEveryActiveServiceQuery,
  useEveryServiceOverrideQuery,
  type Branch,
} from "../api/catalog";
import { useAgendaPermissions } from "./agenda-permissions";
import { dayInZone, todayInZone, type PlainDate } from "./agenda-time";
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
import { useBookingAttempt } from "./use-booking-attempt";
import { useNow } from "./use-now";

/** What the API accepts in one appointment. */
export const MAX_SERVICES = 5;

export interface PickedCustomer {
  id: string;
  name: string;
  phone: string;
  /**
   * "created" here has no history to ask for; "restored" (its phone was an archived customer's) starts again from now, and
   * the server only counts what was booked since, wherever it is picked again.
   */
  origin: "known" | "created" | "restored";
}

/** The customer of the booking: the one picked here or, until someone touches it, the one whose file opened the modal. */
type Listed = ReturnType<typeof effectiveServices>[number];

/** Every service ever listed here, latest values first, so a chosen one keeps its card after it leaves the catalog. */
const byIdOf = (known: ReadonlyMap<string, Listed>, listed: readonly Listed[]) =>
  new Map([...known, ...listed.map((item) => [item.id, item] as const)]);

function useBookingCustomer(branchId: string, customerId: string | null) {
  const [picked, setPicked] = useState<PickedCustomer | null | undefined>(undefined);
  const fromFile = useCustomerQuery(branchId, customerId ?? "", {
    enabled: customerId !== null,
    throwOnError: false,
  });
  const record = fromFile.data?.data;
  const initial =
    record && !record.archived_at
      ? {
          id: record.id,
          name: record.full_name,
          phone: record.phone_e164,
          origin: "known" as const,
        }
      : null;
  return {
    customer: picked === undefined ? initial : picked,
    customerLoading: picked === undefined && fromFile.isLoading,
    pick: setPicked,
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
  const { outcome, isBooking, send, clear } = useBookingAttempt(branch.id);

  const catalog = useEveryActiveServiceQuery({ throwOnError: false });
  const overrides = useEveryServiceOverrideQuery(branch.id);
  // A failed read that is tried again goes back to pending without data: once it has failed, the branch's values stay
  // unknown until it succeeds, instead of emptying the list on every retry or reconnection.
  const branchValuesUnknown = overrides.data === undefined && overrides.errorUpdateCount > 0;
  // The base price and duration are not the branch's: nothing is listed until both are known.
  const servicesLoading =
    catalog.isPending || (!catalog.isLoadingError && overrides.isPending && !branchValuesUnknown);
  const active = useMemo(
    () => (servicesLoading ? [] : effectiveServices(catalog.data ?? [], overrides.data ?? [])),
    [servicesLoading, catalog.data, overrides.data],
  );
  // A chosen service archived meanwhile leaves the catalog but not the selection: it stays listed, to be unmarked.
  const [seen, setSeen] = useState(() => ({ from: active, byId: byIdOf(new Map(), active) }));
  if (seen.from !== active) setSeen({ from: active, byId: byIdOf(seen.byId, active) });
  const services = useMemo(() => {
    const gone = serviceIds.flatMap((id) =>
      active.some((item) => item.id === id) ? [] : (seen.byId.get(id) ?? []),
    );
    return gone.length > 0 ? [...active, ...gone] : active;
  }, [active, serviceIds, seen.byId]);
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
  const answer = availability.data?.data;
  const bufferBeforeMinutes = availability.data?.meta.buffer_before_minutes ?? 0;
  // Memoized: every slot is converted to the branch's zone, and typing a note renders this again.
  const byDay = useMemo(() => {
    if (serviceIds.length === 0) return null;
    const offered = canAttend ? answer : [];
    return offered
      ? slotsByDay(
          offeredSlots(offered, { now, choice, serviceIds, lost, bufferBeforeMinutes }),
          timeZone,
        )
      : null;
  }, [serviceIds, canAttend, answer, now, choice, lost, bufferBeforeMinutes, timeZone]);
  // The chosen hour is only as good as an answer that covers its day: once such an answer no longer offers it, it is let
  // go, and it does not come back by itself if a later answer offers it again. An answer for another week says nothing
  // about it, so moving the strip away and back keeps it. While another query is pending there is no answer yet, so the
  // hour survives a change of professional that still offers it. Checked once per answer, while rendering.
  const answered = availability.isSuccess ? byDay : null;
  const [checkedAnswer, setCheckedAnswer] = useState(answered);
  if (answered !== checkedAnswer) {
    setCheckedAnswer(answered);
    const covered = !!wanted && days.includes(dayInZone(wanted.startsAt, timeZone));
    const offered =
      !answered ||
      !covered ||
      [...answered.values()].some((slots) => findWanted(slots, wanted) !== null);
    // Forgetting it (not just hiding it) is what keeps a later answer from selecting it again.
    if (wanted && !offered) setWanted(null);
  }
  const cells = dayCells({ days, today, byDay, schedule: schedule ?? null });
  const day = shownDay(cells, pickedDay);
  const slots = byDay?.get(day) ?? [];
  const chosen = findWanted(slots, wanted);
  const missing = missingParts({ hasCustomer: customer !== null, serviceIds, chosen });

  const meta = hasServices && canAttend ? availability.data?.meta : undefined;
  const sum = (field: "duration_minutes" | "price_minor") =>
    branchValuesUnknown ? null : chosenServices.reduce((total, item) => total + item[field], 0);
  // The answer prices the services as they are now; the catalog's currency is only a fallback.
  const priced = meta?.price.currency;
  const currency = priced === "NIO" || priced === "USD" ? priced : chosenServices[0]?.currency;
  const total =
    hasServices && currency
      ? {
          minutes: meta?.duration_minutes ?? sum("duration_minutes"),
          priceMinor: meta?.price.amount_minor ?? sum("price_minor"),
          currency,
        }
      : null;

  const live = {
    customer,
    chosenServices,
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
    total,
    missing,
  };
  // While the answer is pending or unknown, what is on screen is what was sent: the engine may already offer something else.
  const frozen = isBooking || outcome?.kind === "uncertain";
  const [sent, setSent] = useState<typeof live | null>(null);

  function newBody(): AppointmentInput | null {
    if (!chosen || !customer) return null;
    return {
      customer_id: customer.id,
      service_ids: [...serviceIds],
      // The person the summary shows, not "any": the engine could pick someone else meanwhile.
      professional_id: chosen.professional_id,
      starts_at: chosen.starts_at,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
  }

  /** Sends the appointment; resolves with the hour booked, or null when it was not. */
  async function submit() {
    const body = outcome?.kind === "uncertain" ? outcome.body : newBody();
    if (!body || isBooking) return null;
    if (outcome?.kind !== "uncertain") setSent(live);
    const failure = await send(body);
    if (!failure) return { startsAt: body.starts_at, professionalId: body.professional_id };
    if (failure.kind === "conflict") {
      setLost((current) => new Set(current).add(lostKey({ choice, serviceIds }, body.starts_at)));
      setWanted(null);
      setPickedDay(day);
    }
    return null;
  }

  /** Any change makes the last answer old news. */
  function changing<Args extends unknown[]>(change: (...args: Args) => void) {
    return (...args: Args) => {
      clear();
      change(...args);
    };
  }

  // The hour stays asked for: another day only hides it, and coming back to its day shows it chosen if still free.
  const pickDay = changing((next: PlainDate) => {
    if (!days.includes(next)) setStart(next);
    setPickedDay(next);
  });

  return {
    timeZone,
    today,
    seed,
    services,
    servicesLoading,
    servicesFailed: catalog.isLoadingError,
    retryServices: () => void catalog.refetch(),
    branchValuesUnknown,
    retryBranchValues: () => void overrides.refetch(),
    retryingBranchValues: overrides.isFetching,
    customerLoading,
    serviceIds,
    choice,
    ...(frozen && sent ? sent : live),
    frozen,
    retrySlots: () => void availability.refetch(),
    notes,
    outcome,
    isBooking,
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
      setWanted({
        startsAt: slot.starts_at,
        professionalId: choice === ANYONE ? null : slot.professional_id,
      });
    }),
    setNotes: changing(setNotes),
  };
}

export type NewAppointment = ReturnType<typeof useNewAppointment>;
