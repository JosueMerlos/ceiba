import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  type BookedAppointment,
  createBooking,
  fetchAvailability,
  isAbort,
} from "../api/public-api";
import {
  addDays,
  type BookingPage,
  capableProfessionals,
  effectiveServices,
  type Branch,
  localDay,
  MAX_SERVICES,
  missingDetails,
  STRIP_DAYS,
  type Slot,
} from "./model";

export type Step = 1 | 2 | 3 | 4;
export type Sheet = "branches" | "contact" | "notice" | null;
/** Where the last attempt to book stands; only the form (step 3) shows it. */
export type Submission =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "limited" }
  | { status: "failed" }
  | { status: "rejected"; fields: string[] }
  | { status: "closed" };
const IDLE: Submission = { status: "idle" };
export const ANYONE = "any";

interface State {
  step: Step;
  branchId: string;
  serviceIds: string[];
  category: string | null;
  professionalId: string;
  day: string;
  slot: Slot | null;
  taken: string[];
  name: string;
  phone: string;
  email: string;
  note: string;
  noteOpen: boolean;
  remindWhatsapp: boolean;
  remindEmail: boolean;
  conflict: boolean;
  submission: Submission;
  booked: BookedAppointment | null;
  idempotencyKey: string | null;
  sheet: Sheet;
}

const patch = (state: State, change: Partial<State>): State => ({ ...state, ...change });
type DetailField =
  "name" | "phone" | "email" | "note" | "noteOpen" | "remindWhatsapp" | "remindEmail";
const slotKey = (slot: Slot) => `${slot.starts_at}|${slot.professional_id}`;

function fresh(branchId: string, today: string): State {
  return {
    step: 1,
    branchId,
    serviceIds: [],
    category: null,
    professionalId: ANYONE,
    day: today,
    slot: null,
    taken: [],
    name: "",
    phone: "",
    email: "",
    note: "",
    noteOpen: false,
    remindWhatsapp: false,
    remindEmail: false,
    conflict: false,
    submission: IDLE,
    booked: null,
    idempotencyKey: null,
    sheet: null,
  };
}

/** A v4 UUID; `crypto.randomUUID` is missing on older phones (Safari before 15.4) and outside secure contexts. */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The step the state can actually show. History entries outlive what they needed: the browser's forward button can
 * return to the form after its slot was lost, or to step 2 after a fresh start.
 */
function reachableStep(state: State): Step {
  if (state.step === 4) return state.booked ? 4 : 1;
  if (state.step === 3 && (!state.slot || !state.idempotencyKey))
    return state.serviceIds.length > 0 ? 2 : 1;
  if (state.step === 2 && state.serviceIds.length === 0) return 1;
  return state.step;
}

type Availability = { key: string; status: "loading" | "ready" | "error"; slots: Slot[] };

/** Free slots for the whole strip in one request; a refresh of the same query keeps the slots already shown. */
function useAvailability(
  slug: string,
  query: { branchId: string; serviceIds: string[]; professionalId: string; from: string } | null,
) {
  const key = query ? JSON.stringify(query) : "";
  const [state, setState] = useState<Availability>({ key: "", status: "loading", slots: [] });
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    fetchAvailability(
      slug,
      { ...query, to: addDays(query.from, STRIP_DAYS - 1) },
      controller.signal,
    )
      .then((slots) => setState({ key, status: "ready", slots }))
      .catch((error: unknown) => {
        if (!isAbort(error)) setState({ key, status: "error", slots: [] });
      });
    return () => controller.abort();
    // `key` stands for `query`, which is rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, key, round]);

  const current = state.key === key ? state : { key, status: "loading" as const, slots: [] };
  const refresh = () => {
    setState((previous) =>
      previous.slots.length > 0 ? previous : { ...previous, status: "loading" },
    );
    setRound((value) => value + 1);
  };
  return { ...current, refresh };
}

export function useBookingFlow(page: BookingPage, slug: string, now: Date) {
  const firstBranch = page.branches[0]!;
  // Each branch has its own "today": a company may have branches in different time zones.
  const todayAt = useCallback((at: Branch) => localDay(now, at.time_zone), [now]);
  const [stored, set] = useReducer(patch, undefined, () =>
    fresh(firstBranch.id, todayAt(firstBranch)),
  );
  const state = useMemo(() => ({ ...stored, step: reachableStep(stored) }), [stored]);
  const busy = useRef(false);

  const branch = page.branches.find((candidate) => candidate.id === state.branchId) ?? firstBranch;
  const today = todayAt(branch);
  const services = useMemo(() => effectiveServices(page, branch.id), [page, branch.id]);
  const chosen = state.serviceIds.flatMap((id) => services.filter((service) => service.id === id));
  const capable = capableProfessionals(page, branch.id, state.serviceIds);
  const professionalId =
    state.professionalId !== ANYONE && capable.some((person) => person.id === state.professionalId)
      ? state.professionalId
      : ANYONE;
  const chosenProfessional = capable.find((person) => person.id === professionalId) ?? null;

  const availability = useAvailability(
    slug,
    state.step >= 2 && state.step <= 3 && capable.length > 0
      ? { branchId: branch.id, serviceIds: state.serviceIds, professionalId, from: today }
      : null,
  );
  const slots = useMemo(() => {
    const seen = new Set<string>();
    return availability.slots.filter((slot) => {
      if (state.taken.includes(slotKey(slot)) || seen.has(slot.starts_at)) return false;
      seen.add(slot.starts_at);
      return true;
    });
  }, [availability.slots, state.taken]);

  const assigned = state.slot
    ? (page.professionals.find((person) => person.id === state.slot!.professional_id) ?? null)
    : null;
  const missing = missingDetails({ name: state.name, phone: state.phone, email: state.email });

  const go = useCallback((step: Step, change: Partial<State> = {}) => {
    window.history.pushState({ bookingStep: step }, "");
    set({ ...change, step, sheet: null });
  }, []);

  // A new history entry, as any other move: the browser's back button then returns to the step the visitor left.
  const backTo = (step: Step) => {
    if (step < state.step && state.submission.status !== "submitting")
      go(step, { conflict: false });
  };

  const isBooked = state.booked !== null;
  useEffect(() => {
    // The phone's back button walks the steps; once booked, going back starts a new booking.
    const onPop = (event: PopStateEvent) => {
      const step = (event.state as { bookingStep?: Step } | null)?.bookingStep ?? 1;
      if (isBooked) set(fresh(branch.id, today));
      // Leaving the form lifts the wait notice: the next attempt is the server's to judge.
      else
        set({
          step: Math.min(step, 3) as Step,
          sheet: null,
          ...(step < 3 ? { submission: IDLE } : {}),
        });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [branch.id, today, isBooked]);

  const servicesFull = state.serviceIds.length >= MAX_SERVICES;
  const toggleService = (id: string) => {
    const chosenAlready = state.serviceIds.includes(id);
    if (!chosenAlready && servicesFull) return;
    set({
      serviceIds: chosenAlready
        ? state.serviceIds.filter((other) => other !== id)
        : [...state.serviceIds, id],
      slot: null,
    });
  };
  const chooseBranch = (at: Branch) =>
    set({ branchId: at.id, day: todayAt(at), sheet: null, slot: null });
  // Any change of who or when drops the chosen slot and the "it was just taken" notice with it.
  const pickProfessional = (id: string) => set({ professionalId: id, slot: null, conflict: false });
  const pickDay = (day: string) => set({ day, slot: null, conflict: false });
  // The form's request belongs to the time it was opened for; another time waits for «Continuar» and a new key.
  const pickSlot = (slot: Slot) => set({ slot, conflict: false, idempotencyKey: null });
  const pickCategory = (category: string | null) => set({ category });
  const openSheet = (sheet: Sheet) => set({ sheet });
  const editDetails = (change: Partial<Pick<State, DetailField>>) => set(change);

  const toDetails = () =>
    // A new key for each visit to the form: another slot is another request, never a replay of the previous one.
    go(3, { idempotencyKey: newIdempotencyKey(), submission: IDLE, conflict: false });

  async function confirm() {
    const limited = state.submission.status === "limited";
    if (busy.current || limited || missing.length > 0 || !state.slot || !state.idempotencyKey)
      return;
    busy.current = true;
    set({ submission: { status: "submitting" } });
    const email = state.email.trim();
    const result = await createBooking(
      slug,
      {
        branch_id: branch.id,
        service_ids: state.serviceIds,
        professional_id: state.slot.professional_id,
        starts_at: state.slot.starts_at,
        customer: { full_name: state.name.trim(), phone: state.phone, ...(email ? { email } : {}) },
        ...(state.note.trim() ? { notes: state.note.trim() } : {}),
        reminders: { whatsapp: state.remindWhatsapp, email: !!email && state.remindEmail },
      },
      state.idempotencyKey,
    );
    busy.current = false;
    switch (result.status) {
      case "booked":
        window.history.replaceState({ bookingStep: 4 }, "");
        set({ submission: IDLE, step: 4, booked: result.appointment });
        return;
      case "taken":
        // Back to the slots through history, so the back button keeps matching the screen.
        set({
          submission: IDLE,
          conflict: true,
          slot: null,
          // The form's key belongs to the slot just lost; the next slot gets a new one from "Continuar".
          idempotencyKey: null,
          taken: [...state.taken, slotKey(state.slot)],
        });
        window.history.back();
        availability.refresh();
        return;
      case "rejected":
        set({ submission: { status: "rejected", fields: result.fields } });
        return;
      default:
        set({ submission: { status: result.status } });
    }
  }

  return {
    state,
    slug,
    page,
    branch,
    today,
    todayAt,
    services,
    servicesFull,
    chosen,
    capable,
    professionalId,
    chosenProfessional,
    availability,
    slots,
    assigned,
    missing,
    go,
    backTo,
    toggleService,
    chooseBranch,
    pickProfessional,
    pickDay,
    pickSlot,
    pickCategory,
    openSheet,
    editDetails,
    toDetails,
    confirm,
    restart: () => {
      window.history.replaceState({ bookingStep: 1 }, "");
      set(fresh(branch.id, today));
    },
  };
}

export type BookingFlow = ReturnType<typeof useBookingFlow>;
