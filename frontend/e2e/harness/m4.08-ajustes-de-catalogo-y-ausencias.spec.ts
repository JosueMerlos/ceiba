import { expect, test, type APIResponse, type Locator, type Page } from "@playwright/test";
import { brandSession, horizontalOverflow, shot, signIn, watch } from "../tests/helpers";

// UI QA smoke of the catalog's record dialog, the service form and whole-day absences, at 1440 × 900 and on a phone.
// It measures what jsdom cannot: that the record's buttons sit whole inside the dialog and the screen.
// It WRITES in barberia-guegu, everything named e2e-m408-<ts> and archived at the end: a service with its own values in
// Sucursal Centro, a professional with split hours and a chair.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const RECEPTION = "recepcion@barberia-guegu.ceiba.test";
const BRANCH = "Sucursal Centro";
const stamp = Date.now();
const PREFIX = `e2e-m408-${stamp}`;
const serviceName = `${PREFIX}-corte`;
const professionalName = `${PREFIX}-barbero`;
const resourceName = `${PREFIX}-sillon`;
const COMPUTER = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

type Session = { organizationId: string; companyId: string; csrf: string };

const created = { service: "", professional: "", resource: "" };
let branchId = "";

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
const idOf = async (response: APIResponse) =>
  (await json<{ data: { id: string } }>(response)).data.id;

async function signInAs(page: Page, email: string) {
  await signIn(page, email);
  // The context is chosen once the panel lands; reading /me before that has none yet.
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  return brandSession(page);
}

/** Captures wait for the dialog's zoom to end. */
const settled = (dialog: Locator) =>
  dialog.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );

/** The element is whole inside both its container and the window. */
async function expectWhole(page: Page, inner: Locator, outer: Locator) {
  await expect(inner).toBeVisible();
  // A box measured while the dialog is still zooming in is not the one the person gets.
  await settled(outer);
  const [box, frame] = [(await inner.boundingBox())!, (await outer.boundingBox())!];
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(Math.max(frame.x, 0));
  expect(box.y).toBeGreaterThanOrEqual(Math.max(frame.y, 0));
  expect(box.x + box.width).toBeLessThanOrEqual(Math.min(frame.x + frame.width, viewport.width));
  expect(box.y + box.height).toBeLessThanOrEqual(Math.min(frame.y + frame.height, viewport.height));
}

const records = () => [
  { path: "services", id: created.service, name: serviceName, edit: "Editar servicio" },
  {
    path: "professionals",
    id: created.professional,
    name: professionalName,
    edit: "Editar profesional",
  },
  { path: "resources", id: created.resource, name: resourceName, edit: "Editar recurso" },
];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  const session = await signInAs(page, MANAGER);
  const branches = await json<{ data: Array<{ id: string; name: string }> }>(
    await page.request.get(`${api(session)}/branches`),
  );
  branchId = branches.data.find((row) => row.name === BRANCH)!.id;
  const branchApi = `${api(session)}/appointments/branches/${branchId}`;
  const csrf = { "X-CSRF-Token": session.csrf };

  created.service = await idOf(
    await page.request.post(`${api(session)}/appointments/services`, {
      headers: writeHeaders(session),
      data: { name: serviceName, category: "Barbería", duration_minutes: 30, price_minor: 20000 },
    }),
  );
  await json(
    await page.request.put(`${branchApi}/services/${created.service}/override`, {
      headers: csrf,
      data: { duration_minutes: 40, price_minor: 25000 },
    }),
  );

  created.professional = await idOf(
    await page.request.post(`${api(session)}/appointments/professionals`, {
      headers: writeHeaders(session),
      data: { display_name: professionalName, active: true },
    }),
  );
  const professionalApi = `${branchApi}/professionals/${created.professional}`;
  await json(
    await page.request.put(
      `${api(session)}/appointments/professionals/${created.professional}/services`,
      { headers: csrf, data: { service_ids: [created.service] } },
    ),
  );
  await json(await page.request.put(`${professionalApi}/assignment`, { headers: csrf }));
  // Monday to Friday in two stretches, inside the branch's own week.
  await json(
    await page.request.put(`${professionalApi}/schedule`, {
      headers: csrf,
      data: {
        slots: [1, 2, 3, 4, 5].flatMap((weekday) => [
          { weekday, starts_at_local: "09:00", ends_at_local: "12:00" },
          { weekday, starts_at_local: "14:00", ends_at_local: "17:00" },
        ]),
      },
    }),
  );

  created.resource = await idOf(
    await page.request.post(`${branchApi}/resources`, {
      headers: writeHeaders(session),
      data: { name: resourceName, kind: "chair", active: true },
    }),
  );
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  const session = await signInAs(page, MANAGER);
  const paths = [
    created.service && `appointments/services/${created.service}`,
    created.professional && `appointments/professionals/${created.professional}`,
    created.resource && `appointments/branches/${branchId}/resources/${created.resource}`,
  ].filter(Boolean);
  const failures: string[] = [];
  for (const path of paths) {
    const response = await page.request.delete(`${api(session)}/${path}`, {
      headers: writeHeaders(session),
    });
    if (!response.ok() && response.status() !== 404)
      failures.push(`${path} → ${response.status()}`);
  }
  await page.close();
  expect(failures, "cleanup").toEqual([]);
});

test("computadora: la ficha es un modal centrado con sus acciones enteras a la vista", async ({
  page,
}, testInfo) => {
  await page.setViewportSize(COMPUTER);
  const problems = watch(page);
  await signInAs(page, MANAGER);

  for (const record of records()) {
    await page.goto(`/${record.path}/${record.id}`);
    const dialog = page.getByRole("dialog", { name: record.name });
    await expect(dialog).toBeVisible();
    await expectWhole(page, dialog.getByRole("button", { name: record.edit }), dialog);
    await expectWhole(page, dialog.getByRole("button", { name: "Archivar", exact: true }), dialog);
    const box = (await dialog.boundingBox())!;
    expect(Math.round(box.width)).toBe(660);
    expect(Math.abs(box.x + box.width / 2 - COMPUTER.width / 2)).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole("button", { name: "Cerrar" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await shot(page, testInfo, `ficha-${record.path}-1440`);
  }

  await page.goto(`/branches/${branchId}`);
  const branch = page.getByRole("dialog", { name: BRANCH });
  await expectWhole(page, branch.getByRole("button", { name: "Editar datos" }), branch);
  await page.waitForLoadState("networkidle");
  await shot(page, testInfo, "ficha-sucursal-1440");
  expect(problems).toEqual([]);
});

test("celular: «Editar» queda abajo y «Archivar» en la barra superior, sin desbordes", async ({
  page,
}, testInfo) => {
  await page.setViewportSize(PHONE);
  const problems = watch(page);
  await signInAs(page, MANAGER);
  const screen = page.locator("[data-slot=catalog-detail-screen]");

  for (const record of records()) {
    await page.goto(`/${record.path}/${record.id}`);
    await expect(screen.getByRole("heading", { level: 1, name: record.name })).toBeVisible();
    const edit = screen.getByRole("button", { name: record.edit });
    const archive = screen.locator("header").getByRole("button", { name: "Archivar", exact: true });
    await expectWhole(page, edit, screen);
    await expectWhole(page, archive, screen);
    const box = (await edit.boundingBox())!;
    expect(PHONE.height - (box.y + box.height)).toBeLessThanOrEqual(16);
    for (const width of [390, 360]) {
      await page.setViewportSize({ ...PHONE, width });
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize(PHONE);
    await page.waitForLoadState("networkidle");
    await shot(page, testInfo, `ficha-${record.path}-390`);
  }
  expect(problems).toEqual([]);
});

test("recepción: la ficha no ofrece acciones", async ({ page }) => {
  await page.setViewportSize(COMPUTER);
  await signInAs(page, RECEPTION);
  for (const record of records()) {
    await page.goto(`/${record.path}/${record.id}`);
    const dialog = page.getByRole("dialog", { name: record.name });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-slot=catalog-record-footer]")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: /^(Editar|Archivar)/ })).toHaveCount(0);
  }
});

test("formulario de servicio: las dos columnas arrancan a la misma altura", async ({
  page,
}, testInfo) => {
  await page.setViewportSize(COMPUTER);
  const problems = watch(page);
  await signInAs(page, MANAGER);
  await page.goto(`/services/${created.service}?form=edit`);
  const form = page.getByRole("dialog", { name: "Editar servicio" });
  await expect(form.getByLabel("Nombre")).toBeVisible();

  const top = async (locator: Locator) => Math.round((await locator.boundingBox())!.y);
  const middle = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return Math.round(box.y + box.height / 2);
  };
  expect(await top(form.getByLabel("Nombre"))).toBe(
    await top(form.getByRole("combobox", { name: "Categoría (opcional)" })),
  );
  const duration = form.getByRole("group", { name: "Duración", exact: true });
  // The stepper and its shortcuts share one row.
  expect(await middle(duration.getByRole("status"))).toBe(
    await middle(duration.getByRole("button", { name: "45 min" })),
  );
  expect(await top(form.getByRole("group", { name: "Preparación antes" }))).toBe(
    await top(form.getByRole("group", { name: "Tiempo libre después" })),
  );
  expect(
    Math.abs(
      (await middle(form.getByLabel("Precio (C$)"))) - (await middle(form.getByRole("switch"))),
    ),
  ).toBeLessThanOrEqual(2);
  expect(Math.round((await form.boundingBox())!.width)).toBe(860);
  await expectWhole(page, form.getByRole("button", { name: "Guardar cambios" }), form);
  await shot(page, testInfo, "servicio-editar-1440");

  // Narrowing the window keeps the open form as it is, footer included.
  await page.setViewportSize(PHONE);
  await expect(form.getByRole("button", { name: "Cancelar" })).toBeVisible();

  await page.reload();
  const screen = page.locator("[data-slot=form-screen]");
  await expect(screen.getByLabel("Nombre")).toBeVisible();
  await expect(screen.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  for (const width of [390, 360]) {
    await page.setViewportSize({ ...PHONE, width });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(PHONE);
  await shot(page, testInfo, "servicio-editar-390");
  expect(problems).toEqual([]);
});

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** The first day of that weekday at least a week ahead: inside the booking window and after the minimum notice. */
function ahead(weekday: number) {
  const day = new Date(Date.now() + 7 * 86_400_000);
  while (day.getUTCDay() !== weekday) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

async function pickDay(page: Page, scope: Locator, legend: string, day: string) {
  await scope.getByRole("group", { name: legend }).getByRole("button", { name: "Fecha" }).click();
  const calendar = page.getByRole("dialog", { name: "Calendario" });
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  for (let turn = 0; turn < 12; turn += 1) {
    const grid = calendar.getByRole("grid");
    const label = ((await grid.getAttribute("aria-label")) ?? "").toLowerCase();
    if (label === `${MONTHS[month - 1]} ${year}`) break;
    await calendar.getByRole("button", { name: "Mes siguiente" }).click();
  }
  await calendar
    .getByRole("grid")
    .locator("td:not([data-outside])")
    .getByRole("button", { name: new RegExp(`(^|\\D)${date}(\\D|$)`) })
    .first()
    .click();
}

async function openAbsences(page: Page) {
  await page.goto(`/professionals/${created.professional}`);
  await page.getByRole("button", { name: "Editar profesional" }).click();
  const dialog = page.getByRole("dialog", { name: professionalName });
  await dialog.getByRole("tab", { name: "Ausencias" }).click();
  await expect(dialog.getByRole("switch", { name: "Todo el día" })).toBeChecked();
  return dialog;
}

test("ausencias por horas: solo las de su horario, y un domingo no deja elegir", async ({
  page,
}, testInfo) => {
  const problems = watch(page);
  await signInAs(page, MANAGER);

  for (const [size, viewport] of [
    ["1440", COMPUTER],
    ["390", PHONE],
  ] as const) {
    await page.setViewportSize(viewport);
    const dialog = await openAbsences(page);
    await pickDay(page, dialog, "Desde", ahead(2));
    await pickDay(page, dialog, "Hasta", ahead(2));
    await dialog.getByRole("switch", { name: "Todo el día" }).click();
    const start = dialog.getByRole("group", { name: "Desde" }).getByRole("combobox");
    await expect(start).toHaveValue(/9:00/);
    await expect(dialog.getByRole("button", { name: /^Solo la mañana/ })).toBeVisible();
    await start.click();
    const times = page.getByRole("listbox");
    await expect(times.getByRole("option").first()).toHaveText(/9:00/);
    // Her break and the night are not offered.
    await expect(times.getByRole("option", { name: /^1:00/ })).toHaveCount(0);
    await expect(times.getByRole("option", { name: /^8:00/ })).toHaveCount(0);
    await shot(page, testInfo, `ausencia-horas-${size}`);
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: /^Solo la mañana/ }).click();
    await shot(page, testInfo, `ausencia-horas-atajo-${size}`);

    await pickDay(page, dialog, "Desde", ahead(0));
    await expect(dialog.getByText(/El domingo no atiende/)).toBeVisible();
    const add = dialog.getByRole("button", { name: "Agregar ausencia" });
    await expect(add).toHaveAttribute("aria-disabled", "true");
    // The button fades to its unavailable look.
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await shot(page, testInfo, `ausencia-cerrado-${size}`);
    await dialog.getByRole("button", { name: "Usar todo el día" }).click();
    await expect(add).not.toHaveAttribute("aria-disabled", "true");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  }
  expect(problems).toEqual([]);
});

test("un día completo deja al profesional sin huecos ese día", async ({ page }, testInfo) => {
  await page.setViewportSize(COMPUTER);
  const problems = watch(page);
  const session = await signInAs(page, MANAGER);
  const day = ahead(3);
  const nextDay = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  const slots = async (on: string) =>
    (
      await json<{ data: unknown[] }>(
        await page.request.get(
          `${api(session)}/appointments/branches/${branchId}/availability?service_ids=${created.service}&professional_id=${created.professional}&from=${on}&to=${on}`,
        ),
      )
    ).data.length;
  expect(await slots(day)).toBeGreaterThan(0);

  const dialog = await openAbsences(page);
  await pickDay(page, dialog, "Desde", day);
  await dialog.getByLabel("Motivo (opcional)").fill("Vacaciones");
  await expect(dialog.getByText(/las citas que ya existen no se cancelan/i)).toBeVisible();
  await shot(page, testInfo, "ausencia-dia-1440");
  await dialog.getByRole("button", { name: "Agregar ausencia" }).click();
  await expect(dialog.getByRole("list", { name: "Ausencias registradas" })).toContainText(
    "todo el día",
  );
  expect(await slots(day)).toBe(0);
  // The absence ends with its own day: the next one, which she works, is still offered.
  expect(await slots(nextDay)).toBeGreaterThan(0);
  await shot(page, testInfo, "ausencia-registrada-1440");

  await dialog.getByRole("button", { name: "Cerrar" }).click();
  const record = page.getByRole("dialog", { name: professionalName });
  await expect(record.getByRole("region", { name: "Próximas ausencias" })).toContainText(
    "Vacaciones",
  );
  await settled(record);
  await shot(page, testInfo, "ficha-profesional-con-ausencia-1440");

  await page.setViewportSize(PHONE);
  const phone = await openAbsences(page);
  await shot(page, testInfo, "ausencia-dia-390");
  await expect(phone.getByRole("button", { name: "Agregar ausencia" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("un recurso: varios días se leen como una sola ausencia, y sin valores propios se dice", async ({
  page,
}, testInfo) => {
  await page.setViewportSize(COMPUTER);
  const problems = watch(page);
  await signInAs(page, MANAGER);
  await page.goto(`/resources/${created.resource}`);
  await page.getByRole("button", { name: "Editar recurso" }).click();
  const dialog = page.getByRole("dialog", { name: resourceName });
  await dialog.getByRole("tab", { name: "Ausencias" }).click();
  const first = ahead(1);
  const last = new Date(Date.parse(first) + 4 * 86_400_000).toISOString().slice(0, 10);
  await pickDay(page, dialog, "Desde", first);
  await pickDay(page, dialog, "Hasta", last);
  await expect(dialog.getByText(/No se podrá reservar en ese tiempo/)).toBeVisible();
  await dialog.getByRole("button", { name: "Agregar ausencia" }).click();
  await expect(dialog.getByRole("list", { name: "Ausencias registradas" })).toContainText("5 días");
  await settled(dialog);
  await shot(page, testInfo, "ausencia-recurso-varios-dias-1440");

  await page.goto("/services");
  await page.getByRole("button", { name: "Ver Corte clásico" }).click();
  const record = page.getByRole("dialog", { name: "Corte clásico" });
  await expect(record.getByRole("region", { name: `En ${BRANCH}` })).toBeVisible();
  await settled(record);
  await shot(page, testInfo, "ficha-servicio-sin-valores-propios-1440");
  expect(problems).toEqual([]);
});
