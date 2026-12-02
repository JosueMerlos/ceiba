import { expect, type Browser, type Page } from "@playwright/test";
import { signIn } from "./helpers";

export const RECEPTION = "recepcion@barberia-guegu.ceiba.test";
export const PROFESSIONAL = "profesional@barberia-guegu.ceiba.test";
export const DON_EFRAIN = "Don Efraín Blandón";
export const RAMIRO = "Ramiro Salinas";
const BRANCH_ZONE = "America/Managua";

/** The next Tuesday-to-Saturday in the branch's zone: the days both demo barbers work, never in the past. */
export function nextWorkingDay(from = new Date()) {
  const day = new Date(`${from.toLocaleDateString("en-CA", { timeZone: BRANCH_ZONE })}T12:00:00Z`);
  do day.setUTCDate(day.getUTCDate() + 1);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 1);
  return day.toISOString().slice(0, 10);
}

export const plainSpaces = (text: string) => text.replace(/\s/g, " ");

/** The instants that fall on a day of the branch, as its own clock reads them. */
export const branchTimes = (instants: string[], day: string) =>
  instants
    .map((instant) => new Date(instant))
    .filter((at) => at.toLocaleDateString("en-CA", { timeZone: BRANCH_ZONE }) === day)
    .map((at) => {
      const clock = at.toLocaleTimeString("en-US", {
        timeZone: BRANCH_ZONE,
        hour: "numeric",
        minute: "2-digit",
      });
      return plainSpaces(clock).replace("AM", "a. m.").replace("PM", "p. m.");
    });

export const uniquePhone = (stamp: number, offset = 0) => `8${String(stamp + offset).slice(-7)}`;

export const appointmentCard = (page: Page, customer: string) =>
  page.getByRole("button", { name: new RegExp(customer) });

export const sidePanel = (page: Page, name: string) => page.getByRole("complementary", { name });

/**
 * Opens an appointment's detail. The side panel floats over the agenda and may cover a late card, so whatever panel is
 * open is closed first, with its own button.
 */
export async function openAppointment(page: Page, customer: string) {
  const close = page.getByRole("button", { name: /^Cerrar (panel|detalle|próximas llegadas)$/ });
  if (await close.isVisible()) await close.click();
  await appointmentCard(page, customer).click();
}

export async function openAgenda(page: Page, email: string, day: string) {
  await signIn(page, email);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await page.goto(`/agenda?date=${day}`);
  await expect(page.getByRole("heading", { level: 1, name: /Agenda del/ })).toBeVisible();
}

export const bookingDialog = (page: Page) => page.getByRole("dialog", { name: "Nueva cita" });

export async function startBooking(page: Page, professional: string, service: string) {
  await page.getByRole("button", { name: "Nueva cita" }).click();
  const dialog = bookingDialog(page);
  await dialog.getByRole("radio", { name: professional }).click();
  await dialog.getByRole("checkbox", { name: service }).click();
  return dialog;
}

/** The free hours of the chosen day: the only radios whose name is just a time. */
export const freeTimes = (page: Page) =>
  bookingDialog(page).getByRole("radio", { name: /^\d{1,2}:\d\d\s[ap]\.\sm\.$/ });

export async function chooseCustomer(page: Page, name: string, phone: string) {
  const dialog = bookingDialog(page);
  await dialog.getByRole("searchbox", { name: "Buscar cliente por nombre o teléfono" }).fill(phone);
  await dialog.getByRole("button", { name: new RegExp(name) }).click();
  await expect(dialog.getByRole("button", { name: "Cambiar" })).toBeVisible();
}

export async function chooseNewCustomer(page: Page, name: string, phone: string) {
  const dialog = bookingDialog(page);
  await dialog.getByRole("button", { name: "Crear cliente nuevo" }).click();
  await dialog.getByLabel("Nombre completo").fill(name);
  await dialog.getByLabel("Teléfono", { exact: true }).fill(phone);
  await dialog.getByRole("button", { name: "Crear y usar en la cita" }).click();
  await expect(dialog.getByRole("button", { name: "Cambiar" })).toBeVisible();
}

export async function confirmBooking(page: Page) {
  await bookingDialog(page).getByRole("button", { name: "Agendar cita" }).click();
  await expect(bookingDialog(page)).toHaveCount(0);
}

export async function bookNewCustomer(
  page: Page,
  {
    professional,
    service,
    customer,
    phone,
  }: Record<"professional" | "service" | "customer" | "phone", string>,
) {
  await startBooking(page, professional, service);
  await freeTimes(page).first().click();
  await chooseNewCustomer(page, customer, phone);
  await confirmBooking(page);
  await expect(appointmentCard(page, customer)).toBeVisible();
}

export async function cancelAppointment(page: Page, customer: string) {
  await openAppointment(page, customer);
  const panel = sidePanel(page, customer);
  await panel.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: "Cancelar cita" }).click();
  await panel.getByRole("combobox", { name: "Motivo" }).click();
  await page.getByRole("option", { name: "Decisión del negocio" }).click();
  await panel.getByRole("button", { name: "Confirmar cancelación" }).click();
  await expect(appointmentCard(page, customer)).toHaveCount(0);
}

/** Best effort: a failed test must not leave an appointment occupying the slot of the next run. */
export async function cancelIfPresent(page: Page, customer: string) {
  // The time grid is a lazy chunk drawn after the column headers: counting cards before it would find none.
  await page
    .getByText(/\d{1,2}(:\d{2})?\sa\.\sm\./)
    .filter({ visible: true })
    .first()
    .waitFor();
  if (await appointmentCard(page, customer).count()) await cancelAppointment(page, customer);
}

export async function secondSession(
  browser: Browser,
  email: string,
  day: string,
  timezoneId?: string,
) {
  const context = await browser.newContext({
    locale: "es-NI",
    ...(timezoneId ? { timezoneId } : {}),
  });
  const page = await context.newPage();
  await openAgenda(page, email, day);
  return { context, page };
}
