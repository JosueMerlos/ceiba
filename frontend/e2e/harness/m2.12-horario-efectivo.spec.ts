import { expect, test, type APIResponse, type BrowserContext, type Page } from "@playwright/test";
import {
  DON_EFRAIN,
  RAMIRO,
  RECEPTION,
  bookingDialog,
  sidePanel,
  uniquePhone,
} from "../tests/agenda-helpers";
import { brandSession, shot, signIn } from "../tests/helpers";

// UI QA smoke for the effective schedule: the list editor limits the hours to the branch and warns about the ones
// already outside, the detail shows the effective week next to the declared one, the agenda labels each closed band and
// refuses clicks and drops on it, and "Reprogramar" never offers past days. It builds its scenario (below) through the
// API with the barbershop's manager and restores what it found in `afterAll`. The Tuesday and Saturday it
// opens are next week's, so the smoke does not depend on the hour it runs at.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const BRANCH_NAME = "Sucursal Centro";
const BRANCH_ZONE = "America/Managua";
const CUSTOMER = `qa-m212-${Date.now()}`;
const PHONE = uniquePhone(Date.now());
const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });

type Slot = { weekday: number; starts_at_local: string; ends_at_local: string };
type ScheduleBody = { data: Array<Slot & { id: string }> };
type BranchRow = { id: string; name: string; time_zone: string };
type ProfessionalRow = { id: string; display_name: string; service_ids: string[] };
type ServiceRow = { id: string; name: string };
type CustomerRow = { id: string; full_name: string };
type AppointmentRow = { id: string; status: string };

const shifts = (weekday: number, ranges: ReadonlyArray<readonly [string, string]>) =>
  ranges.map(([starts_at_local, ends_at_local]) => ({ weekday, starts_at_local, ends_at_local }));

const EVERY_WEEKDAY = [1, 2, 3, 4, 5];
// A professional's hours must fall inside the branch's when written: the branch opens every day, all day, while the
// professionals are written (or restored), and only then gets the hours under test.
const WIDE_OPEN = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => shifts(weekday, [["00:00", "23:59"]]));
// The scenario: the branch opens 9–1 and 2–6; Don Efraín declares 8–12 and 1–5 and works Saturday morning;
// Ramiro works Tuesday to Saturday inside the branch's hours.
const SCENARIO = {
  branch: EVERY_WEEKDAY.flatMap((weekday) =>
    shifts(weekday, [
      ["09:00", "13:00"],
      ["14:00", "18:00"],
    ]),
  ),
  efrain: [
    ...EVERY_WEEKDAY.flatMap((weekday) =>
      shifts(weekday, [
        ["08:00", "12:00"],
        ["13:00", "17:00"],
      ]),
    ),
    ...shifts(6, [["08:00", "12:00"]]),
  ],
  ramiro: [2, 3, 4, 5, 6].flatMap((weekday) =>
    shifts(weekday, [
      ["09:00", "13:00"],
      ["14:00", "18:00"],
    ]),
  ),
};

/** Today in the branch's zone, as "yyyy-MM-dd". */
const todayInBranch = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: BRANCH_ZONE }).format(new Date());

function addDays(day: string, days: number) {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Next week's Monday: the scenario's Tuesday and Saturday never depend on the hour the smoke runs at. */
function nextWeek() {
  const today = todayInBranch();
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addDays(today, (1 - weekday + 7) % 7 || 7);
  return { today, tuesday: addDays(monday, 1), saturday: addDays(monday, 5) };
}

const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));

let session: { organizationId: string; companyId: string; csrf: string };
let context: BrowserContext;
let page: Page;
let branchId = "";
let efrainId = "";
let ramiroId = "";
let appointmentId = "";
let customerId = "";
let originals: { branch: Slot[]; efrain: Slot[]; ramiro: Slot[] } | null = null;
const days = nextWeek();

const api = () => `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}`;
const branchApi = () => `${api()}/appointments/branches/${branchId}`;
const schedulePath = (owner?: string) =>
  `${branchApi()}${owner ? `/professionals/${owner}` : ""}/schedule`;

const asSlots = (rows: ReadonlyArray<Slot & { id: string }>): Slot[] =>
  rows.map(({ weekday, starts_at_local, ends_at_local }) => ({
    weekday,
    starts_at_local,
    ends_at_local,
  }));

async function json<T>(response: APIResponse): Promise<T> {
  return (await response.json()) as T;
}

async function putSchedule(owner: string | undefined, slots: Slot[]) {
  const response = await page.request.put(schedulePath(owner), {
    headers: { "X-CSRF-Token": session.csrf },
    data: { slots },
  });
  expect(response.ok(), `PUT ${owner ?? "branch"} → ${response.status()}`).toBe(true);
}

/** Cancels what a crashed run may have left booked and archives its customer, so the slot and the phone are free. */
async function cleanLeftovers() {
  const customers = await json<{ data: CustomerRow[] }>(
    await page.request.get(
      `${api()}/branches/${branchId}/customers?name_prefix=qa-m212-&limit=100`,
    ),
  );
  for (const customer of customers.data) {
    const history = await json<{ data: AppointmentRow[] }>(
      await page.request.get(`${branchApi()}/customers/${customer.id}/appointments`),
    );
    for (const appointment of history.data) {
      if (!["scheduled", "confirmed"].includes(appointment.status)) continue;
      await page.request.post(`${branchApi()}/appointments/${appointment.id}/cancel`, {
        headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
        data: { reason: "business_decision" },
      });
    }
    await page.request.delete(`${api()}/branches/${branchId}/customers/${customer.id}`, {
      headers: { "X-CSRF-Token": session.csrf },
    });
  }
}

/** Books next Tuesday's 10:00 with Ramiro: the appointment the smoke drags and reschedules. */
async function bookScenario(cutId: string) {
  const created = await page.request.post(`${api()}/branches/${branchId}/customers`, {
    headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
    data: { full_name: CUSTOMER, phone_e164: PHONE },
  });
  const customer = await json<{ data: CustomerRow }>(created);
  expect(created.status(), JSON.stringify(customer)).toBe(201);
  customerId = customer.data.id;

  const booked = await page.request.post(`${branchApi()}/appointments`, {
    headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
    data: {
      customer_id: customerId,
      professional_id: ramiroId,
      service_ids: [cutId],
      starts_at: `${days.tuesday}T10:00:00-06:00`,
    },
  });
  const appointment = await json<{ data: AppointmentRow }>(booked);
  expect(booked.status(), JSON.stringify(appointment)).toBe(201);
  appointmentId = appointment.data.id;
}

/** Console errors and failed requests of one test; asserted at the end. */
function watch(page: Page) {
  const problems: string[] = [];
  // The anonymous session probe before login answers 401 by design (and Chrome logs it as a console error).
  let anonymousProbes = 0;
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/status of 401/.test(message.text()) && anonymousProbes-- > 0) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "";
    if (reason !== "net::ERR_ABORTED")
      problems.push(`requestfailed: ${request.method()} ${request.url()} (${reason})`);
  });
  page.on("response", (response) => {
    if (response.status() === 401 && response.url().endsWith("/api/v1/auth/session")) {
      anonymousProbes += 1;
      return;
    }
    if (response.status() >= 400)
      problems.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

/** The horizontal middle of one professional's column, read from its header (it never moves with the vertical scroll). */
async function columnCenter(page: Page, name: string) {
  const box = (await page.getByRole("group", { name, exact: true }).boundingBox())!;
  return box.x + box.width / 2;
}

/** The hour axis lives in the sidebar, inside the grid's scroller: it labels whole hours (`T13:00:00`) and each slot is one hour tall. */
const hourSlot = (page: Page, clock: string) =>
  page.locator(`.ec-body .ec-sidebar .ec-slot:has(time[datetime$="T${clock.slice(0, 2)}:00:00"])`);

async function hourMiddle(page: Page, clock: string) {
  const box = (await hourSlot(page, clock).boundingBox())!;
  const minutes = Number(clock.slice(3, 5)) / 60;
  return box.y + box.height * minutes;
}

/** Scrolls the grid to an hour and clicks the middle of a professional's column there. */
async function clickColumnAt(page: Page, name: string, clock: string) {
  await hourSlot(page, clock).scrollIntoViewIfNeeded();
  await page.mouse.click(await columnCenter(page, name), await hourMiddle(page, clock));
}

/** Whether the card starts in a given hour's row: compared against the axis, not the viewport, which scrolls. */
async function cardInHour(page: Page, card: ReturnType<Page["locator"]>, clock: string) {
  const [slot, box] = await Promise.all([hourSlot(page, clock).boundingBox(), card.boundingBox()]);
  if (!slot || !box) return false;
  return box.y >= slot.y - 2 && box.y + 2 < slot.y + slot.height;
}

/** Drags the customer's card to a point of another column, with the pointer, as a person would. */
async function dragCardTo(
  page: Page,
  card: ReturnType<Page["locator"]>,
  name: string,
  clock: string,
) {
  await card.scrollIntoViewIfNeeded();
  const from = (await card.boundingBox())!;
  const toX = await columnCenter(page, name);
  const toY = await hourMiddle(page, clock);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 12 });
  await page.mouse.up();
}

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1280, height: 900 } });

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({
    locale: "es-NI",
    timezoneId: BRANCH_ZONE,
    viewport: { width: 1280, height: 900 },
  });
  page = await context.newPage();
  await signIn(page, MANAGER);
  await expect(nav(page)).toBeVisible();
  session = await brandSession(page);

  const branches = await json<{ data: BranchRow[] }>(await page.request.get(`${api()}/branches`));
  const branch = branches.data.find((row) => row.name === BRANCH_NAME);
  if (!branch) throw new Error(`no ${BRANCH_NAME} in the demo company`);
  branchId = branch.id;

  const professionals = await json<{ data: ProfessionalRow[] }>(
    await page.request.get(`${api()}/appointments/professionals?limit=50`),
  );
  const efrain = professionals.data.find((row) => row.display_name === DON_EFRAIN);
  const ramiro = professionals.data.find((row) => row.display_name === RAMIRO);
  if (!efrain || !ramiro) throw new Error("the demo barbers are missing");
  efrainId = efrain.id;
  ramiroId = ramiro.id;

  const services = await json<{ data: ServiceRow[] }>(
    await page.request.get(`${api()}/appointments/services?active=true`),
  );
  const cut = services.data.find((row) => row.name === "Corte clásico");
  if (!cut) throw new Error("the demo catalog has no Corte clásico");

  const read = async (owner?: string) =>
    asSlots((await json<ScheduleBody>(await page.request.get(schedulePath(owner)))).data);
  originals = {
    branch: await read(),
    efrain: await read(efrain.id),
    ramiro: await read(ramiro.id),
  };

  await cleanLeftovers();
  await putSchedule(undefined, WIDE_OPEN);
  await putSchedule(efrain.id, SCENARIO.efrain);
  await putSchedule(ramiro.id, SCENARIO.ramiro);
  await putSchedule(undefined, SCENARIO.branch);
  // The barber in `bookScenario` is Ramiro; keep the services check with the schedule we just wrote.
  expect(ramiro.service_ids).toContain(cut.id);
  await bookScenario(cut.id);
});

test.afterAll(async () => {
  // Every step is attempted and reported at the end: a single failed PUT must not skip the rest and leave the demo with
  // the smoke's scenario, which the next run would then read as the original.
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
      await mustPass(
        "abrir la sucursal para restaurar a los profesionales",
        page.request.put(schedulePath(undefined), {
          headers: { "X-CSRF-Token": session.csrf },
          data: { slots: WIDE_OPEN },
        }),
      );
      await mustPass(
        "restaurar a Don Efraín",
        page.request.put(schedulePath(efrainId), {
          headers: { "X-CSRF-Token": session.csrf },
          data: { slots: originals.efrain },
        }),
      );
      if (ramiroId) {
        await mustPass(
          "restaurar a Ramiro",
          page.request.put(schedulePath(ramiroId), {
            headers: { "X-CSRF-Token": session.csrf },
            data: { slots: originals.ramiro },
          }),
        );
      }
      await mustPass(
        "restaurar la sucursal",
        page.request.put(schedulePath(undefined), {
          headers: { "X-CSRF-Token": session.csrf },
          data: { slots: originals.branch },
        }),
      );
    }
  } finally {
    await context?.close();
  }
  if (failures.length > 0) {
    throw new Error(`el smoke dejó el entorno a medias: ${failures.join(", ")}`);
  }
});

test("AC2-AC9: el editor limita las horas a la sucursal, avisa, ajusta y deshace", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, MANAGER);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Profesionales" }).click();
  await page.getByRole("button", { name: `Ver ${DON_EFRAIN}` }).click();
  await page
    .getByRole("complementary", { name: DON_EFRAIN })
    .getByRole("button", { name: "Editar profesional" })
    .click();
  const dialog = page.getByRole("dialog", { name: DON_EFRAIN });
  await dialog.getByRole("tab", { name: "Sucursal y horario" }).click();

  // The branch's own hours, under the day, and the two declared ranges with their warnings.
  const tuesday = dialog.getByRole("group", { name: "Martes", exact: true });
  await expect(tuesday).toContainText(
    /Sucursal: 9:00\sa\.\sm\.\s–\s1:00\sp\.\sm\.,\s2:00\sp\.\sm\.\s–\s6:00\sp\.\sm\./,
  );
  await expect(
    tuesday.getByText(/Fuera del horario de la sucursal \(abre 9:00\sa\.\sm\.\)/),
  ).toBeVisible();
  await expect(
    tuesday.getByText(
      /Fuera del horario de la sucursal \(cerrada de 1:00\sp\.\sm\. a 2:00\sp\.\sm\.\)/,
    ),
  ).toBeVisible();

  // The declared 8:00 is not offered any more: the list starts at the branch's opening.
  await tuesday.getByRole("combobox", { name: "martes: desde" }).first().click();
  await expect(page.getByRole("option", { name: "9:00 a. m.", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "8:00 a. m.", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A day with its own ranges in a branch that closes: it says so, and its switch is still usable until turned off.
  const saturday = dialog.getByRole("group", { name: "Sábado", exact: true });
  await expect(saturday.getByText("La sucursal cierra este día")).toBeVisible();
  await expect(saturday.getByRole("switch", { name: "Atiende el sábado" })).toBeChecked();
  const sunday = dialog.getByRole("group", { name: "Domingo", exact: true });
  await expect(sunday.getByText("No atiende")).toBeVisible();
  await expect(sunday.getByRole("switch", { name: "Atiende el domingo" })).toBeDisabled();
  await shot(page, testInfo, "m2.12-01-editor-limites-y-avisos");

  // Saving with the hours still outside is refused: the days say what to do and no PUT leaves.
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/schedule")) puts.push(request.url());
  });
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    dialog.getByText("Ajuste las franjas al horario de la sucursal para guardar.").first(),
  ).toBeVisible();
  expect(puts, "the refused save must not reach the API").toEqual([]);
  await shot(page, testInfo, "m2.12-02-editor-error-al-guardar");

  // One click clips Tuesday and offers to undo it; nothing is sent.
  await tuesday
    .getByRole("button", { name: "Ajustar el martes al horario de la sucursal" })
    .click();
  await expect(tuesday.getByRole("button", { name: "Deshacer el martes" })).toBeVisible();
  await expect(tuesday.getByRole("combobox", { name: "martes: desde" }).nth(0)).toHaveValue(
    /^9:00\sa\.\sm\.$/,
  );
  await expect(tuesday.getByRole("combobox", { name: "martes: hasta" }).nth(1)).toHaveValue(
    /^5:00\sp\.\sm\.$/,
  );
  await expect(tuesday.getByText(/Fuera del horario de la sucursal/)).toHaveCount(0);
  expect(puts).toEqual([]);
  await shot(page, testInfo, "m2.12-03-editor-ajustado");

  await tuesday.getByRole("button", { name: "Deshacer el martes" }).click();
  await expect(
    tuesday.getByText(/Fuera del horario de la sucursal \(abre 9:00\sa\.\sm\.\)/),
  ).toBeVisible();

  // Undo puts the week back as it was: closing does not ask to discard anything.
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("AC13/AC14: el detalle muestra el horario efectivo, el declarado y el recurso que sigue a la sucursal", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();
  await nav(page).getByRole("link", { name: "Profesionales" }).click();
  await page.getByRole("button", { name: `Ver ${DON_EFRAIN}` }).click();

  const card = page.getByRole("complementary", { name: DON_EFRAIN });
  const week = card.getByRole("region", { name: "Horario semanal" });
  await expect(week.getByRole("term")).toHaveText(["Lun–Vie:", "Sáb–Dom:"]);
  await expect(week.getByRole("definition")).toHaveText([
    /^9:00\sa\.\sm\.\s–\s12:00\sp\.\sm\.,\s2:00\sp\.\sm\.\s–\s5:00\sp\.\sm\.$/,
    "Cerrado",
  ]);
  await expect(
    week.getByText(
      /^Declarado: Lun–Vie: 8:00\sa\.\sm\. – 12:00\sp\.\sm\., 1:00\sp\.\sm\. – 5:00\sp\.\sm\. · Sáb: 8:00\sa\.\sm\. – 12:00\sp\.\sm\. · Dom: Cerrado$/,
    ),
  ).toBeVisible();
  await expect(card.getByText("Horas fuera de la sucursal")).toBeVisible();
  await shot(page, testInfo, "m2.12-04-detalle-profesional");

  await nav(page).getByRole("link", { name: "Recursos" }).click();
  await page.getByRole("button", { name: "Ver Silla 1" }).click();
  const resource = page.getByRole("complementary", { name: "Silla 1" });
  const resourceWeek = resource.getByRole("region", { name: "Horario semanal" });
  await expect(resourceWeek.getByRole("term")).toHaveText(["Lun–Vie:", "Sáb–Dom:"]);
  await expect(resourceWeek.getByRole("definition")).toHaveText([
    /^9:00\sa\.\sm\.\s–\s1:00\sp\.\sm\.,\s2:00\sp\.\sm\.\s–\s6:00\sp\.\sm\.$/,
    "Cerrado",
  ]);
  await expect(resource.getByText("Sigue el horario de la sucursal")).toBeVisible();
  await expect(resource.getByText("Sin horario", { exact: true })).toHaveCount(0);
  await shot(page, testInfo, "m2.12-05-detalle-recurso");
  expect(problems).toEqual([]);
});

test("AC15-AC17: las bandas del martes tienen su motivo, no abren ni aceptan una cita, y sus clics no salen al servidor", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();
  await page.goto(`/agenda?date=${days.tuesday}`);
  await expect(page.getByRole("heading", { level: 1, name: /Agenda del/ })).toBeVisible();
  await expect(page.locator(".agenda-card").first()).toBeVisible();

  // The axis starts where the branch opens, and each column carries its reasons.
  await expect(page.locator('.ec-body .ec-sidebar time[datetime$="T08:00:00"]')).toHaveCount(0);
  const owner = page.locator('.agenda-band[data-reason="owner"]');
  const branch = page.locator('.agenda-band[data-reason="branch"]');
  await expect(owner).toHaveCount(2);
  await expect(branch).toHaveCount(2);
  await expect(owner.first()).toHaveText("No atiende");
  await expect(owner.first()).toHaveAccessibleName("No atiende, no se puede agendar");
  await expect(branch.first()).toHaveText("Sucursal cerrada");
  await expect(branch.first()).toHaveAccessibleName("Sucursal cerrada, no se puede agendar");
  // What the pointer really lands on over the band, not just the band's own style.
  await branch.first().scrollIntoViewIfNeeded();
  const center = await branch.first().boundingBox();
  if (!center) throw new Error("the branch band has no box");
  const underPointer = await page.evaluate(
    ([x, y]) => {
      const node = document.elementFromPoint(x!, y!);
      return {
        inBand: node?.closest(".agenda-band") !== null,
        cursor: node ? getComputedStyle(node).cursor : "",
      };
    },
    [center.x + center.width / 2, center.y + center.height / 2],
  );
  expect(underPointer).toEqual({ inBand: true, cursor: "not-allowed" });

  // A click on a closed band opens nothing; the same click on a free gap opens the booking modal.
  await clickColumnAt(page, RAMIRO, "13:30");
  await expect(bookingDialog(page)).toHaveCount(0);
  await clickColumnAt(page, DON_EFRAIN, "12:30");
  await expect(bookingDialog(page)).toHaveCount(0);
  await hourSlot(page, "09:00").scrollIntoViewIfNeeded();
  await shot(page, testInfo, "m2.12-06-agenda-martes");
  await clickColumnAt(page, RAMIRO, "15:30");
  await expect(bookingDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bookingDialog(page)).toHaveCount(0);

  // A drop on a closed band goes back and never reaches the API; the refusal is announced.
  const reschedules: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/reschedule"))
      reschedules.push(request.url());
  });
  const card = page.locator(".ec-event[data-event-id]").filter({ hasText: CUSTOMER });
  await expect(card).toHaveCount(1);

  await dragCardTo(page, card, RAMIRO, "13:30");
  await expect(page.getByText("No se puede agendar en un horario cerrado.").last()).toBeVisible();
  await expect.poll(() => cardInHour(page, card, "10:00")).toBe(true);
  expect(reschedules, "a refused drop must not send a reschedule").toEqual([]);

  await dragCardTo(page, card, DON_EFRAIN, "17:30");
  await expect(page.getByText("No se puede agendar en un horario cerrado.").last()).toBeVisible();
  await expect.poll(() => cardInHour(page, card, "10:00")).toBe(true);
  expect(reschedules, "a refused drop must not send a reschedule").toEqual([]);
  expect(problems).toEqual([]);
});

test("AC19-AC22: el sábado cerrado, la Semana con sus motivos y «Reprogramar» sin días pasados", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signIn(page, RECEPTION);
  await expect(nav(page)).toBeVisible();

  // Saturday: the branch closes all day, so both columns are one "Sucursal cerrada" band and nothing opens.
  await page.goto(`/agenda?date=${days.saturday}`);
  await expect(page.getByRole("heading", { level: 1, name: /Agenda del/ })).toBeVisible();
  await expect(page.locator(".agenda-card")).toHaveCount(0);
  const branch = page.locator('.agenda-band[data-reason="branch"]');
  await expect(branch).toHaveCount(2);
  await expect(page.locator('.agenda-band[data-reason="owner"]')).toHaveCount(0);
  await clickColumnAt(page, DON_EFRAIN, "11:30");
  await expect(bookingDialog(page)).toHaveCount(0);
  await hourSlot(page, "08:00").scrollIntoViewIfNeeded();
  await shot(page, testInfo, "m2.12-07-agenda-sabado");

  // The week of Don Efraín: the lunch break, the midday break and the closed weekend, each with its reason.
  await page.goto(`/agenda?date=${days.tuesday}&view=week&pro=${efrainId}`);
  await expect(page.getByRole("heading", { level: 1, name: /Agenda de la semana/ })).toBeVisible();
  await expect(page.locator('.agenda-band[data-reason="owner"]')).toHaveCount(5);
  await expect(page.locator('.agenda-band[data-reason="branch"]')).toHaveCount(7);
  await shot(page, testInfo, "m2.12-08-agenda-semana");

  // Rescheduling never offers a day before today in the branch's zone.
  await page.goto(`/agenda?date=${days.tuesday}`);
  await expect(page.locator(".agenda-card").first()).toBeVisible();
  const card = page.locator(".ec-event[data-event-id]").filter({ hasText: CUSTOMER });
  await card.scrollIntoViewIfNeeded();
  await card.click();
  const panel = sidePanel(page, CUSTOMER);
  await panel.getByRole("button", { name: "Reprogramar" }).click();
  await panel.locator('[data-slot="date-field"]').click();
  const calendar = page.getByRole("dialog", { name: "Calendario" });
  await expect(calendar.getByRole("grid")).toBeVisible();
  // The calendar opens on the appointment's month; today's month is one click back at most.
  for (let index = 0; index < monthIndex(days.tuesday) - monthIndex(days.today); index += 1) {
    await calendar.getByRole("button", { name: "Mes anterior" }).click();
  }
  const todayCell = calendar.locator(`[data-day="${days.today}"]`);
  await expect(todayCell).toBeVisible();
  await expect(todayCell).not.toHaveAttribute("data-disabled", "true");
  const yesterday = addDays(days.today, -1);
  if (yesterday.slice(0, 7) === days.today.slice(0, 7)) {
    await expect(calendar.locator(`[data-day="${yesterday}"]`)).toHaveAttribute(
      "data-disabled",
      "true",
    );
  }
  await shot(page, testInfo, "m2.12-09-reprogramar-calendario");
  expect(problems).toEqual([]);
});
