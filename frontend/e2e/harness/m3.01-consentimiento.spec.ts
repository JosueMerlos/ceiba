import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { uniquePhone } from "../tests/agenda-helpers";
import { brandSession, horizontalOverflow, shot, signIn } from "../tests/helpers";

// UI QA smoke for reminders consent on the customer page: a brand-new customer shows "Completar la ficha" and no
// reminders; registering WhatsApp lists it with its date and turns the chip on; withdrawing it asks first and leaves the
// customer without reminders again. The customer is created through the API and deleted in `afterAll`.
const MANAGER = "empresa@barberia-guegu.ceiba.test";
const BRANCH_NAME = "Sucursal Centro";
const CUSTOMER = `qa-m301-${Date.now()}`;
const PHONE = uniquePhone(Date.now());

type BranchRow = { id: string; name: string };
type CustomerRow = { id: string };

let session: { organizationId: string; companyId: string; csrf: string };
let page: Page;
let branchId = "";
let customerId = "";

const api = () => `/api/v1/organizations/${session.organizationId}/companies/${session.companyId}`;

async function json<T>(response: APIResponse): Promise<T> {
  return (await response.json()) as T;
}

/** Console errors and failed requests of one test; asserted at the end. */
function watch(target: Page) {
  const problems: string[] = [];
  target.on("console", (message) => {
    if (message.type() === "error") problems.push(`console: ${message.text()}`);
  });
  target.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  target.on("response", (response) => {
    if (response.status() >= 400)
      problems.push(`http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
  return problems;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({
    locale: "es-NI",
    timezoneId: "America/Managua",
    viewport: { width: 1280, height: 900 },
  });
  page = await context.newPage();
  await signIn(page, MANAGER);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  session = await brandSession(page);

  const branches = await json<{ data: BranchRow[] }>(await page.request.get(`${api()}/branches`));
  const branch = branches.data.find((row) => row.name === BRANCH_NAME);
  if (!branch) throw new Error(`no ${BRANCH_NAME} in the demo company`);
  branchId = branch.id;

  const created = await page.request.post(`${api()}/branches/${branchId}/customers`, {
    headers: { "X-CSRF-Token": session.csrf, "Idempotency-Key": crypto.randomUUID() },
    data: { full_name: CUSTOMER, phone_e164: PHONE },
  });
  const customer = await json<{ data: CustomerRow }>(created);
  expect(created.status(), JSON.stringify(customer)).toBe(201);
  customerId = customer.data.id;
});

test.afterAll(async () => {
  if (!customerId) return;
  const deleted = await page.request.delete(
    `${api()}/branches/${branchId}/customers/${customerId}`,
    {
      headers: { "X-CSRF-Token": session.csrf },
    },
  );
  expect(deleted.ok(), `borrar el cliente → ${deleted.status()}`).toBe(true);
});

test("la ficha nueva registra y retira el consentimiento de WhatsApp", async () => {
  const testInfo = test.info();
  const problems = watch(page);
  await page.goto(`/customers/${customerId}`);
  await expect(page.getByRole("heading", { name: CUSTOMER })).toBeVisible();

  const reminders = page.getByRole("region", { name: "Recordatorios" });
  const steps = page.getByRole("region", { name: "Completar la ficha" });
  await expect(
    reminders.getByText("No recibe recordatorios hasta que acepte recibirlos."),
  ).toBeVisible();
  await expect(page.getByText("Sin recordatorios", { exact: true })).toBeVisible();
  await expect(steps).toBeVisible();
  await expect(reminders.getByRole("button", { name: "Aceptó por correo" })).toBeDisabled();
  await shot(page, testInfo, "01-ficha-nueva-sin-recordatorios");

  await reminders.getByRole("button", { name: "Aceptó por WhatsApp" }).click();
  await expect(page.getByText("Recordatorios por WhatsApp registrados")).toBeVisible();
  await expect(reminders.getByText(/^Aceptó el /)).toBeVisible();
  await expect(page.getByText("WhatsApp: acepta recordatorios", { exact: true })).toBeVisible();
  await shot(page, testInfo, "02-whatsapp-registrado");

  await page.setViewportSize({ width: 360, height: 800 });
  expect(await horizontalOverflow(page)).toBe(0);
  await shot(page, testInfo, "03-whatsapp-registrado-360");
  await page.setViewportSize({ width: 1280, height: 900 });

  await reminders.getByRole("button", { name: "Retirar el consentimiento de WhatsApp" }).click();
  const dialog = page.getByRole("alertdialog", { name: "¿Retirar el consentimiento de WhatsApp?" });
  await expect(dialog).toBeVisible();
  await shot(page, testInfo, "04-retirar-confirmacion");
  await dialog.getByRole("button", { name: "Retirar" }).click();
  await expect(page.getByText("Consentimiento de WhatsApp retirado")).toBeVisible();
  await expect(page.getByText("Sin recordatorios", { exact: true })).toBeVisible();
  await shot(page, testInfo, "05-retirado");

  expect(problems).toEqual([]);
});
