import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { uniquePhone } from "../tests/agenda-helpers";
import { brandSession, horizontalOverflow, shot, signIn, watch } from "../tests/helpers";

// UI QA smoke for the milestone's seven criteria, at 1280 × 800 and on a phone (390 and 360 px):
//   1-2. Mi cita in two columns with the fixed «Qué puede hacer» card (and as today on the phone), and past its deadline;
//   3.   a new branch in the two-step modal: step 2 saves its hours, going back edits the same branch;
//   4-5. archiving asks first (no DELETE before confirming), «Deshacer» restores, «Archivados» lists it with «Restaurar»;
//   6.   a professional with 4 upcoming appointments is not archived: the dialog says «4 citas», «Pausar ahora» pauses
//        it, and a direct DELETE answers 422 `appointments.has_upcoming_appointments`;
//   7.   a resource without upcoming appointments is archived and leaves «Activos».
// It WRITES: one real booking in barberia-guegu (cancelled by the flow); in Clínica Sonrisa a branch e2e-m407-<ts>
// (branches cannot be deleted; m2.01 does the same), two professionals, a resource, a customer and 4 appointments, all
// named e2e-m407-<ts>: afterAll cancels the appointments FIRST (or archiving would be refused), then archives the rest.
const SLUG = "barberia-guegu";
const CLINIC_MANAGER = "empresa@clinica-sonrisa.ceiba.test";
const CLINIC_BRANCH = "Clínica Sonrisa Central";
const ALL_BRANCHES = "Todas las sucursales";
const stamp = Date.now();
const PREFIX = `e2e-m407-${stamp}`;
const branchName = `${PREFIX}-sucursal`;
const busyName = `${PREFIX}-con-citas`;
const pausedName = `${PREFIX}-pausado`;
const resourceName = `${PREFIX}-recurso`;
const phoneName = `${PREFIX}-celular`;
const COMPUTER = { width: 1280, height: 800 };

const nav = (page: Page) => page.getByRole("navigation", { name: "Navegación principal" });
const footerAction = (page: Page) => page.getByTestId("booking-footer-action");

type Session = { organizationId: string; companyId: string; csrf: string };
type Slot = { weekday: number; starts_at_local: string; ends_at_local: string };

const created = {
  professionals: [] as string[],
  resource: null as string | null,
  customer: null as string | null,
  appointments: [] as string[],
};
let branchId = "";
let busyId = "";

const api = (session: Session) =>
  `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}`;
const writeHeaders = (session: Session) => ({
  "X-CSRF-Token": session.csrf,
  "Idempotency-Key": crypto.randomUUID(),
});
async function json<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${response.status()}`).toBe(true);
  return (await response.json()) as T;
}

async function signInClinic(page: Page) {
  await signIn(page, CLINIC_MANAGER);
  // The context is chosen once the panel lands; reading /me before that has none yet.
  await expect(nav(page)).toBeVisible();
  return brandSession(page);
}

async function createProfessional(page: Page, session: Session, name: string, active: boolean) {
  const response = await page.request.post(`${api(session)}/appointments/professionals`, {
    headers: writeHeaders(session),
    data: { display_name: name, active },
  });
  const id = (await json<{ data: { id: string } }>(response)).data.id;
  created.professionals.push(id);
  return id;
}

/** Switches the working context to one branch (or back to every branch) from the global selector. */
async function switchBranch(page: Page, name: string) {
  const option = page.getByRole("menuitemradio", { name, exact: true });
  await page.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).click();
  await option.click();
  await expect(option).toHaveCount(0);
}

/** Counts the DELETE requests the page sends to a path: none may leave before «Archivar» is confirmed. */
function deletesTo(page: Page, id: string) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE" && request.url().includes(id)) sent.push(request.url());
  });
  return sent;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  const session = await signInClinic(page);
  const branches = await json<{ data: Array<{ id: string; name: string }> }>(
    await page.request.get(`${api(session)}/branches`),
  );
  branchId = branches.data.find((row) => row.name === CLINIC_BRANCH)!.id;
  const services = await json<{ data: Array<{ id: string }> }>(
    await page.request.get(`${api(session)}/appointments/services?active=true`),
  );
  const serviceId = services.data[0]!.id;
  const branchApi = `${api(session)}/appointments/branches/${branchId}`;

  // A professional with the branch's own week (so it always fits it) and 4 appointments ahead.
  busyId = await createProfessional(page, session, busyName, true);
  await json(
    await page.request.put(`${api(session)}/appointments/professionals/${busyId}/services`, {
      headers: { "X-CSRF-Token": session.csrf },
      data: { service_ids: [serviceId] },
    }),
  );
  await json(
    await page.request.put(`${branchApi}/professionals/${busyId}/assignment`, {
      headers: { "X-CSRF-Token": session.csrf },
    }),
  );
  const week = await json<{ data: Slot[] }>(await page.request.get(`${branchApi}/schedule`));
  await json(
    await page.request.put(`${branchApi}/professionals/${busyId}/schedule`, {
      headers: { "X-CSRF-Token": session.csrf },
      data: {
        slots: week.data.map(({ weekday, starts_at_local, ends_at_local }) => ({
          weekday,
          starts_at_local,
          ends_at_local,
        })),
      },
    }),
  );
  const customer = await page.request.post(`${api(session)}/branches/${branchId}/customers`, {
    headers: writeHeaders(session),
    data: { full_name: PREFIX, phone_e164: `+505${uniquePhone(stamp, 407)}` },
  });
  created.customer = (await json<{ data: { id: string } }>(customer)).data.id;

  // One free slot on each of four different days, from the day after tomorrow on.
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const free = await json<{ data: Array<{ starts_at: string }> }>(
    await page.request.get(
      `${branchApi}/availability?service_ids=${serviceId}&professional_id=${busyId}&from=${day(2)}&to=${day(15)}`,
    ),
  );
  const perDay = new Map<string, string>();
  for (const slot of free.data) {
    const key = slot.starts_at.slice(0, 10);
    if (!perDay.has(key)) perDay.set(key, slot.starts_at);
  }
  const startsAt = [...perDay.values()].slice(0, 4);
  expect(startsAt).toHaveLength(4);
  for (const starts_at of startsAt) {
    const booked = await page.request.post(`${branchApi}/appointments`, {
      headers: writeHeaders(session),
      data: {
        customer_id: created.customer,
        professional_id: busyId,
        service_ids: [serviceId],
        starts_at,
      },
    });
    expect(booked.status()).toBe(201);
    created.appointments.push((await json<{ data: { id: string } }>(booked)).data.id);
  }
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  const session = await signInClinic(page);
  const branchApi = `${api(session)}/appointments/branches/${branchId}`;
  const failures: string[] = [];
  const mustPass = async (what: string, response: Promise<APIResponse>, okStatuses = [404]) => {
    const settled = await response.catch((error: unknown) => String(error));
    if (typeof settled === "string") failures.push(`${what} → ${settled}`);
    else if (!settled.ok() && !okStatuses.includes(settled.status()))
      failures.push(`${what} → ${settled.status()}`);
  };
  // The appointments go first: a professional with appointments ahead cannot be archived.
  for (const id of created.appointments) {
    await mustPass(
      `cancelar la cita ${id}`,
      page.request.post(`${branchApi}/appointments/${id}/cancel`, {
        headers: writeHeaders(session),
        data: { reason: "business_decision" },
      }),
      [404, 409, 422],
    );
  }
  for (const id of created.professionals) {
    await mustPass(
      `archivar al profesional ${id}`,
      page.request.delete(`${api(session)}/appointments/professionals/${id}`, {
        headers: { "X-CSRF-Token": session.csrf },
      }),
    );
  }
  if (created.resource) {
    await mustPass(
      "archivar el recurso",
      page.request.delete(`${branchApi}/resources/${created.resource}`, {
        headers: { "X-CSRF-Token": session.csrf },
      }),
    );
  }
  if (created.customer) {
    await mustPass(
      "archivar el cliente",
      page.request.delete(`${api(session)}/branches/${branchId}/customers/${created.customer}`, {
        headers: { "X-CSRF-Token": session.csrf },
      }),
    );
  }
  await page.close();
  expect(failures).toEqual([]);
});

/** Books a service in barberia-guegu a few days ahead, beyond any change window, and opens its «Mi cita» page. */
async function bookAndOpen(page: Page) {
  await page.goto(`/c/${SLUG}`);
  await page.getByRole("button", { name: /Corte clásico/ }).click();
  await footerAction(page).click();
  await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
  await page
    .locator("section[aria-labelledby='booking-h-day'] button[aria-disabled='false']")
    .nth(3)
    .click();
  const nextDay = page.getByRole("button", { name: /^Ver el / });
  if (await nextDay.isVisible()) await nextDay.click();
  const times = page.locator("section[aria-labelledby='booking-h-time'] button[aria-pressed]");
  await expect(times.first()).toBeVisible();
  await times.nth(Math.floor(Math.random() * (await times.count()))).click();
  await footerAction(page).click();
  await page.getByLabel("Nombre y apellido").fill("Mariela Castro");
  await page.getByLabel("Teléfono").fill(uniquePhone(stamp, page.viewportSize()!.width));
  await footerAction(page).click();
  await page.getByRole("link", { name: "Ver o cambiar mi cita" }).click();
  await expect(page.getByRole("button", { name: "Cambiar día u hora" })).toBeVisible();
  return page.url();
}

/** Serves the appointment's GET with `change` applied: the states a fresh booking cannot be in on demand. */
async function rewrite(page: Page, change: Record<string, unknown>) {
  await page.unrouteAll();
  await page.route(/\/api\/public\/v1\/c\/[^/]+\/manage\/[^/]+$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { data: Record<string, unknown> };
    await route.fulfill({ response, json: { data: { ...body.data, ...change } } });
  });
}

// What a link sent by message carries, and a branch with its address and phone, so the board shows every block.
const fullAppointment = (data: Record<string, unknown>) => ({
  branch: {
    ...(data.branch as Record<string, unknown>),
    address: "Del semáforo de la Rotonda 2 c. al sur, Managua",
    phone_e164: "+50522701234",
  },
  reminders: {
    phone: "+505 •••• 4417",
    offsets_minutes: [1440, 120],
    channels: [
      { channel: "whatsapp", enabled: true },
      { channel: "email", enabled: true },
    ],
  },
});

async function readAppointment(page: Page, link: string) {
  const token = new URL(link).pathname.split("/").pop();
  const response = await page.request.get(`/api/public/v1/c/${SLUG}/manage/${token}`);
  return ((await response.json()) as { data: Record<string, unknown> }).data;
}

test.describe("Mi cita a 1280 px (CA 1 y 2)", () => {
  test.use({ viewport: COMPUTER });

  test("dos columnas con la tarjeta fija, fuera de plazo sin cambiar ni cancelar, reprogramar y cancelada", async ({
    page,
  }, testInfo) => {
    const problems = watch(page, { requestFailures: false });
    const link = await bookAndOpen(page);
    await rewrite(page, fullAppointment(await readAppointment(page, link)));
    await page.goto(link);

    const card = page.getByRole("complementary", { name: "Qué puede hacer" });
    await expect(card.getByRole("button", { name: "Cambiar día u hora" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Cancelar la cita" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Llamar al 2270 1234" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Escribir por WhatsApp" })).toBeVisible();
    await expect(card.locator("[aria-live]")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Cómo llegar" })).toBeVisible();

    const page1160 = (await page.getByTestId("booking-wide-page").boundingBox())!;
    expect(page1160.width).toBeLessThanOrEqual(1160);
    const detail = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const side = (await card.boundingBox())!;
    expect(side.x).toBeGreaterThan(detail.x + detail.width);
    // The reminders side by side: both on one row.
    const whatsapp = (await page
      .getByRole("region", { name: "Recordatorios por WhatsApp" })
      .boundingBox())!;
    const email = (await page
      .getByRole("region", { name: "Recordatorios por correo" })
      .boundingBox())!;
    expect(Math.round(whatsapp.y)).toBe(Math.round(email.y));
    expect(await horizontalOverflow(page)).toBe(0);
    await shot(page, testInfo, "m407-01-mi-cita-1280");

    // Fixed while the page scrolls: a shorter window scrolls the content, the card stays at the top.
    await page.setViewportSize({ width: 1280, height: 520 });
    const main = page.locator("main");
    await main.evaluate((element) => element.scrollBy(0, 240));
    await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
    // The content went up; the card stays 24 px (top-6) below the top of the scrolling area.
    const top = (await main.boundingBox())!.y;
    expect(Math.abs((await card.boundingBox())!.y - top - 24)).toBeLessThanOrEqual(1);
    expect((await page.getByRole("heading", { level: 1 }).boundingBox())!.y).toBeLessThan(top);
    expect(await card.evaluate((element) => getComputedStyle(element).position)).toBe("sticky");
    await shot(page, testInfo, "m407-02-mi-cita-1280-desplazada");
    await page.setViewportSize(COMPUTER);

    // CA 2: past the deadline the card keeps only the notice and the contact.
    await rewrite(page, {
      ...fullAppointment(await readAppointment(page, link)),
      can_cancel: false,
      can_reschedule: false,
    });
    await page.goto(link);
    await expect(card.getByRole("note")).toContainText("Faltan menos de");
    await expect(card.getByRole("link", { name: "Llamar al 2270 1234" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cambiar día u hora" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cancelar la cita" })).toHaveCount(0);
    await shot(page, testInfo, "m407-03-mi-cita-1280-fuera-de-plazo");

    // Reschedule: the booking's grid, and the card with the current time struck through and the new one.
    await page.unrouteAll();
    await page.goto(link);
    await card.getByRole("button", { name: "Cambiar día u hora" }).click();
    const change = page.getByRole("complementary", { name: "Su cambio" });
    await expect(change.locator("s")).toBeVisible();
    await expect(page.getByRole("button", { name: "Semana siguiente" })).toBeVisible();
    await expect(page.getByText("Buscando horas libres…")).toHaveCount(0);
    const nextDay = page.getByRole("button", { name: /^Ver el / });
    if (await nextDay.isVisible()) await nextDay.click();
    const times = page.locator("section[aria-labelledby='manage-h-time'] button[aria-pressed]");
    await times.first().click();
    await expect(change.getByTestId("manage-footer-status")).toContainText(" · ");
    await expect(change.getByTestId("manage-footer-status")).not.toContainText("Elija un día");
    await shot(page, testInfo, "m407-04-mi-cita-1280-reprogramar");

    // Cancelled: the card offers a new booking.
    await page.getByRole("button", { name: "Volver a mi cita" }).click();
    await card.getByRole("button", { name: "Cancelar la cita" }).click();
    await page.getByRole("button", { name: "Sí, cancelar la cita" }).click();
    await expect(page.getByRole("heading", { name: "Su cita fue cancelada" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Reservar otra cita" })).toBeVisible();
    await shot(page, testInfo, "m407-05-mi-cita-1280-cancelada");
    expect(problems).toEqual([]);
  });
});

test.describe("Mi cita a 390 px (CA 1 y 2: como hoy)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("una columna sin tarjeta lateral, con los botones y el aviso de siempre", async ({
    page,
  }, testInfo) => {
    const link = await bookAndOpen(page);
    await expect(page.getByRole("complementary")).toHaveCount(0);
    const column = (await page.getByTestId("booking-column").boundingBox())!;
    expect(column.width).toBeLessThanOrEqual(390);
    // Today's order: the date, the detail, the two buttons and the way to book again.
    const y = async (locator: ReturnType<Page["getByRole"]>) => (await locator.boundingBox())!.y;
    const date = await y(page.getByRole("heading", { level: 1 }));
    const move = await y(page.getByRole("button", { name: "Cambiar día u hora" }));
    const cancel = await y(page.getByRole("button", { name: "Cancelar la cita" }));
    const again = await y(page.getByRole("link", { name: "Reservar otra cita" }));
    expect(date).toBeLessThan(move);
    expect(move).toBeLessThan(cancel);
    expect(cancel).toBeLessThan(again);
    expect(await horizontalOverflow(page)).toBe(0);
    await shot(page, testInfo, "m407-06-mi-cita-390");

    await rewrite(page, { can_cancel: false, can_reschedule: false });
    await page.goto(link);
    await expect(page.getByRole("note")).toContainText("Faltan menos de");
    await expect(page.getByRole("button", { name: "Cancelar la cita" })).toHaveCount(0);
    await shot(page, testInfo, "m407-07-mi-cita-390-fuera-de-plazo");

    // Leaves the hour free.
    await page.unrouteAll();
    await page.goto(link);
    await page.getByRole("button", { name: "Cancelar la cita" }).click();
    await page.getByRole("button", { name: "Sí, cancelar la cita" }).click();
    await expect(page.getByRole("heading", { name: "Su cita fue cancelada" })).toBeVisible();
  });
});

test.describe("panel a 1280 px", () => {
  test.use({ viewport: COMPUTER });

  test("CA 3: la sucursal nueva se crea en el modal, el paso 2 guarda su horario y «Atrás» edita la misma", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    await signInClinic(page);
    await nav(page).getByRole("link", { name: "Sucursales" }).click();
    await page.getByRole("button", { name: "Nueva sucursal" }).click();
    const dialog = page.getByRole("dialog", { name: "Nueva sucursal" });
    await expect(dialog.getByText("Falta: el nombre.")).toBeVisible();
    await dialog.getByLabel("Nombre").fill(`${branchName}-borrador`);
    await dialog.getByLabel(/Dirección/).fill("Del semáforo de la Rotonda 2 c. al sur");
    await expect(dialog.getByText("Paso 1 de 2")).toBeVisible();
    await shot(page, testInfo, "m407-08-sucursal-paso-1");

    const posted = page.waitForResponse(
      (response) => response.request().method() === "POST" && /\/branches$/.test(response.url()),
    );
    await dialog.getByRole("button", { name: "Crear y seguir con el horario" }).click();
    expect((await posted).status()).toBe(201);
    const createdId = ((await (await posted).json()) as { data: { id: string } }).data.id;
    await expect(dialog.getByText("Paso 2 de 2 · Abre 0 días a la semana")).toBeVisible();

    // Back edits the branch already created: a PATCH on its id, never a second POST.
    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && /\/branches$/.test(request.url()))
        posts.push(request.url());
    });
    await dialog.getByRole("button", { name: "Atrás" }).click();
    await dialog.getByLabel("Nombre").fill(branchName);
    const patched = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().endsWith(`/branches/${createdId}`),
    );
    await dialog.getByRole("button", { name: "Guardar y seguir con el horario" }).click();
    expect((await patched).ok()).toBe(true);

    await dialog.getByRole("switch", { name: "Atiende el lunes" }).click();
    await dialog.getByRole("button", { name: "Copiar el lunes a los días hábiles" }).click();
    await expect(dialog.getByText("Paso 2 de 2 · Abre 5 días a la semana")).toBeVisible();
    for (const day of ["lunes", "martes", "miércoles", "jueves", "viernes"])
      await expect(dialog.getByRole("switch", { name: `Atiende el ${day}` })).toBeChecked();
    await expect(dialog.getByRole("switch", { name: "Atiende el sábado" })).not.toBeChecked();
    // Let the switches finish sliding before the capture.
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await shot(page, testInfo, "m407-09-sucursal-paso-2-horario");
    const put = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url().endsWith(`/branches/${createdId}/schedule`),
    );
    await dialog.getByRole("button", { name: "Guardar horario" }).click();
    const saved = await put;
    expect(saved.ok()).toBe(true);
    const slots = ((await saved.json()) as { data: Slot[] }).data;
    expect([...new Set(slots.map((slot) => slot.weekday))].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(posts).toEqual([]);

    await expect(dialog).toHaveCount(0);
    // The new branch's record opens over the table.
    await page
      .getByRole("dialog", { name: branchName })
      .getByRole("button", { name: "Cerrar", exact: true })
      .click();
    const row = page.getByRole("row", { name: new RegExp(branchName) });
    await expect(row.getByText("Con horario")).toBeVisible();
    await expect(row.getByText("Del semáforo de la Rotonda 2 c. al sur")).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`${branchName}-borrador`) })).toHaveCount(
      0,
    );
    await shot(page, testInfo, "m407-10-sucursal-creada");
    expect(problems).toEqual([]);
  });

  test("CA 4 y 5: «Archivar» pide confirmación antes de la API, «Deshacer» restaura y «Archivados» ofrece «Restaurar»", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const session = await signInClinic(page);
    const id = await createProfessional(page, session, pausedName, false);
    const deletes = deletesTo(page, id);
    await nav(page).getByRole("link", { name: "Profesionales" }).click();
    const filters = page.getByRole("group", { name: "Estado de los profesionales" });
    await filters.getByRole("button", { name: "Pausados" }).click();

    await page.getByRole("button", { name: `Archivar ${pausedName}` }).click();
    const confirm = page.getByRole("alertdialog", { name: `¿Archivar a ${pausedName}?` });
    await expect(confirm).toBeVisible();
    expect(deletes).toEqual([]);
    await shot(page, testInfo, "m407-11-archivar-confirmar");
    // Cancelling sends nothing.
    await confirm.getByRole("button", { name: "Cancelar" }).click();
    await expect(confirm).toHaveCount(0);
    expect(deletes).toEqual([]);

    await page.getByRole("button", { name: `Archivar ${pausedName}` }).click();
    await page.getByRole("button", { name: "Archivar profesional" }).click();
    await expect(page.getByText(`${pausedName} se archivó.`)).toBeVisible();
    expect(deletes).toHaveLength(1);
    await expect(page.getByRole("button", { name: `Ver ${pausedName}` })).toHaveCount(0);
    await shot(page, testInfo, "m407-12-archivado-con-deshacer");
    const restore = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith(`/professionals/${id}/restore`),
    );
    await page.getByRole("button", { name: "Deshacer" }).click();
    expect((await restore).ok()).toBe(true);
    await expect(page.getByRole("button", { name: `Ver ${pausedName}` })).toBeVisible();

    // Archived again, it is listed under «Archivados» with «Restaurar», and comes back to «Pausados» as it was.
    await page.getByRole("button", { name: `Archivar ${pausedName}` }).click();
    await page.getByRole("button", { name: "Archivar profesional" }).click();
    await expect(page.getByRole("button", { name: `Ver ${pausedName}` })).toHaveCount(0);
    await filters.getByRole("button", { name: "Archivados" }).click();
    const restoreButton = page.getByRole("button", { name: `Restaurar ${pausedName}` });
    await expect(restoreButton).toBeVisible();
    await shot(page, testInfo, "m407-13-archivados-restaurar");
    await restoreButton.click();
    await expect(page.getByText(`${pausedName} volvió a «Pausados».`)).toBeVisible();
    await filters.getByRole("button", { name: "Pausados" }).click();
    await expect(page.getByRole("button", { name: `Ver ${pausedName}` })).toBeVisible();
    await shot(page, testInfo, "m407-14-restaurado-en-pausados");
    expect(problems).toEqual([]);
  });

  test("CA 6: con 4 citas por delante no se archiva, el diálogo dice «4 citas», «Pausar ahora» lo pausa y el DELETE directo responde 422", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const session = await signInClinic(page);
    await nav(page).getByRole("link", { name: "Profesionales" }).click();
    const filters = page.getByRole("group", { name: "Estado de los profesionales" });
    await filters.getByRole("button", { name: "Activos" }).click();

    await page.getByRole("button", { name: `Archivar ${busyName}` }).click();
    const refused = page.waitForResponse(
      (response) =>
        response.request().method() === "DELETE" &&
        response.url().endsWith(`/professionals/${busyId}`),
    );
    await page.getByRole("button", { name: "Archivar profesional" }).click();
    expect((await refused).status()).toBe(422);
    const blocked = page.getByRole("alertdialog", {
      name: `Todavía no se puede archivar a ${busyName}`,
    });
    await expect(blocked).toContainText("4 citas");
    await expect(blocked.getByRole("button", { name: "Ver sus citas en la agenda" })).toBeVisible();
    await shot(page, testInfo, "m407-15-archivar-bloqueado-4-citas");
    await blocked.getByRole("button", { name: "Pausar ahora" }).click();
    await expect(page.getByText(`${busyName} quedó pausado.`)).toBeVisible();
    await expect(page.getByRole("button", { name: `Ver ${busyName}` })).toHaveCount(0);
    await filters.getByRole("button", { name: "Pausados" }).click();
    await expect(page.getByRole("button", { name: `Ver ${busyName}` })).toBeVisible();
    await shot(page, testInfo, "m407-16-pausado");

    // The API refuses on its own, without the dialog.
    const direct = await page.request.delete(
      `${api(session)}/appointments/professionals/${busyId}`,
      {
        headers: { "X-CSRF-Token": session.csrf },
      },
    );
    expect(direct.status()).toBe(422);
    const body = (await direct.json()) as { code: string; details: { upcoming_count: number } };
    expect(body.code).toBe("appointments.has_upcoming_appointments");
    expect(body.details.upcoming_count).toBe(4);
    // The refused DELETE is this flow's expected answer (and the browser logs it); nothing else may fail.
    const expected = (problem: string) =>
      problem.includes(`http 422: DELETE`) || problem.includes("status of 422");
    expect(problems.filter((problem) => !expected(problem))).toEqual([]);
  });

  test("CA 7: un recurso sin citas por delante se archiva y sale de «Activos»", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const session = await signInClinic(page);
    const response = await page.request.post(
      `${api(session)}/appointments/branches/${branchId}/resources`,
      { headers: writeHeaders(session), data: { name: resourceName, kind: "chair", active: true } },
    );
    created.resource = (await json<{ data: { id: string } }>(response)).data.id;
    await switchBranch(page, CLINIC_BRANCH);
    try {
      await nav(page).getByRole("link", { name: "Recursos" }).click();
      await expect(page.getByRole("button", { name: `Ver ${resourceName}` })).toBeVisible();
      await page.getByRole("button", { name: `Archivar ${resourceName}` }).click();
      await expect(
        page.getByRole("alertdialog", { name: `¿Archivar ${resourceName}?` }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Archivar recurso" }).click();
      await expect(page.getByText(`${resourceName} se archivó.`)).toBeVisible();
      await expect(page.getByRole("button", { name: `Ver ${resourceName}` })).toHaveCount(0);
      await shot(page, testInfo, "m407-17-recurso-archivado");
      const filters = page.getByRole("group", { name: "Estado de los recursos" });
      await filters.getByRole("button", { name: "Archivados" }).click();
      await expect(page.getByRole("button", { name: `Restaurar ${resourceName}` })).toBeVisible();
    } finally {
      await switchBranch(page, ALL_BRANCHES);
    }
    expect(problems).toEqual([]);
  });
});

test.describe("panel a 360 px", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("CA 5 en el celular: «Archivar» del detalle pide confirmar en una hoja y el aviso trae «Deshacer»", async ({
    page,
  }, testInfo) => {
    const problems = watch(page);
    const session = await signInClinic(page);
    const id = await createProfessional(page, session, phoneName, true);
    const deletes = deletesTo(page, id);
    await page.goto("/professionals");
    await page.getByRole("button", { name: `Ver ${phoneName}` }).click();
    await page.getByRole("button", { name: "Archivar", exact: true }).click();
    const sheet = page
      .getByRole("dialog", { name: `¿Archivar a ${phoneName}?` })
      .or(page.getByRole("alertdialog", { name: `¿Archivar a ${phoneName}?` }));
    await expect(sheet).toBeVisible();
    expect(deletes).toEqual([]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await shot(page, testInfo, "m407-18-celular-archivar-hoja");
    await sheet.getByRole("button", { name: "Archivar profesional" }).click();
    await expect(page.getByText(`${phoneName} se archivó.`)).toBeVisible();
    expect(deletes).toHaveLength(1);
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(page.getByRole("button", { name: `Ver ${phoneName}` })).toBeVisible();
    await shot(page, testInfo, "m407-19-celular-deshacer");
    expect(problems).toEqual([]);
  });
});
