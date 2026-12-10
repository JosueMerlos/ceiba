import type { components } from "@ceiba/api-client";
import { delay, http, HttpResponse } from "msw";
import { CATALOG, page } from "./catalog-backend";
import { ids, problem, service, serviceOverride, validationProblem } from "./fixtures";
import { server } from "./server";

type Schemas = components["schemas"];
export type AgendaAppointment = Schemas["AgendaAppointment"];

const BRANCH = (branchId: string) => `${CATALOG}/appointments/branches/${branchId}`;

export const RECEPTION_PERMISSIONS = [
  "appointments.appointment.read",
  "appointments.appointment.create",
  "appointments.appointment.update",
  "appointments.service.read",
  "appointments.professional.read",
  "appointments.resource.read",
  "appointments.schedule.read",
  "appointments.time_off.read",
  "platform.customer.read",
  "platform.customer.create",
];

export const PROFESSIONAL_PERMISSIONS = [
  "appointments.appointment.read_own",
  "appointments.appointment.update_own",
  "appointments.service.read",
  "appointments.professional.read_own",
  "appointments.resource.read",
  "appointments.schedule.read_own",
  "appointments.time_off.manage_own",
];

export const agendaAppointment = (overrides: Partial<AgendaAppointment> = {}): AgendaAppointment =>
  ({
    id: "cita-1",
    branch_id: ids.branchA,
    professional_id: "p1",
    resource_id: null,
    customer_id: "c1",
    customer_name: "Ana Ruiz",
    status: "confirmed",
    source: "panel",
    lock_version: 0,
    rescheduled_from_id: null,
    cancelled_by: null,
    cancellation_reason: null,
    // 09:00 to 09:45 in America/Managua.
    starts_at: "2026-11-18T15:00:00.000Z",
    ends_at: "2026-11-18T15:45:00.000Z",
    services: [
      { service_id: "s1", position: 0, duration_minutes: 45, price_minor: 20_000, currency: "NIO" },
    ],
    total_price_minor: 20_000,
    currency: "NIO",
    ...overrides,
  }) as AgendaAppointment;

const named = (id: string, name: string) => ({ id, name });
const dayInManagua = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Managua" }).format(new Date(iso));

interface AvailabilityMeta {
  duration_minutes: number;
  buffer_before_minutes: number;
  price: { amount_minor: number; currency: string };
}

interface AgendaBackendOptions {
  appointments?: AgendaAppointment[];
  professionals?: {
    id: string;
    display_name: string;
    branch_ids: string[];
    service_ids: string[];
    /** False for a paused professional; listed as active when left out. */
    active?: boolean;
  }[];
  /** Left out, a service lasts 45 minutes and costs 20 000 minor units. */
  services?: ({ id: string; name: string } & Partial<Schemas["Service"]>)[];
  /** The branch's own values by service. */
  overrides?: Record<string, Partial<Schemas["ServiceOverride"]>>;
  /** Secondary reads that answer 403: the branch's own values, its hours and the customer's figures. */
  secondaryForbidden?: boolean;
  stats?: Partial<Schemas["CustomerAppointmentStats"]>;
  archivedServices?: { id: string; name: string }[];
  resources?: { id: string; name: string; active: boolean; archived_at: string | null }[];
  availability?: {
    professional_id: string;
    resource_id: string | null;
    starts_at: string;
    ends_at: string;
  }[];
  /** What the answer about the hours says of the services, over the sum of the catalog with the branch's own values. */
  availabilityMeta?: Partial<AvailabilityMeta>;
  customers?: {
    id: string;
    full_name: string;
    phone_e164: string;
    archived_at?: string | null;
  }[];
  /** The phone belonged to an archived customer: the creation brings it back instead. */
  customerRestored?: boolean;
  /** Answers the creation of a customer with a 422 on this field. */
  customerInvalid?: { field: string; message: string };
  /** Answers the read of one customer with this status instead of the customer. */
  customerReadStatus?: number;
  /** Holds the answer to a booking, to observe the form while it is in flight. */
  writeDelayMs?: number | "infinite";
  /** Forces the answer of the writes: booking, moving or changing a status. Status 0 drops the connection. */
  writeFailure?: { status: number; code: string };
  /** Someone else saves these notes first: the next save answers 409 and later reads return them. */
  notesSavedByOther?: string;
  /** Holds the answer to a notes save, to observe the form while it is in flight. */
  notesDelayMs?: number;
  /** Details by id; an id left out answers 403, like someone else's appointment for a professional. */
  details?: Record<string, AgendaAppointment & { notes: string | null }>;
  /** Answer 403 to the listing of professionals, like the API does for the `professional` role. */
  professionalsForbidden?: boolean;
  profiles?: Record<string, string>;
  branchId?: string;
  /** Opening hours; left out, the branch and everyone have none, so the whole day is closed. */
  branchSchedule?: WeeklySlot[];
  professionalSchedules?: Record<string, WeeklySlot[]>;
  /** What the server says the branch covers and closes of a professional's hours; left out, a response without `meta`. */
  professionalMeta?: Record<string, { effective: ScheduleSpan[]; branch_closed: ScheduleSpan[] }>;
  resourceSchedules?: Record<string, WeeklySlot[]>;
}

type WeeklySlot = { id: string; weekday: number; starts_at_local: string; ends_at_local: string };
type ScheduleSpan = Omit<WeeklySlot, "id">;

export function agendaBackend({
  appointments = [],
  professionals = [
    { id: "p1", display_name: "Rosa Martínez", branch_ids: [ids.branchA], service_ids: ["s1"] },
    { id: "p2", display_name: "Luis Pérez", branch_ids: [ids.branchA], service_ids: ["s1"] },
  ],
  services = [named("s1", "Corte de dama")],
  overrides = {},
  secondaryForbidden = false,
  stats = {},
  archivedServices = [],
  resources = [{ id: "r1", name: "Sillón 1", active: true, archived_at: null }],
  availability = [],
  availabilityMeta = {},
  customers = [],
  customerReadStatus,
  customerInvalid,
  customerRestored = false,
  writeDelayMs,
  writeFailure,
  details = {},
  notesSavedByOther,
  notesDelayMs = 0,
  professionalsForbidden = false,
  profiles = {},
  branchId = ids.branchA,
  branchSchedule = [],
  professionalSchedules = {},
  professionalMeta = {},
  resourceSchedules = {},
}: AgendaBackendOptions = {}) {
  const state = {
    appointmentQueries: [] as URLSearchParams[],
    professionalListCalls: 0,
    branchScheduleCalls: 0,
    availabilityQueries: [] as URLSearchParams[],
    customerQueries: [] as URLSearchParams[],
    /** Ids of every customer read one by one (the detail's phone). */
    customerReads: [] as string[],
    writes: [] as { action: string; id: string | null; body: unknown; key: string | null }[],
    createdCustomers: [] as unknown[],
    scheduleOwners: [] as string[],
    detailReads: 0,
    failure: writeFailure,
    /** What the engine offers; a test changes it to model someone else's booking. */
    availability,
    availabilityMeta,
    /** What the customer search and reads find. */
    customers,
    customerStatsReads: [] as string[],
    /** Runs when a booking arrives, before answering. */
    onWrite: undefined as (() => void) | undefined,
  };
  const catalog = services.map(({ id, name, ...rest }) =>
    service(id, name, { duration_minutes: 45, ...rest }),
  );
  const write = async (action: string, id: string | null, request: Request) => {
    const text = await request.text();
    state.writes.push({
      action,
      id,
      body: text ? JSON.parse(text) : null,
      key: request.headers.get("Idempotency-Key"),
    });
    state.onWrite?.();
    // A booking that is slow to answer, for the form to be observed while it is still in flight.
    if (action === "book" && writeDelayMs !== undefined) await delay(writeDelayMs);
    if (state.failure) {
      const { status, code } = state.failure;
      if (status === 0) return HttpResponse.error();
      return HttpResponse.json(problem(status, code), { status });
    }
    return HttpResponse.json({ data: agendaAppointment({ id: id ?? "nueva" }) }, { status: 201 });
  };
  let othersNotes: string | null = null;
  const forbidden = () => HttpResponse.json(problem(403, "access.forbidden"), { status: 403 });

  server.use(
    http.get(`${BRANCH(branchId)}/appointments`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      state.appointmentQueries.push(query);
      // Like the API: a professional filter returns only that person's appointments.
      const professionalId = query.get("professional_id");
      return HttpResponse.json({
        data: professionalId
          ? appointments.filter((item) => item.professional_id === professionalId)
          : appointments,
      });
    }),
    http.post(`${BRANCH(branchId)}/appointments`, ({ request }) => write("book", null, request)),
    // Every write moves the version up, as the API does.
    http.get(`${BRANCH(branchId)}/appointments/:id`, ({ params }) => {
      const detail = details[String(params.id)];
      state.detailReads += 1;
      if (!detail) return forbidden();
      return HttpResponse.json({
        data: {
          ...detail,
          notes: othersNotes ?? detail.notes,
          lock_version: detail.lock_version + state.writes.length,
        },
      });
    }),
    http.patch(`${BRANCH(branchId)}/appointments/:id`, async ({ params, request }) => {
      const body = await request.json();
      state.writes.push({ action: "notes", id: String(params.id), body, key: null });
      await delay(notesDelayMs);
      if (notesSavedByOther !== undefined && othersNotes === null) {
        othersNotes = notesSavedByOther;
        return HttpResponse.json(problem(409, "resource.stale"), { status: 409 });
      }
      return HttpResponse.json({ data: details[String(params.id)] });
    }),
    http.post(`${BRANCH(branchId)}/appointments/:id/:action`, ({ params, request }) =>
      write(String(params.action), String(params.id), request),
    ),
    http.get(`${BRANCH(branchId)}/availability`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      state.availabilityQueries.push(query);
      const person = query.get("professional_id");
      const requested = (query.get("service_ids") ?? "").split(",");
      // Like the API: the totals are of the services asked for, with the branch's own values.
      const total = (field: "duration_minutes" | "price_minor") =>
        catalog
          .filter((item) => requested.includes(item.id))
          .reduce((sum, item) => sum + (overrides[item.id]?.[field] ?? item[field]), 0);
      return HttpResponse.json({
        data: state.availability.filter((slot) => {
          const day = dayInManagua(slot.starts_at);
          return (
            day >= query.get("from")! &&
            day <= query.get("to")! &&
            (person === "any" || slot.professional_id === person)
          );
        }),
        meta: {
          time_zone: "America/Managua",
          duration_minutes: total("duration_minutes"),
          buffer_before_minutes: 0,
          buffer_after_minutes: 0,
          price: { amount_minor: total("price_minor"), currency: "NIO" },
          step_minutes: 15,
          ...state.availabilityMeta,
        },
      });
    }),
    http.get(`${BRANCH(branchId)}/service_overrides`, () =>
      secondaryForbidden
        ? forbidden()
        : HttpResponse.json(
            page(
              Object.entries(overrides).map(([id, values]) =>
                serviceOverride(`o-${id}`, id, branchId, values),
              ),
            ),
          ),
    ),
    http.get(`${BRANCH(branchId)}/customers/:id/appointment_stats`, ({ params }) => {
      state.customerStatsReads.push(String(params.id));
      if (secondaryForbidden) return forbidden();
      return HttpResponse.json({
        data: {
          total: 0,
          attended: 0,
          no_show: 0,
          past: 0,
          upcoming: 0,
          last_visit_at: null,
          ...stats,
        },
      });
    }),
    http.get(`${CATALOG}/branches/${branchId}/customers`, ({ request }) => {
      state.customerQueries.push(new URL(request.url).searchParams);
      return HttpResponse.json(page(state.customers));
    }),
    http.get(`${CATALOG}/branches/:branchId/customers/:id`, ({ params }) => {
      state.customerReads.push(String(params.id));
      if (customerReadStatus) {
        const code = customerReadStatus === 403 ? "forbidden" : "platform.customer.not_found";
        return HttpResponse.json(problem(customerReadStatus, code), {
          status: customerReadStatus,
        });
      }
      const customer = state.customers.find((item) => item.id === params.id);
      if (!customer) return HttpResponse.json(problem(404, "not_found"), { status: 404 });
      return HttpResponse.json({ data: { ...customer, email: null, notes: null } });
    }),
    http.post(`${CATALOG}/branches/${branchId}/customers`, async ({ request }) => {
      const body = (await request.json()) as { full_name: string; phone_e164: string };
      state.createdCustomers.push(body);
      if (customerInvalid) {
        const { field, message } = customerInvalid;
        return HttpResponse.json(validationProblem(field, "invalid", message), { status: 422 });
      }
      const now = "2026-11-17T16:00:00Z";
      const created_at = customerRestored ? "2026-02-03T15:00:00Z" : now;
      return HttpResponse.json(
        { data: { id: "c-nuevo", ...body, archived_at: null, created_at, updated_at: now } },
        { status: 201 },
      );
    }),
    http.get(`${CATALOG}/appointments/professionals`, () => {
      state.professionalListCalls += 1;
      const listed = professionals.map((person) => ({ active: true, ...person }));
      return professionalsForbidden ? forbidden() : HttpResponse.json(page(listed));
    }),
    http.get(`${BRANCH(branchId)}/professionals/:id`, ({ params }) => {
      const name = profiles[String(params.id)];
      return name
        ? HttpResponse.json({ data: { id: params.id, display_name: name, branch_ids: [branchId] } })
        : forbidden();
    }),
    http.get(`${CATALOG}/appointments/services`, ({ request }) => {
      const archived = new URL(request.url).searchParams.get("archived") === "true";
      return HttpResponse.json(page(archived ? archivedServices : catalog));
    }),
    http.get(`${BRANCH(branchId)}/resources`, () => HttpResponse.json(page(resources))),
    http.get(`${BRANCH(branchId)}/schedule`, () => {
      state.branchScheduleCalls += 1;
      return secondaryForbidden ? forbidden() : HttpResponse.json({ data: branchSchedule });
    }),
    http.get(`${BRANCH(branchId)}/professionals/:id/schedule`, ({ params }) => {
      state.scheduleOwners.push(String(params.id));
      const meta = professionalMeta[String(params.id)];
      return HttpResponse.json({
        data: professionalSchedules[String(params.id)] ?? [],
        ...(meta ? { meta } : {}),
      });
    }),
    http.get(`${BRANCH(branchId)}/resources/:id/schedule`, ({ params }) =>
      HttpResponse.json({ data: resourceSchedules[String(params.id)] ?? [] }),
    ),
    http.get(`${BRANCH(branchId)}/professionals/:id/time_offs`, () => HttpResponse.json(page([]))),
    http.get(`${BRANCH(branchId)}/resources/:id/time_offs`, () => HttpResponse.json(page([]))),
  );
  return state;
}
