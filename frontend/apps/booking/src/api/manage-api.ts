import type { components } from "@ceiba/api-client";
import type { Slot } from "../flow/model";
import { isAbort } from "./public-api";

export type ManagedAppointment = components["schemas"]["ManagedAppointment"];
export type ManagedReminders = components["schemas"]["ManagedReminders"];
export type ReminderChannel = ManagedReminders["channels"][number]["channel"];

// A plain fetch typed with the generated contract, like the booking page's. The token goes only in the path.
const base = (slug: string, token: string) =>
  `/api/public/v1/c/${encodeURIComponent(slug)}/manage/${encodeURIComponent(token)}`;
const JSON_HEADERS = { Accept: "application/json" };
const writeHeaders = (idempotencyKey: string) => ({
  ...JSON_HEADERS,
  "Content-Type": "application/json",
  "Idempotency-Key": idempotencyKey,
});

/** What a change from the link can answer: done, the link no longer works, the window closed, or anything else. */
export type ManageFailure = { status: "invalid" } | { status: "outside" } | { status: "failed" };

export type ViewResult = { status: "ready"; appointment: ManagedAppointment } | ManageFailure;

function failure(response: Response): ManageFailure {
  if (response.status === 404) return { status: "invalid" };
  if (response.status === 422) return { status: "outside" };
  return { status: "failed" };
}

export async function fetchManaged(
  slug: string,
  token: string,
  signal?: AbortSignal,
): Promise<ViewResult> {
  try {
    const response = await fetch(base(slug, token), { headers: JSON_HEADERS, signal });
    if (!response.ok) return failure(response);
    const { data } = (await response.json()) as { data: ManagedAppointment };
    return { status: "ready", appointment: data };
  } catch (error) {
    if (isAbort(error)) throw error;
    return { status: "failed" };
  }
}

/** Free slots for the same services at the same branch, with the appointment's professional or "any". */
export async function fetchManagedAvailability(
  slug: string,
  token: string,
  query: { professionalId: string; from: string; to: string },
  signal?: AbortSignal,
): Promise<Slot[]> {
  const params = new URLSearchParams({
    professional_id: query.professionalId,
    from: query.from,
    to: query.to,
  });
  const response = await fetch(`${base(slug, token)}/availability?${params}`, {
    headers: JSON_HEADERS,
    signal,
  });
  if (!response.ok) throw new Error(`availability ${response.status}`);
  const { data } = (await response.json()) as { data: Slot[] };
  return data;
}

export async function cancelManaged(
  slug: string,
  token: string,
  idempotencyKey: string,
): Promise<ViewResult> {
  try {
    const response = await fetch(`${base(slug, token)}/cancellation`, {
      method: "POST",
      headers: writeHeaders(idempotencyKey),
    });
    if (!response.ok) return failure(response);
    const { data } = (await response.json()) as { data: ManagedAppointment };
    return { status: "ready", appointment: data };
  } catch {
    return { status: "failed" };
  }
}

export type RescheduleResult =
  | { status: "moved"; appointment: ManagedAppointment; token: string }
  | { status: "taken" }
  | ManageFailure;

export async function rescheduleManaged(
  slug: string,
  token: string,
  slot: { startsAt: string; professionalId: string },
  idempotencyKey: string,
): Promise<RescheduleResult> {
  try {
    const response = await fetch(`${base(slug, token)}/reschedule`, {
      method: "POST",
      headers: writeHeaders(idempotencyKey),
      body: JSON.stringify({ starts_at: slot.startsAt, professional_id: slot.professionalId }),
    });
    if (response.status === 201) {
      const { data, manage_token } = (await response.json()) as {
        data: ManagedAppointment;
        manage_token: string;
      };
      return { status: "moved", appointment: data, token: manage_token };
    }
    if (response.status === 409) {
      const { code } = (await response.json().catch(() => ({}))) as { code?: string };
      // A reused key is this same change still in flight, not a lost slot.
      return code?.startsWith("idempotency.") ? { status: "failed" } : { status: "taken" };
    }
    return failure(response);
  } catch {
    return { status: "failed" };
  }
}

export type RemindersResult = { status: "ready"; reminders: ManagedReminders } | ManageFailure;

export async function setManagedReminder(
  slug: string,
  token: string,
  channel: ReminderChannel,
  enabled: boolean,
  idempotencyKey: string,
): Promise<RemindersResult> {
  try {
    const response = await fetch(`${base(slug, token)}/reminders/${channel}`, {
      method: enabled ? "PUT" : "DELETE",
      headers: writeHeaders(idempotencyKey),
    });
    if (!response.ok) return failure(response);
    const { data } = (await response.json()) as { data: ManagedReminders };
    return { status: "ready", reminders: data };
  } catch {
    return { status: "failed" };
  }
}
