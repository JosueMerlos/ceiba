import { I18nextProvider } from "@ceiba/i18n";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../App";
import { createBookingI18n } from "../i18n";
import { page } from "../test/fixtures";
import { server } from "../test/server";
import { setWideScreen } from "../test/viewport";

const SLUG = "estetica-rosa";
const TOKEN = "tok_message_abcdefghijklmnopqrstuvwxyz0123456";
const NEW_TOKEN = "tok_moved_abcdefghijklmnopqrstuvwxyz012345678";
const API = `/api/public/v1/c/${SLUG}`;
const MANAGE = `${API}/manage/:token`;

// Thursday 10 Dec 2026, 10:15 a. m. to 12:30 p. m. in Managua; changeable until 6:15 a. m.
const appointment = {
  id: "appt-1",
  status: "scheduled",
  starts_at: "2026-12-10T16:15:00Z",
  ends_at: "2026-12-10T18:30:00Z",
  branch: {
    id: "branch-centro",
    name: "Sucursal Centro",
    address: "Plaza El Sol, módulo 6, Managua",
    phone_e164: "+50522701234",
    time_zone: "America/Managua",
  },
  professional: { id: "rosa", display_name: "Rosa Martínez" },
  services: [
    { id: "cut", name: "Corte de dama", duration_minutes: 45, price_minor: 50_000 },
    { id: "dye", name: "Tinte completo", duration_minutes: 90, price_minor: 105_000 },
  ],
  total: { amount_minor: 155_000, currency: "NIO" },
  cancellation_window_hours: 4,
  changeable_until: "2026-12-10T12:15:00Z",
  can_cancel: true,
  can_reschedule: true,
  reminders: {
    phone: "+505 •••• 2210",
    offsets_minutes: [1440, 120],
    channels: [{ channel: "whatsapp", enabled: true }],
  },
};
type Managed = Omit<typeof appointment, "reminders"> & {
  reminders: typeof appointment.reminders | null;
};

// Friday 11 Dec, 9:00 a. m. in Managua.
const AT_FRI_9 = "2026-12-11T15:00:00Z";

let calls: Array<{ method: string; path: string; body: unknown; key: string | null }>;

function serve(view: Partial<Managed> | "invalid" = {}) {
  calls = [];
  const record = async (request: Request) => {
    const text = await request.text();
    calls.push({
      method: request.method,
      path: new URL(request.url).pathname,
      body: text ? JSON.parse(text) : null,
      key: request.headers.get("Idempotency-Key"),
    });
  };
  server.use(
    http.get(`*${API}`, () => HttpResponse.json({ data: page })),
    http.get(`*${MANAGE}`, () =>
      view === "invalid"
        ? HttpResponse.json({ code: "public_link.invalid" }, { status: 404 })
        : HttpResponse.json({ data: { ...appointment, ...view } }),
    ),
    http.get(`*${MANAGE}/availability`, () =>
      HttpResponse.json({
        data: [
          { starts_at: AT_FRI_9, ends_at: AT_FRI_9, professional_id: "rosa", resource_id: null },
        ],
        meta: {},
      }),
    ),
    http.post(`*${MANAGE}/cancellation`, async ({ request }) => {
      await record(request);
      return HttpResponse.json({
        data: { ...appointment, ...(view as object), status: "cancelled", can_cancel: false },
      });
    }),
    http.delete(`*${MANAGE}/reminders/:channel`, async ({ request }) => {
      await record(request);
      return HttpResponse.json({
        data: { ...appointment.reminders, channels: [{ channel: "whatsapp", enabled: false }] },
      });
    }),
    http.put(`*${MANAGE}/reminders/:channel`, async ({ request }) => {
      await record(request);
      return HttpResponse.json({ data: appointment.reminders });
    }),
  );
}

async function open(token = TOKEN) {
  window.history.pushState({}, "", `/c/${SLUG}/manage/${token}`);
  const i18n = await createBookingI18n();
  render(
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>,
  );
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
// Times are written with non-breaking spaces so they never wrap; the test reads them as plain spaces.
const plain = (text: string | null) => (text ?? "").replace(/\s+/g, " ");
const textIs = (wanted: string) => (_: string, element: Element | null) =>
  plain(element?.textContent ?? null) === wanted;

beforeEach(() => {
  // Wednesday 9 Dec 2026, 2:40 p. m. in Managua; only the clock is faked, timers still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T20:40:00Z"));
  serve();
});
afterEach(() => vi.useRealTimers());

describe("Mi cita", () => {
  test("muestra la cita, hasta cuándo puede cambiarla y los dos botones", async () => {
    await open();

    expect(await screen.findByRole("heading", { name: "Jueves 10 de diciembre" })).toBeTruthy();
    expect(screen.getByText("Reservada")).toBeTruthy();
    expect(screen.getByText(textIs("10:15 a. m. – 12:30 p. m."))).toBeTruthy();
    expect(screen.getByText("Corte de dama · 45 min")).toBeTruthy();
    expect(screen.getByText("Rosa Martínez")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cómo llegar" })).toBeTruthy();
    expect(screen.getByText(textIs("C$1,550.00"))).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cambiar día u hora" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar la cita" })).toBeTruthy();
    expect(
      screen.getByText(
        textIs("Puede cambiarla o cancelarla aquí hasta 4 horas antes: jueves 10 a las 6:15 a. m."),
      ),
    ).toBeTruthy();
  });

  test("fuera de la ventana ofrece llamar o escribir, sin botones para cambiar", async () => {
    serve({ can_cancel: false, can_reschedule: false });
    await open();

    const note = await screen.findByRole("note");
    expect(within(note).getByText("Faltan menos de 4 horas para su cita.")).toBeTruthy();
    expect(
      within(note).getByRole("link", { name: "Llamar al 2270 1234" }).getAttribute("href"),
    ).toBe("tel:+50522701234");
    expect(within(note).getByRole("link", { name: "Escribir por WhatsApp" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar día u hora" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar la cita" })).toBeNull();
  });

  test("con la reserva pública apagada se puede cancelar pero no cambiar", async () => {
    serve({ can_reschedule: false });
    await open();

    expect(await screen.findByRole("button", { name: "Cancelar la cita" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar día u hora" })).toBeNull();
  });

  test("cancelar pide confirmación; «No, mantenerla» no cancela y «Sí» lo hace una vez", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar la cita" }));

    const sheet = await screen.findByRole("alertdialog", { name: "¿Cancelar su cita?" });
    expect(
      within(sheet).getByText(/Jueves 10 de diciembre, 10:15 a\. m\., con Rosa Martínez\./),
    ).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "No, mantenerla" }));
    expect(calls).toHaveLength(0);

    press("Cancelar la cita");
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Sí, cancelar la cita",
      }),
    );

    expect(await screen.findByRole("heading", { name: "Su cita fue cancelada" })).toBeTruthy();
    expect(screen.getByText("Este enlace ya no sirve para hacer cambios.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reservar otra cita" }).getAttribute("href")).toBe(
      `/c/${SLUG}`,
    );
    expect(calls.map(({ method, path }) => [method, path])).toEqual([
      ["POST", `${API}/manage/${TOKEN}/cancellation`],
    ]);
    expect(calls[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("reprogramar: elige día y hora, confirma y vuelve a la cita con el aviso y el enlace nuevo", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, async ({ request }) => {
        calls.push({
          method: "POST",
          path: new URL(request.url).pathname,
          body: await request.json(),
          key: request.headers.get("Idempotency-Key"),
        });
        return HttpResponse.json(
          {
            data: { ...appointment, starts_at: AT_FRI_9, ends_at: "2026-12-11T17:15:00Z" },
            manage_token: NEW_TOKEN,
          },
          { status: 201 },
        );
      }),
    );
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));

    expect(await screen.findByRole("heading", { name: "Elija la nueva hora" })).toBeTruthy();
    const footer = screen.getByTestId("manage-footer-status");
    expect(footer.getAttribute("aria-live")).toBe("polite");
    expect(within(footer).getByText("Elija un día y una hora")).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: /viernes 11 de diciembre/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: (name) => plain(name) === "9:00 a. m." }),
    );
    expect(plain(footer.textContent)).toContain("Nueva: vie 11 dic · 9:00 a. m. a 11:15 a. m.");
    press("Confirmar el cambio");

    expect(await screen.findByText(/Su cita cambió\./)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Viernes 11 de diciembre" })).toBeTruthy();
    expect(calls[0]).toMatchObject({
      path: `${API}/manage/${TOKEN}/reschedule`,
      body: { starts_at: AT_FRI_9, professional_id: "rosa" },
    });
    expect(window.location.pathname).toBe(`/c/${SLUG}/manage/${NEW_TOKEN}`);
  });

  test("reprogramar a una hora que se acaba de ocupar la quita y lo avisa", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json({ code: "appointments.slot_unavailable" }, { status: 409 }),
      ),
    );
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));
    fireEvent.click(await screen.findByRole("button", { name: /viernes 11 de diciembre/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: (name) => plain(name) === "9:00 a. m." }),
    );
    press("Confirmar el cambio");

    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: (name) => plain(name) === "9:00 a. m." }),
      ).toBeNull(),
    );
    expect(screen.getByRole("heading", { name: "Elija la nueva hora" })).toBeTruthy();
  });

  async function toNineOnFriday() {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));
    fireEvent.click(await screen.findByRole("button", { name: /viernes 11 de diciembre/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: (name) => plain(name) === "9:00 a. m." }),
    );
  }

  test("reprogramar con la reserva en línea cerrada dice eso, no que el enlace no sirve, y vuelve a la cita", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json({ code: "resource.not_found" }, { status: 404 }),
      ),
    );
    await toNineOnFriday();
    serve({ can_reschedule: false });
    press("Confirmar el cambio");

    expect(await screen.findByText("La reserva en línea no está disponible ahora")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Este enlace ya no es válido" })).toBeNull();
    press("Volver a mi cita");
    expect(await screen.findByRole("heading", { name: "Jueves 10 de diciembre" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar la cita" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar día u hora" })).toBeNull();
  });

  test("reprogramar en una organización recién suspendida dice que está cerrada, no que la hora no se puede", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json({ code: "appointments.organization_suspended" }, { status: 422 }),
      ),
    );
    await toNineOnFriday();
    press("Confirmar el cambio");

    expect(await screen.findByText("La reserva en línea no está disponible ahora")).toBeTruthy();
  });

  test("con la página de la empresa cerrada se cancela, sin ofrecer reservar otra", async () => {
    server.use(http.get(`*${API}`, () => new HttpResponse(null, { status: 404 })));
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar la cita" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Sí, cancelar la cita",
      }),
    );

    expect(await screen.findByRole("heading", { name: "Su cita fue cancelada" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Reservar otra cita" })).toBeNull();
  });

  test("si la página de la empresa falla por otra causa, el enlace para reservar sigue", async () => {
    server.use(http.get(`*${API}`, () => new HttpResponse(null, { status: 500 })));
    serve({ status: "cancelled", can_cancel: false });
    server.use(http.get(`*${API}`, () => new HttpResponse(null, { status: 500 })));
    await open();

    expect(await screen.findByRole("link", { name: "Reservar otra cita" })).toBeTruthy();
  });

  test("si la disponibilidad responde que la reserva en línea está cerrada, lo dice en vez de las horas", async () => {
    server.use(
      http.get(`*${MANAGE}/availability`, () =>
        HttpResponse.json({ code: "resource.not_found" }, { status: 404 }),
      ),
    );
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));

    expect(await screen.findByText("La reserva en línea no está disponible ahora")).toBeTruthy();
    expect(screen.queryByText(/No pudimos cargar las horas/)).toBeNull();
  });

  test("una hora que la reserva rechaza dice que elija otra, sin hablar de la ventana ni salir de reprogramar", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json({ code: "appointments.booking_invalid" }, { status: 422 }),
      ),
    );
    await toNineOnFriday();
    press("Confirmar el cambio");

    expect(await screen.findByText("Esa hora ya no se puede elegir.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Elija la nueva hora" })).toBeTruthy();
    expect(screen.queryByText(/Faltan menos de/)).toBeNull();
  });

  test("si la ventana se cerró al confirmar, vuelve a la cita con el aviso de llamar", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json({ code: "appointments.outside_window" }, { status: 422 }),
      ),
    );
    await toNineOnFriday();
    serve({ can_cancel: false, can_reschedule: false });
    press("Confirmar el cambio");

    expect(await screen.findByText("Faltan menos de 4 horas para su cita.")).toBeTruthy();
  });

  test("un enlace que no sirve ofrece llamar, escribir o reservar de nuevo", async () => {
    serve("invalid");
    await open();

    expect(
      await screen.findByRole("heading", { name: "Este enlace ya no es válido" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Llamar al 2270 1234" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Escribir por WhatsApp" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reservar una cita nueva" }).getAttribute("href")).toBe(
      `/c/${SLUG}`,
    );
  });

  test("recordatorios: dejar de recibirlos y volver a activarlos", async () => {
    await open();

    const section = await screen.findByRole("region", { name: "Recordatorios por WhatsApp" });
    expect(
      within(section).getByText("Activados para el +505 •••• 2210: un día antes y 2 horas antes."),
    ).toBeTruthy();
    fireEvent.click(within(section).getByRole("button", { name: "Dejar de recibirlos" }));
    expect(
      await within(section).findByText(
        "Listo: ya no le enviaremos recordatorios. Su cita sigue en pie.",
      ),
    ).toBeTruthy();

    fireEvent.click(within(section).getByRole("button", { name: "Volver a activar" }));
    expect(
      await within(section).findByRole("button", { name: "Dejar de recibirlos" }),
    ).toBeTruthy();
    expect(calls.map(({ method, path }) => [method, path])).toEqual([
      ["DELETE", `${API}/manage/${TOKEN}/reminders/whatsapp`],
      ["PUT", `${API}/manage/${TOKEN}/reminders/whatsapp`],
    ]);
  });

  test("con correo, también los recordatorios por correo, cada canal por su lado", async () => {
    serve({
      reminders: {
        ...appointment.reminders,
        channels: [
          { channel: "whatsapp", enabled: true },
          { channel: "email", enabled: false },
        ],
      },
    });
    await open();
    const email = await screen.findByRole("region", { name: "Recordatorios por correo" });
    expect(within(email).getByText("Desactivados.")).toBeTruthy();
    expect(within(email).getByRole("button", { name: "Volver a activar" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recordatorios por WhatsApp" })).toBeTruthy();
  });

  test("con el enlace de la respuesta de la reserva (sin recordatorios) no muestra la sección", async () => {
    serve({ reminders: null });
    await open();

    await screen.findByRole("heading", { name: "Jueves 10 de diciembre" });
    expect(screen.queryByRole("region", { name: /Recordatorios/ })).toBeNull();
  });

  describe("volver a la reserva de la empresa", () => {
    const headerLink = (name = "Estética Rosa") =>
      screen.findByRole("link", { name: `Ir a la reserva de ${name}` });
    // The page's own URL carries the link's token, so the way out must not send it as the referrer.
    const expectCleanWayOut = (link: HTMLElement) => {
      expect(link.getAttribute("href")).toBe(`/c/${SLUG}`);
      expect(link.getAttribute("rel")).toBe("noreferrer");
    };

    test("con la cita a la vista, desde la cabecera y con «Reservar otra cita»", async () => {
      await open();

      expectCleanWayOut(await headerLink());
      expectCleanWayOut(screen.getByRole("link", { name: "Reservar otra cita" }));
    });

    test("fuera de la ventana, desde la cabecera y con «Reservar otra cita»", async () => {
      serve({ can_cancel: false, can_reschedule: false });
      await open();

      expectCleanWayOut(await headerLink());
      expectCleanWayOut(screen.getByRole("link", { name: "Reservar otra cita" }));
    });

    test("al cambiar la hora, desde la cabecera; el botón atrás sigue volviendo a la cita", async () => {
      await open();
      fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));

      expectCleanWayOut(await headerLink());
      expect(screen.queryByRole("link", { name: "Reservar otra cita" })).toBeNull();
      press("Volver a mi cita");
      expect(await screen.findByRole("heading", { name: "Jueves 10 de diciembre" })).toBeTruthy();
    });

    test("con la cita cancelada, desde la cabecera y con el botón", async () => {
      serve({ status: "cancelled", can_cancel: false, can_reschedule: false });
      await open();

      expectCleanWayOut(await headerLink());
      expectCleanWayOut(screen.getByRole("link", { name: "Reservar otra cita" }));
    });

    test("con un enlace que no sirve, desde la cabecera y con el enlace", async () => {
      serve("invalid");
      await open();

      expectCleanWayOut(await headerLink());
      expectCleanWayOut(screen.getByRole("link", { name: "Reservar una cita nueva" }));
    });

    test("la cabecera nombra la empresa como su marca", async () => {
      const branding = { ...page.branding, brand_name: "Rosa Estudio" };
      server.use(http.get(`*${API}`, () => HttpResponse.json({ data: { ...page, branding } })));
      await open();

      expect((await headerLink("Rosa Estudio")).textContent).toBe("Rosa Estudio");
    });

    test("sin los datos de la empresa no hay enlace en la cabecera y la cita se ve igual", async () => {
      let answered = false;
      server.use(
        http.get(`*${API}`, () => {
          answered = true;
          return HttpResponse.json({ code: "resource.not_found" }, { status: 404 });
        }),
      );
      await open();

      expect(await screen.findByRole("heading", { name: "Jueves 10 de diciembre" })).toBeTruthy();
      await waitFor(() => expect(answered).toBe(true));
      expect(screen.queryByRole("link", { name: /^Ir a la reserva/ })).toBeNull();
      expect(screen.getByRole("link", { name: "Reservar otra cita" })).toBeTruthy();
    });
  });
});

describe("Mi cita en la computadora (1280 px)", () => {
  const card = (name = "Qué puede hacer") => screen.findByRole("complementary", { name });

  test("el detalle queda fuera de la tarjeta «Qué puede hacer», que lleva la hora límite, los dos botones y el contacto, sin región viva", async () => {
    setWideScreen(true);
    await open();

    expect(await screen.findByRole("heading", { name: "Jueves 10 de diciembre" })).toBeTruthy();
    const side = await card();
    expect(within(side).getByRole("button", { name: "Cambiar día u hora" })).toBeTruthy();
    expect(within(side).getByRole("button", { name: "Cancelar la cita" })).toBeTruthy();
    expect(
      within(side).getByText(
        textIs("Puede cambiarla o cancelarla aquí hasta 4 horas antes: jueves 10 a las 6:15 a. m."),
      ),
    ).toBeTruthy();
    expect(
      within(side).getByRole("link", { name: "Llamar al 2270 1234" }).getAttribute("href"),
    ).toBe("tel:+50522701234");
    expect(within(side).getByRole("link", { name: "Escribir por WhatsApp" })).toBeTruthy();
    expect(side.closest("[aria-live]")).toBeNull();
    expect(side.querySelector("[aria-live]")).toBeNull();

    // The detail, its four blocks and the reminders stay on the left.
    expect(within(side).queryByText("Corte de dama · 45 min")).toBeNull();
    expect(screen.getByText("Corte de dama · 45 min")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cómo llegar" })).toBeTruthy();
    expect(screen.getByText(textIs("C$1,550.00"))).toBeTruthy();
    expect(within(side).queryByRole("region", { name: "Recordatorios por WhatsApp" })).toBeNull();
    expect(screen.getByRole("region", { name: "Recordatorios por WhatsApp" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Reservar otra cita" })).toHaveLength(1);
  });

  test("pasada la hora límite, la tarjeta deja el aviso y el contacto, sin cambiar ni cancelar", async () => {
    setWideScreen(true);
    serve({ can_cancel: false, can_reschedule: false });
    await open();

    const side = await card();
    expect(
      within(within(side).getByRole("note")).getByText("Faltan menos de 4 horas para su cita."),
    ).toBeTruthy();
    expect(within(side).getByRole("link", { name: "Llamar al 2270 1234" })).toBeTruthy();
    expect(within(side).getByRole("link", { name: "Escribir por WhatsApp" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar día u hora" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar la cita" })).toBeNull();
  });

  test("cancelada, la tarjeta ofrece «Reservar otra cita»", async () => {
    setWideScreen(true);
    serve({ status: "cancelled", can_cancel: false, can_reschedule: false });
    await open();

    expect(await screen.findByRole("heading", { name: "Su cita fue cancelada" })).toBeTruthy();
    const side = await card();
    expect(
      within(side).getByRole("link", { name: "Reservar otra cita" }).getAttribute("href"),
    ).toBe(`/c/${SLUG}`);
    expect(screen.getAllByRole("link", { name: "Reservar otra cita" })).toHaveLength(1);
  });

  test("reprogramar usa la rejilla de la reserva y la tarjeta tacha la hora actual, muestra la nueva y confirma", async () => {
    server.use(
      http.post(`*${MANAGE}/reschedule`, () =>
        HttpResponse.json(
          {
            data: { ...appointment, starts_at: AT_FRI_9, ends_at: "2026-12-11T17:15:00Z" },
            manage_token: NEW_TOKEN,
          },
          { status: 201 },
        ),
      ),
    );
    setWideScreen(true);
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar día u hora" }));

    expect(await screen.findByRole("heading", { name: "Elija la nueva hora" })).toBeTruthy();
    const side = await card("Su cambio");
    const current = side.querySelector("s");
    expect(plain(current?.textContent ?? null)).toBe("jue 10 dic · 10:15 a. m. a 12:30 p. m.");
    // The week of the booking's grid, not the phone's strip.
    expect(screen.getByRole("button", { name: "Semana siguiente" })).toBeTruthy();
    const status = within(side).getByTestId("manage-footer-status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(within(status).getByText("Elija un día y una hora")).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: /viernes 11 de diciembre/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: (name) => plain(name) === "9:00 a. m." }),
    );
    expect(plain(status.textContent)).toContain("vie 11 dic · 9:00 a. m. a 11:15 a. m.");
    fireEvent.click(within(side).getByRole("button", { name: "Confirmar el cambio" }));

    expect(await screen.findByText(/Su cita cambió\./)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Viernes 11 de diciembre" })).toBeTruthy();
    expect(await card()).toBeTruthy();
  });
});
