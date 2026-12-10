import { expect, test, type APIResponse, type BrowserContext, type Page } from "@playwright/test";
import {
  DON_EFRAIN,
  PROFESSIONAL,
  RECEPTION,
  bookingDialog,
  openAgenda,
  startBooking,
  uniquePhone,
} from "../tests/agenda-helpers";
import { brandSession, shot, signIn, watch } from "../tests/helpers";

// UI QA smoke for the F2 debt: the server refuses a professional's hours outside the branch, the professional's own
// agenda labels the branch's closures inside their hours, and the hour chosen in the booking modal survives a trip to
// another week. It builds its scenario through the API with the barbershop's manager and restores it in `afterAll`.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const BRANCH_NAME = "Sucursal Centro";
const BRANCH_ZONE = "America/Managua";
const CUSTOMER = `qa-m305-${Date.now()}`;
const PHONE = uniquePhone(Date.now(), 7);
const SERVICE = "Corte clásico";

type Slot = { weekday: number; starts_at_local: string; ends_at_local: string };
type ScheduleBody = { data: Array<Slot & { id: string }> };
type Problem = { errors: Array<{ field: string; code: string; message: string }> };

const shifts = (weekday: number, ranges: ReadonlyArray<readonly [string, string]>) =>
  ranges.map(([starts_at_local, ends_at_local]) => ({ weekday, starts_at_local, ends_at_local }));
const WEEKDAYS = [1, 2, 3, 4, 5];
// A professional's hours must fit the branch's when written: open it all day while they are written or restored.
const WIDE_OPEN = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => shifts(weekday, [["00:00", "23:59"]]));
// The branch closes for lunch; Don Efraín's hours, written before, run across it and start an hour before it opens.
const BRANCH = WEEKDAYS.flatMap((weekday) =>
  shifts(weekday, [
    ["09:00", "13:00"],
    ["14:00", "18:00"],
  ]),
);
const EFRAIN = WEEKDAYS.flatMap((weekday) => shifts(weekday, [["08:00", "17:00"]]));

const todayInBranch = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: BRANCH_ZONE }).format(new Date());

function addDays(day: string, days: number) {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Next week's Tuesday and the one after: never today, whatever hour the smoke runs at. */
function nextTuesdays() {
  const today = todayInBranch();
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addDays(today, (1 - weekday + 7) % 7 || 7);
  return { tuesday: addDays(monday, 1), following: addDays(monday, 8) };
}

let session: { organizationId: string; companyId: string; csrf: string };
let context: BrowserContext;
let page: Page;
let branchId = "";
let efrainId = "";
let customerId = "";
let appointmentId = "";
let originals: { branch: Slot[]; efrain: Slot[] } | null = null;
const days = nextTuesdays();

const api = () => `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}`;
const branchApi = () => `${api()}/appointments/branches/${branchId}`;
const schedulePath = (owner?: string) =>
  `${branchApi()}${owner ? `/professionals/${owner}` : ""}/schedule`;

async function json<T>(response: APIResponse): Promise<T> {
  return (await response.json()) as T;
}

const putSchedule = (owner: string | undefined, slots: Slot[]) =>
  page.request.put(schedulePath(owner), {
    headers: { "X-CSRF-Token": session.csrf },
    data: { slots },
  });

async function mustPut(owner: string | undefined, slots: Slot[]) {
  const response = await putSchedule(owner, slots);
  expect(response.ok(), `PUT ${owner ?? "branch"} → ${response.status()}`).toBe(true);
}

const asSlots = (rows: ReadonlyArray<Slot & { id: string }>): Slot[] =>
  rows.map(({ weekday, starts_at_local, ends_at_local }) => ({
    weekday,
    starts_at_local,
    ends_at_local,
  }));

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1280, height: 900 } });

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ locale: "es-NI", timezoneId: BRANCH_ZONE });
  page = await context.newPage();
  await signIn(page, MANAGER);
  // The context is chosen once the panel lands; reading /me before that has none yet.
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  session = await brandSession(page);

  const branches = await json<{ data: Array<{ id: string; name: string }> }>(
    await page.request.get(`${api()}/branches`),
  );
  branchId = branches.data.find((row) => row.name === BRANCH_NAME)!.id;
  const professionals = await json<{ data: Array<{ id: string; display_name: string }> }>(
    await page.request.get(`${api()}/appointments/professionals?limit=50`),
  );
  efrainId = professionals.data.find((row) => row.display_name === DON_EFRAIN)!.id;
  const services = await json<{ data: Array<{ id: string; name: string }> }>(
    await page.request.get(`${api()}/appointments/services?active=true`),
  );
  const cut = services.data.find((row) => row.name === SERVICE)!;

  const read = async (owner?: string) =>
    asSlots((await json<ScheduleBody>(await page.request.get(schedulePath(owner)))).data);
  originals = { branch: await read(), efrain: await read(efrainId) };

  await mustPut(undefined, WIDE_OPEN);
  await mustPut(efrainId, EFRAIN);
  await mustPut(undefined, BRANCH);

  const created = await page.request.post(`${api()}/branches/${branchId}/customers`, {
    headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
    data: { full_name: CUSTOMER, phone_e164: PHONE },
  });
  expect(created.status()).toBe(201);
  customerId = (await json<{ data: { id: string } }>(created)).data.id;
  // The professional's agenda needs one appointment to draw the day; 10:00 sits inside every hour of the scenario.
  const booked = await page.request.post(`${branchApi()}/appointments`, {
    headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
    data: {
      customer_id: customerId,
      professional_id: efrainId,
      service_ids: [cut.id],
      starts_at: `${days.tuesday}T10:00:00-06:00`,
    },
  });
  expect(booked.status()).toBe(201);
  appointmentId = (await json<{ data: { id: string } }>(booked)).data.id;
});

test.afterAll(async () => {
  const failures: string[] = [];
  const mustPass = async (what: string, response: Promise<APIResponse>) => {
    try {
      const settled = await response;
      if (!settled.ok()) failures.push(`${what} → ${settled.status()}`);
    } catch (error) {
      failures.push(`${what} → ${String(error)}`);
    }
  };
  try {
    if (appointmentId) {
      await mustPass(
        "cancelar la cita",
        page.request.post(`${branchApi()}/appointments/${appointmentId}/cancel`, {
          headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
          data: { reason: "business_decision" },
        }),
      );
    }
    if (customerId) {
      await mustPass(
        "borrar el cliente",
        page.request.delete(`${api()}/branches/${branchId}/customers/${customerId}`, {
          headers: { "X-CSRF-Token": session.csrf },
        }),
      );
    }
    if (originals) {
      await mustPass("abrir la sucursal", putSchedule(undefined, WIDE_OPEN));
      await mustPass("restaurar a Don Efraín", putSchedule(efrainId, originals.efrain));
      await mustPass("restaurar la sucursal", putSchedule(undefined, originals.branch));
    }
  } finally {
    await context?.close();
  }
  if (failures.length > 0)
    throw new Error(`el smoke dejó el entorno a medias: ${failures.join(", ")}`);
});

test("AC1-AC3: el servidor rechaza un horario fuera de la sucursal, por franja, y deja el anterior", async () => {
  const refused = await putSchedule(efrainId, [
    ...shifts(2, [["09:00", "12:00"]]),
    ...shifts(6, [["09:00", "12:00"]]),
  ]);
  expect(refused.status()).toBe(422);
  const problem = await json<Problem>(refused);
  expect(problem.errors).toEqual([
    expect.objectContaining({ field: "slots[1]", code: "outside_branch_hours" }),
  ]);
  expect(problem.errors[0]!.message).toMatch(/sábado.*fuera del horario de la sucursal/);

  // What was there before, even if it no longer fits the branch, is left as it was and read back.
  const kept = asSlots(
    (await json<ScheduleBody>(await page.request.get(schedulePath(efrainId)))).data,
  );
  expect(kept).toEqual(EFRAIN);
});

test("AC4: el profesional ve en su agenda los cierres de la sucursal dentro de sus horas", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await openAgenda(page, PROFESSIONAL, days.tuesday);
  await expect(page.locator(".agenda-card").first()).toBeVisible();

  // The hours drawn start where the branch opens, so of 8–9 and the 1–2 lunch only the lunch is inside them.
  const branch = page.locator('.agenda-band[data-reason="branch"]');
  await expect(branch).toHaveCount(1);
  await expect(branch.first()).toHaveText("Sucursal cerrada");
  await expect(branch.first()).toHaveAccessibleName("Sucursal cerrada, no se puede agendar");
  await branch.last().scrollIntoViewIfNeeded();
  await shot(page, testInfo, "m3.05-01-agenda-profesional");
  expect(problems).toEqual([]);
});

test("AC6: la hora elegida sobrevive a ir a otra semana y volver", async ({ page }, testInfo) => {
  const problems = watch(page);
  await openAgenda(page, RECEPTION, days.tuesday);
  const dialog = await startBooking(page, DON_EFRAIN, SERVICE);
  const eleven = dialog.getByRole("radio", { name: /^11:00\sa\.\sm\./ });
  await eleven.click();
  await expect(eleven).toHaveAttribute("aria-checked", "true");

  // The calendar opens on the chosen day's month: the other week may be one month away.
  const pick = async (day: string, towards: "Mes siguiente" | "Mes anterior") => {
    await dialog.getByRole("button", { name: "Otra fecha" }).click();
    const calendar = page.getByRole("dialog", { name: "Calendario" });
    await expect(calendar.getByRole("grid")).toBeVisible();
    const cell = calendar.locator(`[data-day="${day}"]:not([data-outside])`);
    if ((await cell.count()) === 0) await calendar.getByRole("button", { name: towards }).click();
    await cell.click();
  };
  await pick(days.following, "Mes siguiente");
  await expect(dialog.getByRole("radio", { name: /^11:00\sa\.\sm\./ })).toHaveCount(1);
  await shot(page, testInfo, "m3.05-02-otra-semana");
  await pick(days.tuesday, "Mes anterior");

  await expect(dialog.getByRole("radio", { name: /^11:00\sa\.\sm\./ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(dialog.getByText(/^Falta:.*hora/)).toHaveCount(0);
  await shot(page, testInfo, "m3.05-03-hora-conservada");
  await page.keyboard.press("Escape");
  await expect(bookingDialog(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});
