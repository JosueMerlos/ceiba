import { isApiError } from "@ceiba/api-client";
import { useState } from "react";
import { useBookAppointment, type AppointmentInput } from "../api/agenda-mutations";
import { createIdempotencyKeys } from "./idempotency-keys";

const SLOT_TAKEN = new Set(["appointments.slot_unavailable", "appointments.person_unavailable"]);

/** The hour was offered and is gone by the time it is sent: someone else took it. */
export const isSlotTaken = (error: unknown) => isApiError(error) && SLOT_TAKEN.has(error.code);

/** The hour was offered and is gone by the time it is sent: it already passed at the branch. */
export const isStartInPast = (error: unknown) =>
  isApiError(error) &&
  error.status === 422 &&
  error.errors.some((item) => item.field === "starts_at" && item.code === "in_the_past");

/** How the last attempt to book ended, when it did not book. */
export type BookingOutcome =
  /** The hour is lost, taken by someone else or already past: another one has to be chosen. */
  | { kind: "conflict"; startsAt: string; cause: "taken" | "past" }
  /** Nobody knows whether it was saved: only the very same request may be sent again. */
  | { kind: "uncertain"; body: AppointmentInput }
  | { kind: "rejected"; error: unknown };

// A 4xx is a definitive answer, except the one that says the first request is still running.
const isUncertain = (error: unknown) =>
  !isApiError(error) || error.status >= 500 || error.code === "idempotency.request_in_progress";

// Turned away before the booking was looked at (session, CSRF, rate limit): says nothing about an earlier attempt.
const NOT_PROCESSED = new Set([401, 403, 408, 429]);
const leftUnprocessed = (error: unknown) => isApiError(error) && NOT_PROCESSED.has(error.status);

function outcomeOf(
  error: unknown,
  body: AppointmentInput,
  previous: BookingOutcome | null,
): BookingOutcome {
  // A retry turned away unprocessed leaves the first attempt as uncertain as it was.
  if (isUncertain(error) || (previous?.kind === "uncertain" && leftUnprocessed(error)))
    return { kind: "uncertain", body };
  if (isSlotTaken(error)) return { kind: "conflict", startsAt: body.starts_at, cause: "taken" };
  if (isStartInPast(error)) return { kind: "conflict", startsAt: body.starts_at, cause: "past" };
  return { kind: "rejected", error };
}

/** Sends a booking and remembers how it failed, with the key that keeps a retry from booking twice. */
export function useBookingAttempt(branchId: string) {
  const book = useBookAppointment(branchId);
  const [keys] = useState(() => createIdempotencyKeys());
  const [outcome, setOutcome] = useState<BookingOutcome | null>(null);

  /** Resolves with the failure, or null once booked. */
  async function send(body: AppointmentInput) {
    try {
      await book.mutateAsync({ body, key: keys.keyFor(body) });
      return null;
    } catch (error) {
      const failure = outcomeOf(error, body, outcome);
      if (failure.kind !== "uncertain") keys.settle();
      setOutcome(failure);
      return failure;
    }
  }

  return { outcome, isBooking: book.isPending, send, clear: () => setOutcome(null) };
}
