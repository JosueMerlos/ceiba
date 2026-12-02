import { expect, test } from "@playwright/test";
import { shot } from "./helpers";
import {
  DON_EFRAIN,
  PROFESSIONAL,
  RAMIRO,
  RECEPTION,
  appointmentCard,
  bookNewCustomer,
  bookingDialog,
  branchTimes,
  cancelIfPresent,
  chooseNewCustomer,
  freeTimes,
  nextWorkingDay,
  openAgenda,
  openAppointment,
  plainSpaces,
  secondSession,
  sidePanel,
  startBooking,
  uniquePhone,
} from "./agenda-helpers";

// The agenda against the real API. These flows WRITE: each uses its own customer and cancels its appointments.
const day = nextWorkingDay();

test.describe("agenda del staff", () => {
  test("recepción crea, mueve y cancela una cita, y queda la cadena de reprogramación", async ({
    page,
  }, testInfo) => {
    const stamp = Date.now();
    const customer = `e2e-cliente-${stamp}`;
    await openAgenda(page, RECEPTION, day);
    await expect(page.getByRole("group", { name: DON_EFRAIN })).toBeVisible();
    await expect(page.getByRole("group", { name: RAMIRO })).toBeVisible();

    try {
      await bookNewCustomer(page, {
        professional: DON_EFRAIN,
        service: "Corte clásico",
        customer,
        phone: uniquePhone(stamp),
      });
      await expect(
        page.getByText(new RegExp(`^Cita agendada: ${customer}, .+ con ${DON_EFRAIN}$`)),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Agendar otra" })).toBeVisible();
      await shot(page, testInfo, "20-agenda-cita-creada");

      await openAppointment(page, customer);
      const panel = sidePanel(page, customer);
      await panel.getByRole("button", { name: "Reprogramar" }).click();
      await panel
        .getByRole("button", { name: /\d:\d\d/ })
        .last()
        .click();
      await panel.getByRole("button", { name: "Mover cita" }).click();
      await expect(page.getByText("Cita movida. Queda por confirmar.")).toBeVisible();

      await openAppointment(page, customer);
      await expect(sidePanel(page, customer).getByText(/Reprogramada desde/)).toBeVisible();
      await shot(page, testInfo, "21-agenda-cita-movida");
    } finally {
      await cancelIfPresent(page, customer);
    }
    await expect(appointmentCard(page, customer)).toHaveCount(0);
  });

  test("si dos recepcionistas toman el mismo hueco, la segunda recibe el aviso y la agenda se actualiza", async ({
    page,
    browser,
  }) => {
    const stamp = Date.now();
    const winner = `e2e-gana-${stamp}`;
    const loser = `e2e-pierde-${stamp}`;
    await openAgenda(page, RECEPTION, day);
    // Far from the branch: the hours it is offered must still be the branch's.
    const other = await secondSession(browser, RECEPTION, day, "Europe/Madrid");

    try {
      const answer = other.page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith("/availability"),
      );
      // The second receptionist has the slot chosen before the first one confirms it.
      await startBooking(other.page, RAMIRO, "Afeitado clásico");
      const { data } = (await (await answer).json()) as { data: { starts_at: string }[] };
      const offered = branchTimes(
        data.map((slot) => slot.starts_at),
        day,
      );
      expect(offered.length).toBeGreaterThan(0);
      await expect
        .poll(async () => (await freeTimes(other.page).allTextContents()).map(plainSpaces))
        .toEqual(offered);
      await expect(
        bookingDialog(other.page).getByText(/^(Mañana|Tarde) · \d+ horas?$/),
      ).not.toHaveCount(0);
      const taken = (await freeTimes(other.page).first().textContent())!;
      await freeTimes(other.page).first().click();
      await chooseNewCustomer(other.page, loser, uniquePhone(stamp, 1));

      await bookNewCustomer(page, {
        professional: RAMIRO,
        service: "Afeitado clásico",
        customer: winner,
        phone: uniquePhone(stamp, 2),
      });

      const dialog = bookingDialog(other.page);
      await dialog.getByRole("button", { name: "Agendar cita" }).click();
      await expect(dialog.getByRole("alert")).toContainText(
        `El horario de las ${taken} ya no está disponible`,
      );
      // The hour is gone; the customer, the service and the professional stay.
      await expect(dialog.getByRole("radio", { name: taken, exact: true })).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: "Cambiar" })).toBeVisible();
      await expect(dialog.getByRole("checkbox", { name: "Afeitado clásico" })).toBeChecked();
      await expect(dialog.getByRole("radio", { name: RAMIRO })).toBeChecked();
      await expect(dialog.getByText("Falta: hora.")).toBeVisible();
      await other.page.keyboard.press("Escape");
      await expect(appointmentCard(other.page, winner)).toBeVisible();
      await expect(appointmentCard(other.page, loser)).toHaveCount(0);
    } finally {
      await other.context.close();
      await cancelIfPresent(page, winner);
    }
  });

  test("el profesional ve sus citas y solo actúa sobre ellas; con otra zona del navegador la hora no cambia", async ({
    page,
    browser,
  }) => {
    const stamp = Date.now();
    const customer = `e2e-propia-${stamp}`;
    const phone = uniquePhone(stamp, 3);
    await openAgenda(page, RECEPTION, day);
    const professional = {
      context: null as Awaited<ReturnType<typeof secondSession>>["context"] | null,
    };

    try {
      await bookNewCustomer(page, {
        professional: DON_EFRAIN,
        service: "Corte clásico",
        customer,
        phone,
      });
      const managuaCard = (await appointmentCard(page, customer).textContent()) ?? "";
      // Reception may read the customer: the detail shows the phone and the link to the file.
      await openAppointment(page, customer);
      const detail = sidePanel(page, customer);
      await expect(detail.getByText(`+505 ${phone.slice(0, 4)} ${phone.slice(4)}`)).toBeVisible();
      await expect(detail.getByRole("link", { name: "Ver ficha del cliente" })).toBeVisible();
      await page.keyboard.press("Escape");

      const session = await secondSession(browser, PROFESSIONAL, day, "Europe/Madrid");
      professional.context = session.context;
      const customerRequests: string[] = [];
      session.page.on("request", (request) => {
        if (/\/customers(\/|\?|$)/.test(new URL(request.url()).pathname)) {
          customerRequests.push(request.url());
        }
      });
      await expect(session.page.getByRole("group", { name: DON_EFRAIN })).toBeVisible();
      await expect(session.page.getByRole("group", { name: RAMIRO })).toHaveCount(0);
      await expect(session.page.getByRole("button", { name: "Nueva cita" })).toHaveCount(0);

      const card = appointmentCard(session.page, customer);
      await expect(card).toBeVisible();
      expect(await card.textContent()).toBe(managuaCard);

      await card.click();
      const panel = sidePanel(session.page, customer);
      await expect(panel.getByRole("button", { name: "Confirmar", exact: true })).toBeVisible();
      await expect(panel.getByRole("button", { name: "Reprogramar" })).toHaveCount(0);
      // The customer's phone and file are for those who may read the customer, not the professional.
      await expect(panel.getByText("Teléfono")).toHaveCount(0);
      await expect(panel.getByRole("link", { name: "Ver ficha del cliente" })).toHaveCount(0);
      expect(customerRequests, "el profesional no pide datos del cliente").toEqual([]);
      const more = panel.getByRole("button", { name: "Más acciones" });
      if (await more.count()) {
        await more.click();
        await expect(session.page.getByRole("menuitem", { name: "Cancelar cita" })).toHaveCount(0);
        await session.page.keyboard.press("Escape");
      }
    } finally {
      await professional.context?.close();
      await cancelIfPresent(page, customer);
    }
  });
});
