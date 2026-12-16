import { I18nextProvider } from "@ceiba/i18n";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test } from "vitest";
import { createBookingI18n } from "../i18n";
import { closedPage, page } from "../test/fixtures";
import { server } from "../test/server";
import { setWideScreen } from "../test/viewport";
import { BookingApp } from "./booking-app";

const SLUG = "estetica-rosa";
// Wednesday 9 Dec 2026, 2:40 p. m. in Managua: the strip runs from the 9th to the 22nd.
const NOW = new Date("2026-12-09T20:40:00Z");
const API = `/api/public/v1/c/${SLUG}`;
// Thursday 10 Dec, 10:15 a. m. in Managua, and Thursday 17 Dec (next week), 9:00 a. m.
const AT_1015 = "2026-12-10T16:15:00Z";
const NEXT_WEEK = "2026-12-17T15:00:00Z";

let posted: number;

function serve({
  slots = [AT_1015],
  bookingPage = page,
  slowPage = false,
  slowPost = false,
}: { slots?: string[]; bookingPage?: typeof page; slowPage?: boolean; slowPost?: boolean } = {}) {
  posted = 0;
  server.use(
    http.get(`*${API}`, async () => {
      if (slowPage) await delay("infinite");
      return HttpResponse.json({ data: bookingPage });
    }),
    http.get(`*${API}/availability`, () =>
      HttpResponse.json({
        data: slots.map((starts_at) => ({
          starts_at,
          ends_at: new Date(Date.parse(starts_at) + 45 * 60_000).toISOString(),
          professional_id: "ana",
          resource_id: null,
        })),
        meta: {},
      }),
    ),
    http.post(`*${API}/appointments`, async () => {
      posted += 1;
      if (slowPost) await delay("infinite");
      return HttpResponse.json(
        {
          data: {
            id: "appt-1",
            starts_at: AT_1015,
            ends_at: "2026-12-10T17:00:00Z",
            branch: { id: "branch-centro", name: "Sucursal Centro", address: null },
            professional: { id: "ana", display_name: "Ana Gómez" },
            services: [
              { id: "cut", name: "Corte de dama", duration_minutes: 45, price_minor: 35_000 },
            ],
            total: { amount_minor: 35_000, currency: "NIO" },
          },
          manage_token: "tok_booking_abcdefghijklmnopqrstuvwxyz0123456",
        },
        { status: 201 },
      );
    }),
  );
}

async function renderBooking() {
  const i18n = await createBookingI18n();
  render(
    <I18nextProvider i18n={i18n}>
      <BookingApp slug={SLUG} now={NOW} />
    </I18nextProvider>,
  );
}

const card = () => screen.getByRole("complementary", { name: "Su cita" });
const action = () => screen.getByTestId("booking-footer-action");
const steps = () => screen.getByRole("navigation", { name: "Pasos de la reserva" });
const stepButton = (name: string) =>
  within(steps()).getByRole("button", { name: new RegExp(name) });
const liveRegions = () => document.querySelectorAll("[aria-live]");
const time = (label: string) => (name: string) => name.replace(/\s+/g, " ") === label;

async function toSchedule() {
  await renderBooking();
  fireEvent.click(await screen.findByRole("button", { name: /Corte de dama/ }));
  fireEvent.click(action());
  await screen.findByRole("heading", { name: "¿A qué hora?" });
  await waitFor(() => expect(screen.queryByText("Buscando horas libres…")).toBeNull());
}

async function toSlotChosen() {
  await toSchedule();
  fireEvent.click(screen.getByRole("button", { name: "Ver el jueves 10" }));
  fireEvent.click(await screen.findByRole("button", { name: time("10:15 a. m.") }));
}

async function toDetails() {
  await toSlotChosen();
  fireEvent.click(action());
  await screen.findByRole("heading", { name: "Sus datos" });
}

beforeEach(() => serve());

describe("la reserva en la computadora", () => {
  test("a 1280 px, la tarjeta «Su cita» lleva lo elegido y el botón; la barra inferior no existe", async () => {
    setWideScreen(true);
    await renderBooking();

    await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" });
    expect(within(card()).getByText("Aún no eligió servicios.")).toBeTruthy();
    expect(screen.queryByTestId("booking-footer")).toBeNull();
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: /Sucursal Centro/ })).toBeTruthy();
    expect(within(header).getByRole("button", { name: /2270 1234/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Corte de dama/ }));

    expect(within(card()).getByText("Corte de dama")).toBeTruthy();
    expect(within(card()).getAllByText(/350\.00/)).toHaveLength(2);
    expect(within(card()).getByText("Se paga en el local, después de la cita.")).toBeTruthy();
    expect(within(card()).getByTestId("booking-footer-action").textContent).toBe("Continuar");
    expect(action().getAttribute("aria-disabled")).toBe("false");
  });

  test("a 360 px, la barra inferior sigue y la tarjeta no existe", async () => {
    await renderBooking();
    await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" });

    expect(screen.getByTestId("booking-footer")).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Su cita" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Pasos de la reserva" })).toBeNull();
  });

  test.each([
    ["1280", true],
    ["360", false],
  ])("a %s px hay una sola región viva del resumen", async (_width, wide) => {
    setWideScreen(wide);
    await renderBooking();
    fireEvent.click(await screen.findByRole("button", { name: /Corte de dama/ }));

    expect(liveRegions()).toHaveLength(1);
    const owner = wide ? card() : screen.getByTestId("booking-footer");
    expect(owner.contains(liveRegions()[0]!)).toBe(true);
  });

  test("el indicador marca el paso actual, vuelve a uno cumplido y no avanza a uno pendiente", async () => {
    setWideScreen(true);
    await renderBooking();
    await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" });
    expect(stepButton("Servicios").getAttribute("aria-current")).toBe("step");
    expect(stepButton("Sus datos").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(stepButton("Sus datos"));
    expect(screen.getByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Corte de dama/ }));
    fireEvent.click(action());
    await screen.findByRole("heading", { name: "¿A qué hora?" });
    fireEvent.click(await screen.findByRole("button", { name: "Ver el jueves 10" }));
    fireEvent.click(await screen.findByRole("button", { name: time("10:15 a. m.") }));
    fireEvent.click(action());
    await screen.findByRole("heading", { name: "Sus datos" });
    expect(stepButton("Sus datos").getAttribute("aria-current")).toBe("step");

    fireEvent.click(stepButton("Servicios"));

    await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" });
    expect(stepButton("Servicios").getAttribute("aria-current")).toBe("step");
    expect(within(card()).getByText("Corte de dama")).toBeTruthy();
    // The browser's back button returns to the screen the visitor came from.
    act(() => window.history.back());
    await screen.findByRole("heading", { name: "Sus datos" });
  });

  test("tras volver con el indicador y elegir otra hora, el atrás del navegador no abre «Sus datos» con el intento anterior", async () => {
    serve({ slots: [AT_1015, "2026-12-10T16:30:00Z"] });
    setWideScreen(true);
    await toDetails();

    fireEvent.click(stepButton("Con quién y cuándo"));
    await screen.findByRole("heading", { name: "¿A qué hora?" });
    fireEvent.click(await screen.findByRole("button", { name: time("10:30 a. m.") }));
    act(() => window.history.back());

    // The form belongs to the time it was opened for: the new time needs «Continuar», which opens a new request.
    await waitFor(() =>
      expect(stepButton("Con quién y cuándo").getAttribute("aria-current")).toBe("step"),
    );
    expect(screen.queryByRole("heading", { name: "Sus datos" })).toBeNull();
  });

  test("la sucursal solo se cambia en el paso 1: después es información, como en el celular", async () => {
    setWideScreen(true);
    await renderBooking();
    expect(
      await screen.findByRole("button", { name: "Sucursal: Sucursal Centro. Cambiar sucursal" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Corte de dama/ }));
    fireEvent.click(action());
    await screen.findByRole("heading", { name: "¿A qué hora?" });

    expect(screen.queryByRole("button", { name: /Cambiar sucursal/ })).toBeNull();
    expect(within(screen.getByRole("banner")).getByText("Sucursal Centro")).toBeTruthy();
  });

  test("mientras se envía la reserva, el indicador no lleva a otro paso", async () => {
    serve({ slowPost: true });
    setWideScreen(true);
    await toDetails();
    fireEvent.change(screen.getByLabelText("Nombre y apellido"), {
      target: { value: "Ana López" },
    });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "88887777" } });
    fireEvent.click(action());
    await waitFor(() => expect(posted).toBe(1));

    expect(stepButton("Servicios").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(stepButton("Servicios"));
    expect(screen.getByRole("heading", { name: "Sus datos" })).toBeTruthy();
  });

  test("un lector de pantalla oye qué pasos están cumplidos", async () => {
    setWideScreen(true);
    await toSchedule();

    expect(within(steps()).getByRole("button", { name: /^Servicios.*completado$/ })).toBeTruthy();
    expect(within(steps()).getByRole("button", { name: "Con quién y cuándo" })).toBeTruthy();
  });

  test("en el paso 2 sin hora, «Sus datos» no se puede elegir aunque «Servicios» sí", async () => {
    setWideScreen(true);
    await toSchedule();

    expect(stepButton("Con quién y cuándo").getAttribute("aria-current")).toBe("step");
    expect(stepButton("Sus datos").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(stepButton("Sus datos"));
    expect(screen.queryByRole("heading", { name: "Sus datos" })).toBeNull();
    expect(stepButton("Servicios").getAttribute("aria-disabled")).not.toBe("true");
  });

  test("la semana en fila de siete pasa a la siguiente con las flechas y conserva la hora elegida al volver", async () => {
    setWideScreen(true);
    await toSlotChosen();
    expect(within(card()).getByText(/10:15/)).toBeTruthy();
    expect(screen.getByText("Esta semana · 9 al 15 dic")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "jueves 17 de diciembre" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));

    expect(screen.getByText("Próxima semana · 16 al 22 dic")).toBeTruthy();
    expect(screen.getByRole("button", { name: "jueves 17 de diciembre" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "jueves 10 de diciembre" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Semana siguiente" }).getAttribute("aria-disabled"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));

    const thursday = screen.getByRole("button", { name: "jueves 10 de diciembre" });
    expect(thursday.getAttribute("aria-pressed")).toBe("true");
    expect(within(card()).getByText(/10:15/)).toBeTruthy();
    expect(action().getAttribute("aria-disabled")).toBe("false");
  });

  test("«Ver el día» de la semana siguiente lleva la fila a esa semana con el día marcado", async () => {
    serve({ slots: [NEXT_WEEK] });
    setWideScreen(true);
    await toSchedule();

    fireEvent.click(screen.getByRole("button", { name: "Ver el jueves 17" }));

    const thursday = await screen.findByRole("button", { name: "jueves 17 de diciembre" });
    expect(thursday.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Próxima semana · 16 al 22 dic")).toBeTruthy();
  });

  test("en el paso 3 con el nombre vacío, la tarjeta dice qué falta y «Confirmar reserva» no reserva", async () => {
    setWideScreen(true);
    await toDetails();
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "8877 2210" } });

    expect(within(card()).getByText("Falta: su nombre")).toBeTruthy();
    expect(action().textContent).toBe("Confirmar reserva");
    fireEvent.click(action());
    await act(() => delay(50));
    expect(posted).toBe(0);
    expect(screen.getByRole("heading", { name: "Sus datos" })).toBeTruthy();
  });

  test("«Cita reservada» va en la columna centrada, sin tarjeta lateral", async () => {
    setWideScreen(true);
    await toDetails();
    fireEvent.change(screen.getByLabelText("Nombre y apellido"), {
      target: { value: "Mariela Castro" },
    });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "8877 2210" } });
    fireEvent.click(action());

    await screen.findByRole("heading", { name: "¡Listo, Mariela!" });
    expect(screen.getByTestId("booking-column")).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Su cita" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Pasos de la reserva" })).toBeNull();
  });

  test("con las reservas apagadas, la página va en la columna centrada", async () => {
    serve({ bookingPage: closedPage });
    setWideScreen(true);
    await renderBooking();
    await screen.findByRole("heading", { name: "Las reservas en línea no están disponibles" });
    expect(screen.getByTestId("booking-column")).toBeTruthy();
  });

  test("mientras carga, el esqueleto va en la columna centrada", async () => {
    serve({ slowPage: true });
    setWideScreen(true);
    await renderBooking();
    expect(screen.getByTestId("booking-column")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Cargando los servicios…");
  });

  test("al cruzar los 1024 px se conservan el paso, la hora y los datos, con una sola región viva", async () => {
    await toDetails();
    fireEvent.change(screen.getByLabelText("Nombre y apellido"), {
      target: { value: "Mariela Castro" },
    });

    setWideScreen(true);

    expect(screen.getByRole("heading", { name: "Sus datos" })).toBeTruthy();
    expect((screen.getByLabelText("Nombre y apellido") as HTMLInputElement).value).toBe(
      "Mariela Castro",
    );
    expect(within(card()).getByText(/10:15/)).toBeTruthy();
    expect(screen.queryByTestId("booking-footer")).toBeNull();
    expect(liveRegions()).toHaveLength(1);

    setWideScreen(false);

    expect((screen.getByLabelText("Nombre y apellido") as HTMLInputElement).value).toBe(
      "Mariela Castro",
    );
    expect(screen.getByTestId("booking-footer")).toBeTruthy();
    expect(liveRegions()).toHaveLength(1);
  });
});
