import type { components } from "@ceiba/api-client";
import { http, HttpResponse } from "msw";
import { API, ids } from "../../test/fixtures";

export const CUSTOMER_PERMISSIONS = [
  "platform.customer.read",
  "platform.customer.create",
  "platform.customer.update",
  "platform.customer.archive",
];

export const customerId = "0198f0a0-0000-7000-8000-00000000c001";

export const customersUrl = (branchId = ids.branchA) =>
  `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/branches/${branchId}/customers`;

export const historyUrl = (id = customerId, branchId = ids.branchA) =>
  `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/appointments/branches/${branchId}/customers/${id}/appointments`;

export const statsUrl = (id = customerId, branchId = ids.branchA) =>
  `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/appointments/branches/${branchId}/customers/${id}/appointment_stats`;

export const customerStats = (
  overrides: Partial<components["schemas"]["CustomerAppointmentStats"]> = {},
): components["schemas"]["CustomerAppointmentStats"] => ({
  total: 1,
  attended: 1,
  no_show: 0,
  last_visit_at: "2026-11-02T03:30:00.000Z",
  upcoming: 0,
  past: 1,
  ...overrides,
});

export const customerFixture = (
  overrides: Partial<components["schemas"]["Customer"]> = {},
): components["schemas"]["Customer"] => ({
  id: customerId,
  full_name: "Fernanda Ruiz",
  phone_e164: "+50588123456",
  email: null,
  notes: null,
  archived_at: null,
  created_at: "2026-03-03T15:00:00.000Z",
  updated_at: "2026-03-03T15:00:00.000Z",
  ...overrides,
});

export const visitFixture = (
  overrides: Partial<components["schemas"]["CustomerAppointment"]> = {},
): components["schemas"]["CustomerAppointment"] => ({
  id: "0198f0a0-0000-7000-8000-00000000d001",
  status: "completed",
  starts_at: "2026-11-02T03:30:00.000Z",
  ends_at: "2026-11-02T04:00:00.000Z",
  professional: { id: "0198f0a0-0000-7000-8000-00000000e001", display_name: "Rosa Martínez" },
  services: [{ service_id: "0198f0a0-0000-7000-8000-00000000f001", name: "Corte de cabello" }],
  ...overrides,
});

type Visit = components["schemas"]["CustomerAppointment"];
export type HistoryWhen = "upcoming" | "past";

/** One page of the history, as the server sends it. */
export const historyPage = (data: Visit[], nextCursor: string | null = null) => ({
  data,
  page: { has_more: nextCursor !== null, next_cursor: nextCursor },
});

/**
 * The history branched on `when`, like the server: each list answers on its own. `pages` maps a cursor (or "" for the
 * first page) to that page, and a missing page fails with 500; every request is recorded so a test can tell which list was asked for.
 */
export function historyHandler(
  lists: Record<HistoryWhen, Record<string, ReturnType<typeof historyPage>>>,
  requests: { when: string | null; after: string | null }[] = [],
  id = customerId,
) {
  return http.get(historyUrl(id), ({ request }) => {
    const query = new URL(request.url).searchParams;
    const when = query.get("when");
    const after = query.get("after");
    requests.push({ when, after });
    if (when !== "upcoming" && when !== "past") return HttpResponse.json({}, { status: 400 });
    const found = lists[when][after ?? ""];
    // A page the test did not set up is a server failure of that list only.
    return found ? HttpResponse.json(found) : HttpResponse.json({}, { status: 500 });
  });
}

export const consentsUrl = (id = customerId, branchId = ids.branchA) =>
  `${customersUrl(branchId)}/${id}/consents`;

export const consentFixture = (
  overrides: Partial<components["schemas"]["Consent"]> = {},
): components["schemas"]["Consent"] => ({
  id: "0198f0a0-0000-7000-8000-00000000a101",
  purpose: "appointment_reminders",
  channel: "whatsapp",
  source: "staff_entry",
  notice_version: "draft-1",
  // 9:00 a. m. of 3 Mar 2026 in Managua.
  granted_at: "2026-03-03T15:00:00.000Z",
  revoked_at: null,
  revoke_source: null,
  ...overrides,
});
