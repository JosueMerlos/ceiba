import { isApiError } from "@ceiba/api-client";
import { useState } from "react";
import { useBookAppointment, type AppointmentInput } from "../api/agenda-mutations";
import { createIdempotencyKeys } from "./idempotency-keys";

const SLOT_TAKEN = new Set(["appointments.slot_unavailable", "appointments.person_unavailable"]);

/** How the last attempt to book ended, when it did not book. */
export type BookingOutcome =
  | { kind: "conflict"; startsAt: string }
  /** Nobody knows whether it was saved: only the very same request may be sent again. */
  | { kind: "uncertain"; body: AppointmentInput }
  | { kind: "rejected"; error: unknown };

// A 4xx is a definitive answer, except the one that says the first request is still running.
const isUncertain = (error: unknown) =>
  !isApiError(error) || error.status >= 500 || error.code === "idempotency.request_in_progress";

function outcomeOf(error: unknown, body: AppointmentInput): BookingOutcome {
  if (isUncertain(error)) return { kind: "uncertain", body };
  if (isApiError(error) && SLOT_TAKEN.has(error.code)) {
    return { kind: "conflict", startsAt: body.starts_at };
  }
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
      const failure = outcomeOf(error, body);
      if (failure.kind !== "uncertain") keys.settle();
      setOutcome(failure);
      return failure;
    }
  }

  return { outcome, isBooking: book.isPending, send, clear: () => setOutcome(null) };
}
