import type { components } from "@ceiba/api-client";
import { http, HttpResponse } from "msw";
import { CATALOG, page } from "./catalog-backend";
import { problem, validationProblem } from "./fixtures";
import { server } from "./server";

type Professional = components["schemas"]["Professional"];
type ProfessionalDetail = components["schemas"]["ProfessionalDetail"];
type Contact = Pick<ProfessionalDetail, "phone" | "email">;
type Resource = components["schemas"]["Resource"];
type TimeOff = components["schemas"]["TimeOff"];
type Slot = components["schemas"]["WeeklyScheduleSlot"];
type UpcomingDetails = components["schemas"]["UpcomingAppointmentsProblem"]["details"];

const STAFF = `${CATALOG}/appointments`;

// A company manager: manages the whole team and the resources of the company's branches.
export const STAFF_MANAGER_PERMISSIONS = [
  "appointments.service.read",
  "appointments.professional.read",
  "appointments.professional.manage",
  "appointments.professional.assign",
  "appointments.resource.read",
  "appointments.resource.manage",
  "appointments.schedule.read",
  "appointments.schedule.manage",
  "appointments.time_off.read",
  "appointments.time_off.manage",
];

// Reads everything, changes nothing.
export const STAFF_READER_PERMISSIONS = [
  "appointments.service.read",
  "appointments.professional.read",
  "appointments.resource.read",
  "appointments.schedule.read",
  "appointments.time_off.read",
];

/** The 422 the API answers when archiving someone or something that appointments still count on. */
export const upcomingProblem = (details: UpcomingDetails) => ({
  type: "urn:ceiba:error:appointments.has_upcoming_appointments",
  title: "Tiene citas por delante",
  status: 422,
  code: "appointments.has_upcoming_appointments",
  instance: "/api/v1/archive",
  request_id: "req-upcoming",
  details,
});

/** Same filter the API applies: `archived=true` ignores `active`; otherwise only the unarchived, by `active` if given. */
const inFilter = (item: { archived_at: string | null; active: boolean }, query: URLSearchParams) =>
  (item.archived_at !== null) === (query.get("archived") === "true") &&
  (query.get("archived") === "true" ||
    query.get("active") === null ||
    String(item.active) === query.get("active"));

const problemOf = (status: number) => problem(status, `http.${status}`, "Error");

const forbidden = () =>
  HttpResponse.json(
    {
      type: "urn:ceiba:error:authz.forbidden",
      title: "Prohibido",
      status: 403,
      code: "authz.forbidden",
    },
    { status: 403 },
  );

interface StaffBackendOptions {
  professionals?: Professional[];
  resources?: Resource[];
  /** Weekly slots by owner id (professional or resource). */
  schedules?: Record<string, Slot[]>;
  /** Weekly slots of each branch by branch id: what «Usar horario de la sucursal» copies. */
  branchSchedules?: Record<string, Slot[]>;
  /** Absences by owner id, as the branch-scoped lists return them. */
  timeOffs?: Record<string, TimeOff[]>;
  /** Absences of professionals as the company-scope route returns them. */
  companyTimeOffs?: Record<string, TimeOff[]>;
  /** The company-scope absences route answers 403 (the user holds the permission only in a branch). */
  companyTimeOffsForbidden?: boolean;
  /** PUT of a professional schedule answers a 422 on `slots` (overlap with another branch). */
  scheduleOverlap?: boolean;
  /** Contact of each professional by id, as the company show returns it to a manager. */
  contacts?: Record<string, Contact>;
  /** POST and PATCH of a professional answer a 422 on `phone` (a number that does not normalize). */
  invalidPhone?: boolean;
  /** Appointments still ahead by professional or resource id: its DELETE answers the 422 with these details. */
  upcoming?: Record<string, UpcomingDetails>;
  /** POST restore answers a 500. */
  restoreFails?: boolean;
  /** POST restore of a professional answers this 422 (validation) problem. */
  restoreRefusal?: ReturnType<typeof validationProblem>;
  /** DELETE of a professional answers this 422 (validation) problem. */
  archiveRefusal?: ReturnType<typeof validationProblem>;
}

/** In-memory team API (professionals, resources, hours and absences); every write is recorded for assertions. */
export function staffBackend({
  professionals = [],
  resources = [],
  schedules = {},
  branchSchedules = {},
  timeOffs = {},
  companyTimeOffs = {},
  companyTimeOffsForbidden = false,
  scheduleOverlap = false,
  contacts = {},
  invalidPhone = false,
  upcoming = {},
  restoreFails = false,
  restoreRefusal,
  archiveRefusal,
}: StaffBackendOptions = {}) {
  const state = {
    professionals: [...professionals],
    resources: [...resources],
    timeOffs: { ...timeOffs },
    contacts: { ...contacts },
    professionalReads: [] as string[],
    professionalLists: 0,
    /** Query string of every list request, professionals and resources. */
    listQueries: [] as string[],
    companyTimeOffs: { ...companyTimeOffs },
    createdProfessionals: [] as unknown[],
    patchedProfessionals: [] as { id: string; body: unknown }[],
    archivedProfessionals: [] as string[],
    restoredProfessionals: [] as string[],
    /** DELETEs refused with the 422 because of appointments ahead. */
    blockedArchives: [] as string[],
    servicePuts: [] as { id: string; body: unknown }[],
    assignments: [] as { branchId: string; professionalId: string }[],
    unassignments: [] as { branchId: string; professionalId: string }[],
    schedulePuts: [] as { owner: string; branchId: string; body: unknown }[],
    createdTimeOffs: [] as { owner: string; branchId: string; body: Record<string, string> }[],
    deletedTimeOffs: [] as { owner: string; id: string }[],
    deletedCompanyTimeOffs: [] as { owner: string; id: string }[],
    companyTimeOffReads: 0,
    branchScheduleReads: [] as string[],
    createdResources: [] as { branchId: string; body: unknown }[],
    patchedResources: [] as { id: string; body: unknown }[],
    archivedResources: [] as string[],
    restoredResources: [] as string[],
  };

  const putSchedule = (kind: "professionals" | "resources") =>
    http.put(
      `${STAFF}/branches/:branchId/${kind}/:ownerId/schedule`,
      async ({ request, params }) => {
        if (scheduleOverlap) {
          return HttpResponse.json(
            validationProblem("slots", "overlap", "Se cruza con el horario en otra sucursal"),
            { status: 422 },
          );
        }
        const body = (await request.json()) as { slots: Omit<Slot, "id">[] };
        state.schedulePuts.push({
          owner: String(params.ownerId),
          branchId: String(params.branchId),
          body,
        });
        return HttpResponse.json({
          data: body.slots.map((slot, index) => ({ id: `saved-${index}`, ...slot })),
        });
      },
    );

  const detail = (item: Professional | undefined): ProfessionalDetail | undefined =>
    item && { ...item, phone: null, email: null, ...state.contacts[item.id] };
  const phoneProblem = () =>
    HttpResponse.json(validationProblem("phone", "invalid", "no es un teléfono válido"), {
      status: 422,
    });

  const timeOffRoutes = (kind: "professionals" | "resources") => [
    http.get(`${STAFF}/branches/:branchId/${kind}/:ownerId/time_offs`, ({ params }) =>
      HttpResponse.json(page(state.timeOffs[String(params.ownerId)] ?? [])),
    ),
    http.post(
      `${STAFF}/branches/:branchId/${kind}/:ownerId/time_offs`,
      async ({ request, params }) => {
        const body = (await request.json()) as Record<string, string>;
        const owner = String(params.ownerId);
        state.createdTimeOffs.push({ owner, branchId: String(params.branchId), body });
        const created: TimeOff = {
          id: `to-${state.createdTimeOffs.length}`,
          professional_id: kind === "professionals" ? owner : null,
          resource_id: kind === "resources" ? owner : null,
          starts_at: body.starts_at!,
          ends_at: body.ends_at!,
          reason: body.reason ?? null,
          created_at: "2026-11-09T12:00:00.000Z",
        };
        state.timeOffs[owner] = [...(state.timeOffs[owner] ?? []), created];
        return HttpResponse.json({ data: created }, { status: 201 });
      },
    ),
    http.delete(`${STAFF}/branches/:branchId/${kind}/:ownerId/time_offs/:id`, ({ params }) => {
      const owner = String(params.ownerId);
      state.deletedTimeOffs.push({ owner, id: String(params.id) });
      state.timeOffs[owner] = (state.timeOffs[owner] ?? []).filter((item) => item.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  ];

  server.use(
    http.get(`${STAFF}/professionals`, ({ request }) => {
      state.professionalLists += 1;
      const query = new URL(request.url).searchParams;
      state.listQueries.push(query.toString());
      return HttpResponse.json(page(state.professionals.filter((item) => inFilter(item, query))));
    }),
    http.post(`${STAFF}/professionals`, async ({ request }) => {
      const body = (await request.json()) as {
        display_name: string;
        active: boolean;
      } & Partial<Contact>;
      state.createdProfessionals.push(body);
      if (invalidPhone) return phoneProblem();
      const created: Professional = {
        id: `p-new-${state.createdProfessionals.length}`,
        display_name: body.display_name,
        active: body.active,
        archived_at: null,
        branch_ids: [],
        service_ids: [],
        user_id: null,
        created_at: "2026-11-09T12:00:00.000Z",
        updated_at: "2026-11-09T12:00:00.000Z",
      };
      state.professionals.push(created);
      state.contacts[created.id] = { phone: body.phone ?? null, email: body.email ?? null };
      return HttpResponse.json({ data: detail(created) }, { status: 201 });
    }),
    http.get(`${STAFF}/professionals/:id`, ({ params }) => {
      state.professionalReads.push(String(params.id));
      return HttpResponse.json({
        data: detail(state.professionals.find((item) => item.id === params.id)),
      });
    }),
    http.patch(`${STAFF}/professionals/:id`, async ({ request, params }) => {
      const { phone, email, ...body } = (await request.json()) as Partial<ProfessionalDetail>;
      const id = String(params.id);
      state.patchedProfessionals.push({
        id,
        body: {
          ...body,
          ...(phone !== undefined ? { phone } : {}),
          ...(email !== undefined ? { email } : {}),
        },
      });
      if (invalidPhone && phone) return phoneProblem();
      state.professionals = state.professionals.map((item) =>
        item.id === id ? { ...item, ...body } : item,
      );
      const contact = state.contacts[id] ?? { phone: null, email: null };
      state.contacts[id] = {
        phone: phone === undefined ? contact.phone : phone,
        email: email === undefined ? contact.email : email,
      };
      return HttpResponse.json({
        data: detail(state.professionals.find((item) => item.id === id)),
      });
    }),
    http.delete(`${STAFF}/professionals/:id`, ({ params }) => {
      const ahead = upcoming[String(params.id)];
      if (ahead) {
        state.blockedArchives.push(String(params.id));
        return HttpResponse.json(upcomingProblem(ahead), { status: 422 });
      }
      if (archiveRefusal) return HttpResponse.json(archiveRefusal, { status: 422 });
      state.archivedProfessionals.push(String(params.id));
      state.professionals = state.professionals.map((item) =>
        item.id === params.id ? { ...item, archived_at: "2026-11-17T10:00:00.000Z" } : item,
      );
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${STAFF}/professionals/:id/restore`, ({ params }) => {
      if (restoreFails) return HttpResponse.json(problemOf(500), { status: 500 });
      if (restoreRefusal) return HttpResponse.json(restoreRefusal, { status: 422 });
      state.restoredProfessionals.push(String(params.id));
      state.professionals = state.professionals.map((item) =>
        item.id === params.id ? { ...item, archived_at: null } : item,
      );
      return HttpResponse.json({
        data: detail(state.professionals.find((item) => item.id === params.id)),
      });
    }),
    http.put(`${STAFF}/professionals/:id/services`, async ({ request, params }) => {
      const body = (await request.json()) as { service_ids: string[] };
      state.servicePuts.push({ id: String(params.id), body });
      state.professionals = state.professionals.map((item) =>
        item.id === params.id ? { ...item, service_ids: body.service_ids } : item,
      );
      return HttpResponse.json({ data: state.professionals.find((item) => item.id === params.id) });
    }),
    http.put(`${STAFF}/branches/:branchId/professionals/:id/assignment`, ({ params }) => {
      state.assignments.push({
        branchId: String(params.branchId),
        professionalId: String(params.id),
      });
      state.professionals = state.professionals.map((item) =>
        item.id === params.id
          ? { ...item, branch_ids: [...item.branch_ids, String(params.branchId)] }
          : item,
      );
      return HttpResponse.json({ data: state.professionals.find((item) => item.id === params.id) });
    }),
    http.delete(`${STAFF}/branches/:branchId/professionals/:id/assignment`, ({ params }) => {
      state.unassignments.push({
        branchId: String(params.branchId),
        professionalId: String(params.id),
      });
      state.professionals = state.professionals.map((item) =>
        item.id === params.id
          ? { ...item, branch_ids: item.branch_ids.filter((id) => id !== params.branchId) }
          : item,
      );
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${STAFF}/branches/:branchId/schedule`, ({ params }) => {
      state.branchScheduleReads.push(String(params.branchId));
      return HttpResponse.json({ data: branchSchedules[String(params.branchId)] ?? [] });
    }),
    http.get(`${STAFF}/branches/:branchId/:kind/:ownerId/schedule`, ({ params }) =>
      HttpResponse.json({ data: schedules[String(params.ownerId)] ?? [] }),
    ),
    putSchedule("professionals"),
    putSchedule("resources"),
    ...timeOffRoutes("professionals"),
    ...timeOffRoutes("resources"),
    http.get(`${STAFF}/professionals/:id/time_offs`, ({ params }) => {
      state.companyTimeOffReads += 1;
      if (companyTimeOffsForbidden) return forbidden();
      return HttpResponse.json(page(state.companyTimeOffs[String(params.id)] ?? []));
    }),
    http.delete(`${STAFF}/professionals/:id/time_offs/:timeOffId`, ({ params }) => {
      const owner = String(params.id);
      state.deletedCompanyTimeOffs.push({ owner, id: String(params.timeOffId) });
      state.companyTimeOffs[owner] = (state.companyTimeOffs[owner] ?? []).filter(
        (item) => item.id !== params.timeOffId,
      );
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${STAFF}/branches/:branchId/resources`, ({ request, params }) => {
      const query = new URL(request.url).searchParams;
      state.listQueries.push(query.toString());
      return HttpResponse.json(
        page(
          state.resources.filter(
            (item) => item.branch_id === params.branchId && inFilter(item, query),
          ),
        ),
      );
    }),
    http.post(`${STAFF}/branches/:branchId/resources`, async ({ request, params }) => {
      const body = (await request.json()) as {
        name: string;
        kind: Resource["kind"];
        active: boolean;
      };
      state.createdResources.push({ branchId: String(params.branchId), body });
      const created: Resource = {
        id: `r-new-${state.createdResources.length}`,
        name: body.name,
        kind: body.kind,
        active: body.active,
        archived_at: null,
        branch_id: String(params.branchId),
        created_at: "2026-11-09T12:00:00.000Z",
        updated_at: "2026-11-09T12:00:00.000Z",
      };
      state.resources.push(created);
      return HttpResponse.json({ data: created }, { status: 201 });
    }),
    http.get(`${STAFF}/branches/:branchId/resources/:id`, ({ params }) => {
      const found = state.resources.find(
        (item) => item.id === params.id && item.branch_id === params.branchId,
      );
      return found
        ? HttpResponse.json({ data: found })
        : HttpResponse.json(problem(404, "resource.not_found"), { status: 404 });
    }),
    http.patch(`${STAFF}/branches/:branchId/resources/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Partial<Resource>;
      state.patchedResources.push({ id: String(params.id), body });
      state.resources = state.resources.map((item) =>
        item.id === params.id ? { ...item, ...body } : item,
      );
      return HttpResponse.json({ data: state.resources.find((item) => item.id === params.id) });
    }),
    http.delete(`${STAFF}/branches/:branchId/resources/:id`, ({ params }) => {
      const ahead = upcoming[String(params.id)];
      if (ahead) {
        state.blockedArchives.push(String(params.id));
        return HttpResponse.json(upcomingProblem(ahead), { status: 422 });
      }
      state.archivedResources.push(String(params.id));
      state.resources = state.resources.map((item) =>
        item.id === params.id ? { ...item, archived_at: "2026-11-17T10:00:00.000Z" } : item,
      );
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${STAFF}/branches/:branchId/resources/:id/restore`, ({ params }) => {
      if (restoreFails) return HttpResponse.json(problemOf(500), { status: 500 });
      // Like the API: a resource is only found under its own branch.
      if (
        !state.resources.some((item) => item.id === params.id && item.branch_id === params.branchId)
      ) {
        return HttpResponse.json(problem(404, "resource.not_found"), { status: 404 });
      }
      state.restoredResources.push(String(params.id));
      state.resources = state.resources.map((item) =>
        item.id === params.id ? { ...item, archived_at: null } : item,
      );
      return HttpResponse.json({ data: state.resources.find((item) => item.id === params.id) });
    }),
  );
  return state;
}
