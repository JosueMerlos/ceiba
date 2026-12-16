import { I18nextProvider } from "@ceiba/i18n";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, describe, expect, test } from "vitest";
import { createBookingI18n } from "../i18n";
import { closedPage, page } from "../test/fixtures";
import { server } from "../test/server";
import { BookingApp } from "./booking-app";

const SLUG = "estetica-rosa";
// Wednesday 9 Dec 2026, 2:40 p. m. in Managua.
const NOW = new Date("2026-12-09T20:40:00Z");
const API = `/api/public/v1/c/${SLUG}`;

// Thursday 10 Dec, 10:15 a. m. and 2:00 p. m. in Managua.
const AT_1015 = "2026-12-10T16:15:00Z";
const AT_1400 = "2026-12-10T20:00:00Z";
const slot = (starts_at: string, professional_id: string) => ({
  starts_at,
  ends_at: starts_at,
  professional_id,
  resource_id: null,
});

let posted: Array<{ body: Record<string, unknown>; key: string | null }>;
let asked: URLSearchParams[];

function serve({
  bookingPage = page,
  onBook,
}: { bookingPage?: typeof page; onBook?: () => Promise<Response> | Response } = {}) {
  posted = [];
  asked = [];
  server.use(
    http.get(`*${API}`, () => HttpResponse.json({ data: bookingPage })),
    http.get(`*${API}/availability`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(params);
      const who = params.get("professional_id");
      const slots =
        who === "any"
          ? [slot(AT_1015, "ana"), slot(AT_1400, "rosa")]
          : who === "rosa"
            ? [slot(AT_1400, "rosa")]
            : [];
      return HttpResponse.json({ data: slots, meta: {} });
    }),
    http.post(`*${API}/appointments`, async ({ request }) => {
      posted.push({
        body: (await request.json()) as Record<string, unknown>,
        key: request.headers.get("Idempotency-Key"),
      });
      if (onBook) return onBook();
      return HttpResponse.json(
        {
          data: {
            id: "appt-1",
            starts_at: AT_1015,
            ends_at: "2026-12-10T17:00:00Z",
            branch: {
              id: "branch-centro",
              name: "Sucursal Centro",
              address: "Plaza El Sol, módulo 6, Managua",
            },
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

const footerButton = () => screen.getByTestId("booking-footer-action");
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
// Times are written with non-breaking spaces so they never wrap; the test reads them as plain spaces.
const time = (label: string) => (name: string) => name.replace(/\s+/g, " ") === label;

async function toSchedule(...services: string[]) {
  await renderBooking();
  for (const name of services)
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
  fireEvent.click(footerButton());
  await screen.findByRole("heading", { name: "¿A qué hora?" });
  await waitFor(() => expect(screen.queryByText("Buscando horas libres…")).toBeNull());
}

async function toDetails() {
  await toSchedule("Corte de dama");
  press("Ver el jueves 10");
  fireEvent.click(await screen.findByRole("button", { name: time("10:15 a. m.") }));
  fireEvent.click(footerButton());
  await screen.findByRole("heading", { name: "Sus datos" });
  fireEvent.change(screen.getByLabelText("Nombre y apellido"), {
    target: { value: "Mariela Castro" },
  });
  fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "8877 2210" } });
}

beforeEach(() => serve());

describe("flujo de reserva", () => {
  test("con «Cualquiera» reserva el profesional concreto del hueco y la confirmación lo nombra", async () => {
    await toDetails();

    fireEvent.click(footerButton());

    expect(await screen.findByRole("heading", { name: "¡Listo, Mariela!" })).toBeTruthy();
    expect(posted).toHaveLength(1);
    expect(posted[0]!.body).toMatchObject({
      branch_id: "branch-centro",
      service_ids: ["cut"],
      professional_id: "ana",
      starts_at: AT_1015,
      customer: { full_name: "Mariela Castro", phone: "88772210" },
      reminders: { whatsapp: false, email: false },
    });
    expect(posted[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.getByText("Ana Gómez")).toBeTruthy();
    expect(screen.getByText(/al \+505 8877 2210, con un enlace/)).toBeTruthy();
  });

  test("un doble toque en «Confirmar reserva» envía una sola reserva y el botón dice «Reservando…»", async () => {
    serve({
      onBook: async () => {
        await delay(50);
        return HttpResponse.json({ code: "idempotency.request_in_progress" }, { status: 409 });
      },
    });
    await toDetails();

    fireEvent.click(footerButton());
    fireEvent.click(footerButton());

    expect(footerButton().textContent).toContain("Reservando…");
    expect(footerButton().getAttribute("aria-disabled")).toBe("true");
    await waitFor(() => expect(footerButton().textContent).toContain("Confirmar reserva"));
    expect(posted).toHaveLength(1);
  });

  test("si la hora se ocupó vuelve al paso 2 con el aviso, sin esa hora y con los datos guardados", async () => {
    serve({
      onBook: () => HttpResponse.json({ code: "appointments.slot_unavailable" }, { status: 409 }),
    });
    await toDetails();

    fireEvent.click(footerButton());

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Ese horario acaba de ocuparse.",
    );
    expect(screen.queryByRole("button", { name: time("10:15 a. m.") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: time("2:00 p. m.") }));
    fireEvent.click(footerButton());
    expect(((await screen.findByLabelText("Nombre y apellido")) as HTMLInputElement).value).toBe(
      "Mariela Castro",
    );
  });

  test("con demasiadas reservas seguidas pide esperar, ofrece WhatsApp y no deja confirmar", async () => {
    serve({ onBook: () => HttpResponse.json({ code: "rate_limit.exceeded" }, { status: 429 }) });
    await toDetails();

    fireEvent.click(footerButton());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Recibimos varias reservas seguidas");
    expect(
      within(alert).getByRole("link", { name: "Escribir por WhatsApp" }).getAttribute("href"),
    ).toBe("https://wa.me/50522701234");
    expect(footerButton().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(footerButton());
    expect(posted).toHaveLength(1);
  });

  test("tras el aviso de límite, volver al paso 2 y regresar deja confirmar otra vez", async () => {
    let calls = 0;
    serve({
      onBook: () =>
        ++calls === 1
          ? HttpResponse.json({ code: "rate_limit.exceeded" }, { status: 429 })
          : HttpResponse.json({ code: "appointments.slot_unavailable" }, { status: 409 }),
    });
    await toDetails();
    fireEvent.click(footerButton());
    await screen.findByRole("alert");

    press("Cambiar");
    await screen.findByRole("heading", { name: "¿A qué hora?" });
    fireEvent.click(footerButton());
    await screen.findByRole("heading", { name: "Sus datos" });

    expect(screen.queryByText(/Recibimos varias reservas seguidas/)).toBeNull();
    expect(footerButton().getAttribute("aria-disabled")).toBe("false");
  });

  test("las casillas de recordatorio empiezan sin marcar y la de correo aparece solo con un correo válido", async () => {
    await toDetails();
    const whatsapp = screen.getByRole("checkbox", {
      name: /Recordarme por WhatsApp/,
    }) as HTMLInputElement;

    expect(whatsapp.checked).toBe(false);
    expect(screen.queryByRole("checkbox", { name: /Recordarme por correo/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "mariela@" } });
    expect(screen.queryByRole("checkbox", { name: /Recordarme por correo/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "mariela@correo.com" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Recordarme por correo/ }));
    fireEvent.click(footerButton());

    await screen.findByRole("heading", { name: "¡Listo, Mariela!" });
    expect(posted[0]!.body).toMatchObject({
      customer: { email: "mariela@correo.com" },
      reminders: { whatsapp: false, email: true },
    });
    expect(screen.getByText(/y al correo registrado/)).toBeTruthy();
  });

  test("la cita reservada abre Mi cita con el enlace de la respuesta", async () => {
    await toDetails();

    fireEvent.click(footerButton());

    const link = await screen.findByRole("link", { name: "Ver o cambiar mi cita" });
    expect(link.getAttribute("href")).toBe(
      "/c/estetica-rosa/manage/tok_booking_abcdefghijklmnopqrstuvwxyz0123456",
    );
  });

  test("sin los datos completos dice qué falta y no envía", async () => {
    await toDetails();
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "8877" } });

    fireEvent.click(footerButton());

    expect(screen.getByText("Falta: su teléfono de 8 dígitos")).toBeTruthy();
    expect(posted).toHaveLength(0);
  });
});

describe("respuestas del servidor y navegación", () => {
  const problem = (
    status: number,
    code: string,
    errors: Array<{ field: string; code: string }> = [],
  ) => HttpResponse.json({ status, code, errors }, { status });

  test("si la reserva se apagó mientras llenaba los datos, ofrece comunicarse con el negocio", async () => {
    serve({ onBook: () => problem(404, "resource.not_found") });
    await toDetails();

    fireEvent.click(footerButton());

    expect(
      await screen.findByRole("heading", { name: "Las reservas en línea no están disponibles" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Revise su conexión/)).toBeNull();
  });

  test("si la hora ya pasó mientras llenaba los datos, vuelve a elegir hora con el aviso", async () => {
    serve({
      onBook: () =>
        problem(422, "appointments.booking_invalid", [{ field: "starts_at", code: "in_the_past" }]),
    });
    await toDetails();

    fireEvent.click(footerButton());

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Ese horario acaba de ocuparse.",
    );
    expect(screen.getByRole("heading", { name: "¿A qué hora?" })).toBeTruthy();
  });

  test("si el servidor rechaza solo el correo, dice que revise el correo", async () => {
    serve({
      onBook: () =>
        problem(422, "appointments.booking_invalid", [
          { field: "customer.email", code: "invalid" },
        ]),
    });
    await toDetails();
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "mariela@correo.com" } });

    fireEvent.click(footerButton());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No pudimos reservar con esos datos. Revise su correo.",
    );
  });

  test("un correo o un teléfono que el servidor rechazaría no se envían", async () => {
    await toDetails();
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "maría@correo.com" } });
    fireEvent.click(footerButton());
    expect(screen.getByText("Falta: un correo válido")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "0000 0000" } });
    fireEvent.click(footerButton());
    expect(screen.getByText("Falta: su teléfono de 8 dígitos")).toBeTruthy();
    expect(posted).toHaveLength(0);
  });

  test("tras un conflicto, «adelante» en el navegador no deja un paso 3 sin hora", async () => {
    serve({
      onBook: () => HttpResponse.json({ code: "appointments.slot_unavailable" }, { status: 409 }),
    });
    await toDetails();
    fireEvent.click(footerButton());
    await screen.findByRole("heading", { name: "¿A qué hora?" });

    // What the browser's forward button delivers: the entry of step 3, whose slot was just lost.
    window.dispatchEvent(new PopStateEvent("popstate", { state: { bookingStep: 3 } }));

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sus datos" })).toBeNull());
    expect(screen.getByRole("heading", { name: "¿A qué hora?" })).toBeTruthy();
  });

  test("un móvil válido de cualquier prefijo nicaragüense se envía: el servidor es el que decide", async () => {
    await toDetails();
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "6355 1234" } });

    fireEvent.click(footerButton());

    await screen.findByRole("heading", { name: "¡Listo, Mariela!" });
    expect(posted[0]!.body).toMatchObject({ customer: { phone: "63551234" } });
  });

  test("tras un conflicto y «adelante», tocar una hora no abre el formulario sin pasar por «Continuar»", async () => {
    serve({
      onBook: () => HttpResponse.json({ code: "appointments.slot_unavailable" }, { status: 409 }),
    });
    await toDetails();
    fireEvent.click(footerButton());
    await screen.findByRole("heading", { name: "¿A qué hora?" });
    window.dispatchEvent(new PopStateEvent("popstate", { state: { bookingStep: 3 } }));

    fireEvent.click(await screen.findByRole("button", { name: time("2:00 p. m.") }));

    expect(screen.getByRole("heading", { name: "¿A qué hora?" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Sus datos" })).toBeNull();
  });

  test("sin crypto.randomUUID (navegadores viejos) llega igual al paso 3 con una clave UUID", async () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      await toDetails();
      fireEvent.click(footerButton());
      await screen.findByRole("heading", { name: "¡Listo, Mariela!" });
      expect(posted[0]!.key).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });

  test("el «hoy» de los horarios es el de la zona de la sucursal elegida", async () => {
    // At NOW it is still the 9th in Managua but already the 10th in Auckland.
    const far = { ...page.branches[1]!, time_zone: "Pacific/Auckland" };
    serve({ bookingPage: { ...page, branches: [page.branches[0]!, far] } });
    await renderBooking();
    fireEvent.click(await screen.findByRole("button", { name: /^Sucursal: / }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: new RegExp(far.name) }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Corte de dama/ }));
    fireEvent.click(footerButton());
    await screen.findByRole("heading", { name: "¿A qué hora?" });

    await waitFor(() => expect(asked.at(-1)?.get("branch_id")).toBe(far.id));
    expect(asked.at(-1)?.get("from")).toBe("2026-12-10");
  });

  test("con 5 servicios elegidos no deja sumar un sexto y lo dice", async () => {
    const extra = Array.from({ length: 3 }, (_, index) => ({
      ...page.services[0]!,
      id: `extra-${index}`,
      name: `Extra ${index + 1}`,
    }));
    serve({ bookingPage: { ...page, services: [...page.services, ...extra] } });
    await renderBooking();
    for (const name of ["Corte de dama", "Tinte completo", "Extra 1", "Extra 2", "Extra 3"])
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));

    const sixth = screen.getByRole("button", { name: /Manicure/ }) as HTMLButtonElement;
    expect(sixth.disabled).toBe(true);
    expect(screen.getByText("Puede elegir hasta 5 servicios por cita.")).toBeTruthy();
  });
});

describe("estados", () => {
  test("mientras carga muestra un esqueleto, nunca una pantalla en blanco", async () => {
    server.use(
      http.get(`*${API}`, async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    await renderBooking();

    expect(screen.getByRole("status").textContent).toBe("Cargando los servicios…");
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
  });

  test("con las reservas apagadas ofrece llamar y escribir por WhatsApp al negocio", async () => {
    serve({ bookingPage: closedPage });
    await renderBooking();

    expect(
      await screen.findByRole("heading", { name: "Las reservas en línea no están disponibles" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Llamar al 2270 1234" }).getAttribute("href")).toBe(
      "tel:+50522701234",
    );
    expect(screen.getByRole("link", { name: "Escribir por WhatsApp" }).getAttribute("href")).toBe(
      "https://wa.me/50522701234",
    );
  });

  test("con la reserva encendida pero sin servicios reservables muestra cómo comunicarse", async () => {
    serve({ bookingPage: { ...page, services: [], professionals: [] } });
    await renderBooking();

    expect(
      await screen.findByRole("heading", { name: "Las reservas en línea no están disponibles" }),
    ).toBeTruthy();
  });

  test("dos servicios que nadie hace juntos: lo dice y ofrece cambiar los servicios", async () => {
    await renderBooking();
    fireEvent.click(await screen.findByRole("button", { name: /Tinte completo/ }));
    fireEvent.click(screen.getByRole("button", { name: /Manicure semipermanente/ }));
    fireEvent.click(footerButton());

    expect(
      await screen.findByText("Nadie de la sucursal hace todos estos servicios en una misma cita."),
    ).toBeTruthy();
    press("Cambiar los servicios");
    expect(await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeTruthy();
  });

  test("un día sin horas ofrece la siguiente libre y, con un profesional elegido, ver a cualquiera", async () => {
    await toSchedule("Corte de dama");

    expect(screen.getByText("No quedan horas libres el miércoles 9.")).toBeTruthy();
    expect(
      screen.getByText("La siguiente hora libre es el jueves 10 a las 10:15 a. m."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Rosa/ }));
    expect(await screen.findByText("Rosa no tiene horas libres el miércoles 9.")).toBeTruthy();
    press("Ver horas con cualquier profesional");
    expect(
      (await screen.findByRole("button", { name: /Cualquiera/ })).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

describe("hojas inferiores", () => {
  const sheet = () => screen.getByRole("dialog");

  test("contacto: llamar y WhatsApp a la sucursal, sin inyectar estilos en la página", async () => {
    await renderBooking();
    const styles = document.head.querySelectorAll("style").length;

    fireEvent.click(
      await screen.findByRole("button", { name: "Llamar o escribir a Estética Rosa" }),
    );

    expect(
      within(sheet()).getByRole("heading", { name: "Comuníquese con Estética Rosa" }),
    ).toBeTruthy();
    expect(
      within(sheet())
        .getByRole("link", { name: /Llamar al 2270 1234/ })
        .getAttribute("href"),
    ).toBe("tel:+50522701234");
    expect(
      within(sheet())
        .getByRole("link", { name: /WhatsApp 2270 1234/ })
        .getAttribute("href"),
    ).toBe("https://wa.me/50522701234");
    expect(document.head.querySelectorAll("style").length).toBe(styles);
    fireEvent.click(within(sheet()).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("sucursal: elegir otra cambia la del encabezado y cierra la hoja", async () => {
    await renderBooking();

    fireEvent.click(
      await screen.findByRole("button", { name: "Sucursal: Sucursal Centro. Cambiar sucursal" }),
    );
    fireEvent.click(within(sheet()).getByRole("button", { name: /Sucursal Altamira/ }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Sucursal: Sucursal Altamira. Cambiar sucursal" }),
    ).toBeTruthy();
  });

  test("con una sola sucursal la muestra sin ofrecer cambiarla", async () => {
    serve({ bookingPage: { ...page, branches: [page.branches[0]!] } });
    await renderBooking();

    expect(await screen.findByText("Sucursal Centro")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cambiar sucursal/ })).toBeNull();
    expect(screen.queryByText("Cambiar")).toBeNull();
  });

  test("aviso de privacidad: se abre desde el paso 3 y «Entendido» lo cierra", async () => {
    await toDetails();

    press("aviso de privacidad");

    expect(within(sheet()).getByText(/Ley 787/)).toBeTruthy();
    fireEvent.click(within(sheet()).getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
