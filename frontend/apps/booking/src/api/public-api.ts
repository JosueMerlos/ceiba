import type { components } from "@ceiba/api-client";
import type { BookingPage, Slot } from "../flow/model";

export type BookingInput = components["schemas"]["PublicAppointmentInput"];
/** The booked appointment and the token of the link to see, move or cancel it (null if the answer had none). */
export type BookedAppointment = components["schemas"]["PublicAppointment"] & {
  manageToken: string | null;
};

// A plain fetch typed with the generated contract: the runtime client (and TanStack Query) would weigh more than the page.
const base = (slug: string) => `/api/public/v1/c/${encodeURIComponent(slug)}`;
const JSON_HEADERS = { Accept: "application/json" };

export type PageResult =
  { status: "ready"; page: BookingPage } | { status: "not-found" } | { status: "error" };

declare global {
  interface Window {
    /** Set by public/prefetch.js, which starts the page's request before the app's JS arrives. */
    __bookingPage?: { url: string; response: Promise<Response> };
  }
}

/** Whether a fetch failed because its signal was aborted (a newer request replaced it). */
export const isAbort = (error: unknown) =>
  error instanceof DOMException && error.name === "AbortError";

/** The request public/prefetch.js started, taken once and only for the same URL. */
function takePrefetched(url: string): Promise<Response> | null {
  const prefetched = window.__bookingPage;
  delete window.__bookingPage;
  return prefetched?.url === url
    ? prefetched.response.catch(() => fetch(url, { headers: JSON_HEADERS }))
    : null;
}

export async function fetchBookingPage(slug: string, signal?: AbortSignal): Promise<PageResult> {
  try {
    const url = base(slug);
    const response = await (takePrefetched(url) ?? fetch(url, { headers: JSON_HEADERS, signal }));
    if (response.status === 404) return { status: "not-found" };
    if (!response.ok) return { status: "error" };
    const { data } = (await response.json()) as { data: BookingPage };
    return { status: "ready", page: data };
  } catch (error) {
    if (isAbort(error)) throw error;
    return { status: "error" };
  }
}

export interface AvailabilityQuery {
  branchId: string;
  serviceIds: readonly string[];
  professionalId: string;
  from: string;
  to: string;
}

export async function fetchAvailability(
  slug: string,
  query: AvailabilityQuery,
  signal?: AbortSignal,
): Promise<Slot[]> {
  const params = new URLSearchParams({
    branch_id: query.branchId,
    service_ids: query.serviceIds.join(","),
    professional_id: query.professionalId,
    from: query.from,
    to: query.to,
  });
  const response = await fetch(`${base(slug)}/availability?${params}`, {
    headers: JSON_HEADERS,
    signal,
  });
  if (!response.ok) throw new Error(`availability ${response.status}`);
  const { data } = (await response.json()) as { data: Slot[] };
  return data;
}

export type BookingResult =
  | { status: "booked"; appointment: BookedAppointment }
  | { status: "taken" }
  | { status: "limited" }
  | { status: "closed" }
  | { status: "rejected"; fields: string[] }
  | { status: "failed" };

export async function createBooking(
  slug: string,
  input: BookingInput,
  idempotencyKey: string,
): Promise<BookingResult> {
  try {
    const response = await fetch(`${base(slug)}/appointments`, {
      method: "POST",
      headers: {
        ...JSON_HEADERS,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(input),
    });
    if (response.status === 201) {
      const { data, manage_token } = (await response.json()) as {
        data: components["schemas"]["PublicAppointment"];
        manage_token?: string;
      };
      return { status: "booked", appointment: { ...data, manageToken: manage_token ?? null } };
    }
    if (response.status === 409) {
      const { code } = (await response.json().catch(() => ({}))) as { code?: string };
      // A reused key means the same visit is still being booked or was booked with other details: not a lost slot.
      return code?.startsWith("idempotency.") ? { status: "failed" } : { status: "taken" };
    }
    if (response.status === 429) return { status: "limited" };
    if (response.status === 404) return { status: "closed" };
    if (response.status === 422 || response.status === 400) {
      const { errors = [] } = (await response.json().catch(() => ({}))) as {
        errors?: Array<{ field?: string }>;
      };
      const fields = errors.flatMap((error) => (error.field ? [error.field] : []));
      // A start that passed or a slot that changed while the form was open is a lost slot, not the visitor's typo.
      if (fields.some((field) => field === "starts_at" || field === "professional_id"))
        return { status: "taken" };
      return { status: "rejected", fields };
    }
    return { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
