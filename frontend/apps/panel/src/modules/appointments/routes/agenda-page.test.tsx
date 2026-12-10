import { focusManager } from "@tanstack/react-query";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  PROFESSIONAL_PERMISSIONS,
  RECEPTION_PERMISSIONS,
  agendaAppointment,
  agendaBackend,
} from "../../../test/agenda-backend";
import { page } from "../../../test/catalog-backend";
import { branch, ids, meFixture, problem, timeOff } from "../../../test/fixtures";
import { pickDate } from "../../../test/date-time-fields";
import { renderApp } from "../../../test/render-app";
import { server, signedInBackend } from "../../../test/server";
import { todayInZone } from "../lib/agenda-time";

const DAY = "2026-11-18";
const route = `/agenda?date=${DAY}`;
const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const norte = branch(ids.branchA2, ids.companyA, "Sucursal Norte");

const asReception = () =>
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: RECEPTION_PERMISSIONS }),
    branches: [centro],
  });

const asProfessional = () =>
  signedInBackend({
    me: meFixture({ role: "professional", permissions: PROFESSIONAL_PERMISSIONS }),
    branches: [centro],
  });

const column = (name: string) => screen.findByRole("group", { name });

afterEach(() => focusManager.setFocused(undefined));

describe("Agenda: recepción", () => {
  it("muestra el día por profesional con la cita en la hora de la sucursal", async () => {
    asReception();
    const backend = agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Agenda del miércoles 18 de noviembre/,
      }),
    ).toBeTruthy();
    expect(await column("Rosa Martínez")).toBeTruthy();
    expect(await column("Luis Pérez")).toBeTruthy();
    const card = await screen.findByRole("button", { name: /Ana Ruiz/ });
    expect(card.textContent).toContain("Corte de dama");
    expect(card.textContent).toContain("9:00");
    expect(card.textContent).toContain("Confirmada");
    expect(backend.appointmentQueries[0]?.get("from")).toBe(DAY);
    expect(backend.appointmentQueries[0]?.get("to")).toBe(DAY);
  });

  it("sin permiso para ver el nombre muestra el texto de respaldo y nunca el id del cliente", async () => {
    asReception();
    agendaBackend({
      appointments: [agendaAppointment({ customer_name: null, customer_id: "c-secreto" })],
    });
    await renderApp({ route });

    const card = await screen.findByRole("button", { name: /Cliente/ });
    expect(card.textContent).toContain("Cliente");
    expect(document.body.textContent).not.toContain("c-secreto");
  });

  it("no dibuja las citas canceladas ni reprogramadas", async () => {
    asReception();
    agendaBackend({
      appointments: [
        agendaAppointment({ id: "viva", customer_name: "Ana Ruiz" }),
        agendaAppointment({ id: "x", customer_name: "Eva Cancelada", status: "cancelled" }),
        agendaAppointment({ id: "y", customer_name: "Raúl Movido", status: "rescheduled" }),
      ],
    });
    await renderApp({ route });

    await screen.findByRole("button", { name: /Ana Ruiz/ });
    expect(screen.queryByRole("button", { name: /Eva Cancelada/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Raúl Movido/ })).toBeNull();
  });

  it("resume las citas del día y cuántas faltan por confirmar", async () => {
    asReception();
    agendaBackend({
      appointments: [
        agendaAppointment({ id: "a", status: "scheduled" }),
        agendaAppointment({ id: "b", professional_id: "p2" }),
        agendaAppointment({ id: "c", status: "cancelled" }),
      ],
    });
    await renderApp({ route });

    expect(await screen.findByText("2 citas · 1 por confirmar · 0 no asistieron")).toBeTruthy();
  });

  it("un servicio archivado conserva su nombre y uno desconocido usa el texto de respaldo", async () => {
    asReception();
    agendaBackend({
      archivedServices: [{ id: "viejo", name: "Tinte antiguo" }],
      appointments: [
        agendaAppointment({
          id: "a",
          services: [
            {
              service_id: "viejo",
              position: 0,
              duration_minutes: 45,
              price_minor: 1,
              currency: "NIO",
            },
          ],
        }),
        agendaAppointment({
          id: "b",
          professional_id: "p2",
          customer_name: "Luz Mora",
          services: [
            {
              service_id: "nadie",
              position: 0,
              duration_minutes: 45,
              price_minor: 1,
              currency: "NIO",
            },
          ],
        }),
      ],
    });
    await renderApp({ route });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Ana Ruiz/ }).textContent).toContain(
        "Tinte antiguo",
      ),
    );
    expect(screen.getByRole("button", { name: /Luz Mora/ }).textContent).toContain("Servicio");
  });

  it("sombrea lo cerrado cuando llegan los horarios, sin bloquear la primera pintura", async () => {
    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });

    await screen.findByRole("button", { name: /Ana Ruiz/ });
    // The demo backend gives nobody hours of their own, so both columns end up closed.
    await waitFor(() => expect(document.querySelector(".agenda-block")).not.toBeNull());
  });

  it("el sábado con la sucursal cerrada es una sola banda por profesional, sin huecos", async () => {
    asReception();
    const saturdayHours = (id: string) => [
      { id, weekday: 6, starts_at_local: "08:00", ends_at_local: "18:00" },
    ];
    agendaBackend({
      appointments: [],
      branchSchedule: [],
      professionalSchedules: { p1: saturdayHours("a"), p2: saturdayHours("b") },
    });
    await renderApp({ route: "/agenda?date=2026-11-21" });

    const bands = await waitFor(() => {
      const found = [...document.querySelectorAll<HTMLElement>(".agenda-band[data-kind=closed]")];
      expect(found).toHaveLength(2);
      return found;
    });
    for (const band of bands) {
      expect(band.textContent).toBe("Sucursal cerrada");
      expect(band.getAttribute("title")).toBe("Sucursal cerrada");
      expect(band.dataset.reason).toBe("branch");
      // A named note: a generic div would not carry the name to a screen reader.
      expect(band.getAttribute("role")).toBe("note");
      expect(band.getAttribute("aria-label")).toBe("Sucursal cerrada, no se puede agendar");
    }
    expect(document.querySelector(".agenda-band[data-reason=owner]")).toBeNull();
  });

  it("sin el horario de la sucursal dibuja igual las ausencias, aunque no sepa qué está cerrado", async () => {
    asReception();
    agendaBackend({
      appointments: [agendaAppointment()],
      professionalSchedules: {
        p1: [{ id: "a", weekday: 3, starts_at_local: "08:00", ends_at_local: "18:00" }],
      },
    });
    server.use(
      http.get("*/branches/:branchId/schedule", () =>
        HttpResponse.json(problem(500, "internal.error"), { status: 500 }),
      ),
      http.get("*/professionals/p1/time_offs", () =>
        HttpResponse.json(
          page([
            timeOff(
              "t1",
              { professionalId: "p1" },
              // Inside the hours drawn, which without any opening are only the appointment's.
              "2026-11-18T15:30:00.000Z",
              "2026-11-18T16:00:00.000Z",
              "Cita médica",
            ),
          ]),
        ),
      ),
    );
    await renderApp({ route });

    await waitFor(() =>
      expect(document.querySelector(".agenda-band[data-kind=absence]")).not.toBeNull(),
    );
  });

  it("cambia de día y pide el rango nuevo", async () => {
    asReception();
    const backend = agendaBackend();
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Día siguiente" }));

    await screen.findByRole("heading", { level: 1, name: /jueves 19 de noviembre/ });
    await waitFor(() => expect(backend.appointmentQueries.at(-1)?.get("from")).toBe("2026-11-19"));
  });

  it("la vista por recurso agrupa por recurso y reúne lo que no usa ninguno", async () => {
    asReception();
    agendaBackend({
      appointments: [
        agendaAppointment({ id: "a", resource_id: "r1" }),
        agendaAppointment({ id: "b", resource_id: null, customer_name: "Luz Mora" }),
      ],
    });
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Recursos" }));

    expect(await column("Sillón 1")).toBeTruthy();
    expect(await column("Sin recurso")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Rosa Martínez" })).toBeNull();
    // A 45-minute card has no room for its third line: whoever attends still reaches screen readers.
    expect(
      await screen.findByRole("button", {
        name: /^Ana Ruiz, Corte de dama, 9:00\sa\.\sm\. a 9:45\sa\.\sm\., con Rosa Martínez, Confirmada$/,
      }),
    ).toBeTruthy();
  });

  it("la semana pide de lunes a domingo para un profesional", async () => {
    asReception();
    const backend = agendaBackend();
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Semana" }));

    await screen.findByRole("heading", { level: 1, name: /semana del 16 de noviembre/ });
    await waitFor(() => {
      const query = backend.appointmentQueries.at(-1);
      expect([query?.get("from"), query?.get("to"), query?.get("professional_id")]).toEqual([
        "2026-11-16",
        "2026-11-22",
        "p1",
      ]);
    });
  });

  it("la semana solo carga los horarios del profesional elegido", async () => {
    asReception();
    const backend = agendaBackend();
    await renderApp({ route: `${route}&view=week` });

    await waitFor(() => expect(backend.scheduleOwners).toContain("p1"));
    expect(backend.scheduleOwners).not.toContain("p2");
  });

  it("la semana sin profesionales asignados lo explica en vez de quedarse cargando", async () => {
    asReception();
    agendaBackend({ professionals: [] });
    await renderApp({ route: `${route}&view=week` });

    expect(await screen.findByText("No hay profesionales asignados a esta sucursal.")).toBeTruthy();
  });

  it("una fecha imposible en la URL abre el día de hoy", async () => {
    asReception();
    const backend = agendaBackend();
    await renderApp({ route: "/agenda?date=2026-13-45" });

    await screen.findByRole("heading", { level: 1, name: /Agenda del/ });
    await waitFor(() =>
      expect(backend.appointmentQueries[0]?.get("from")).toBe(todayInZone("America/Managua")),
    );
  });

  it("se refresca cada 30 s y al volver a enfocar la ventana", async () => {
    asReception();
    const backend = agendaBackend();
    const { app } = await renderApp({ route });
    await column("Rosa Martínez");

    const query = app.queryClient
      .getQueryCache()
      .getAll()
      .find((item) => item.queryKey[0] === "agenda" && item.queryKey[1] === "appointments");
    expect(query?.observers[0]?.options.refetchInterval).toBe(30_000);

    const before = backend.appointmentQueries.length;
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(backend.appointmentQueries.length).toBeGreaterThan(before));
  });

  it("el panel de próximas llegadas lista quién llega en la próxima hora", async () => {
    asReception();
    const soon = new Date(Date.now() + 10 * 60_000).toISOString();
    agendaBackend({ appointments: [agendaAppointment({ starts_at: soon, status: "scheduled" })] });
    const { user } = await renderApp({
      route: `/agenda?date=${todayInZone("America/Managua")}`,
    });

    await user.click(await screen.findByRole("button", { name: /^Llegadas/ }));

    const panel = await screen.findByRole("complementary", { name: "Próximas llegadas" });
    expect(within(panel).getByText("Ana Ruiz")).toBeTruthy();
    expect(within(panel).getByText("Corte de dama · Rosa Martínez")).toBeTruthy();
    expect(within(panel).queryByText("Por confirmar")).toBeNull();
  });

  describe("quien va tarde", () => {
    const late = () => new Date(Date.now() - 10 * 60_000).toISOString();
    const openArrivals = async (user: Awaited<ReturnType<typeof renderApp>>["user"]) => {
      await user.click(await screen.findByRole("button", { name: /^Llegadas/ }));
      return screen.findByRole("complementary", { name: "Próximas llegadas" });
    };

    it("con permiso de ver clientes ofrece «WhatsApp», que abre el chat con su número, y conserva «Llegó»", async () => {
      asReception();
      agendaBackend({
        appointments: [agendaAppointment({ starts_at: late(), status: "confirmed" })],
        customers: [{ id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588123456" }],
      });
      const { user } = await renderApp({ route: `/agenda?date=${todayInZone("America/Managua")}` });

      const panel = await openArrivals(user);
      const whatsapp = await within(panel).findByRole("link", { name: "WhatsApp a Ana Ruiz" });
      expect(whatsapp.getAttribute("href")).toBe("https://wa.me/50588123456");
      expect(whatsapp.getAttribute("target")).toBe("_blank");
      expect(whatsapp.getAttribute("rel")).toBe("noopener noreferrer");
      // Someone running late may still walk in: checking them in stays one click away.
      expect(within(panel).getByRole("button", { name: "Llegó" })).toBeTruthy();
    });

    it("sin permiso de ver clientes ofrece «Llegó» y no pide el cliente", async () => {
      signedInBackend({
        me: meFixture({
          role: "receptionist",
          permissions: RECEPTION_PERMISSIONS.filter((key) => key !== "platform.customer.read"),
        }),
        branches: [centro],
      });
      const backend = agendaBackend({
        appointments: [agendaAppointment({ starts_at: late(), status: "confirmed" })],
        customers: [{ id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588123456" }],
      });
      const { user } = await renderApp({ route: `/agenda?date=${todayInZone("America/Managua")}` });

      const panel = await openArrivals(user);
      expect(await within(panel).findByRole("button", { name: "Llegó" })).toBeTruthy();
      expect(within(panel).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
      expect(backend.customerReads).toEqual([]);
    });

    it("si el cliente no se puede leer o está archivado, ofrece «Llegó»", async () => {
      asReception();
      const backend = agendaBackend({
        appointments: [agendaAppointment({ starts_at: late(), status: "confirmed" })],
        customers: [
          {
            id: "c1",
            full_name: "Ana Ruiz",
            phone_e164: "+50588123456",
            archived_at: "2026-01-01T00:00:00Z",
          },
        ],
      });
      const { user } = await renderApp({ route: `/agenda?date=${todayInZone("America/Managua")}` });

      const panel = await openArrivals(user);
      await waitFor(() => expect(backend.customerReads).toEqual(["c1"]));
      expect(await within(panel).findByRole("button", { name: "Llegó" })).toBeTruthy();
      expect(within(panel).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    });

    it("quien aún no llega tarde no pide el cliente", async () => {
      asReception();
      const backend = agendaBackend({
        appointments: [
          agendaAppointment({
            starts_at: new Date(Date.now() + 10 * 60_000).toISOString(),
            status: "confirmed",
          }),
        ],
        customers: [{ id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588123456" }],
      });
      const { user } = await renderApp({ route: `/agenda?date=${todayInZone("America/Managua")}` });

      const panel = await openArrivals(user);
      expect(await within(panel).findByRole("button", { name: "Llegó" })).toBeTruthy();
      expect(backend.customerReads).toEqual([]);
    });
  });
});

describe("Agenda: profesional", () => {
  it("ve solo su columna, sin pedir el listado de profesionales ni ofrecer Nueva cita", async () => {
    asProfessional();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
    });
    await renderApp({ route });

    expect(await column("Rosa Martínez")).toBeTruthy();
    await screen.findByRole("button", { name: /Ana Ruiz/ });
    expect(screen.queryByRole("button", { name: "Nueva cita" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Recursos" })).toBeNull();
    expect(backend.professionalListCalls).toBe(0);
  });

  it("la vista por recurso en la URL no se aplica a quien no puede usarla", async () => {
    asProfessional();
    agendaBackend({
      appointments: [agendaAppointment()],
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
    });
    await renderApp({ route: `${route}&view=resources` });

    expect(await column("Rosa Martínez")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Sin recurso" })).toBeNull();
  });

  it("ve los cierres de la sucursal en sus propias horas como «Sucursal cerrada», sin leer el horario de la sucursal", async () => {
    asProfessional();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
      professionalSchedules: {
        p1: [{ id: "s", weekday: 3, starts_at_local: "10:00", ends_at_local: "12:00" }],
      },
      professionalMeta: {
        p1: {
          effective: [{ weekday: 3, starts_at_local: "11:00", ends_at_local: "12:00" }],
          branch_closed: [{ weekday: 3, starts_at_local: "10:00", ends_at_local: "11:00" }],
        },
      },
    });
    await renderApp({ route });

    const band = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(".agenda-band[data-reason=branch]");
      expect(found).not.toBeNull();
      return found!;
    });
    expect(band.textContent).toBe("Sucursal cerrada");
    expect(backend.branchScheduleCalls).toBe(0);
  });

  it("sin el horario efectivo del servidor sigue rotulando sus cierres como «No atiende»", async () => {
    asProfessional();
    agendaBackend({
      appointments: [agendaAppointment()],
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
      professionalSchedules: {
        p1: [{ id: "s", weekday: 3, starts_at_local: "10:00", ends_at_local: "12:00" }],
      },
    });
    await renderApp({ route });

    await waitFor(() =>
      expect(document.querySelector(".agenda-band[data-reason=owner]")).not.toBeNull(),
    );
    expect(document.querySelector(".agenda-band[data-reason=branch]")).toBeNull();
  });

  it("sin citas ese día ve un aviso y no una pantalla de error", async () => {
    asProfessional();
    agendaBackend({ professionalsForbidden: true });
    await renderApp({ route });

    expect(await screen.findByText("No tiene citas este día.")).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: /Agenda/ })).toHaveLength(1);
  });
});

describe("Agenda: sin sucursal en el contexto", () => {
  it("pide elegir la sucursal en el selector global y, al elegirla allí, carga su agenda", async () => {
    const seen: (string | null)[] = [];
    signedInBackend({
      me: (query) => {
        const branchId = query.get("branch_id");
        seen.push(branchId);
        return meFixture({
          role: "company_manager",
          permissions: RECEPTION_PERMISSIONS,
          branch: branchId === ids.branchA2 ? norte : null,
        });
      },
      branches: [centro, norte],
    });
    const backend = agendaBackend({ branchId: ids.branchA2 });
    const { user } = await renderApp({ route });

    expect(await screen.findByRole("heading", { name: "Elija una sucursal" })).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Sucursal Norte" }));

    await waitFor(() => expect(seen).toContain(ids.branchA2));
    await waitFor(() => expect(backend.appointmentQueries.length).toBeGreaterThan(0));
  });
});

describe("Agenda: panel flotante", () => {
  afterEach(() => Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 }));

  it("en pantalla ancha arranca sin panel: uno flotante no tapa la agenda sin que lo pidan", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });

    const toggle = await screen.findByRole("button", { name: /^Llegadas/ });
    expect(await column("Rosa Martínez")).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Próximas llegadas" })).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("Agenda: filas, filtros y densidad", () => {
  afterEach(() => window.localStorage.clear());

  const chip = (name: RegExp) =>
    within(screen.getByRole("group", { name: "Filtrar por estado" })).getByRole("button", { name });

  it("apagar «Completada» quita esas citas y los contadores lo reflejan", async () => {
    asReception();
    agendaBackend({
      appointments: [
        agendaAppointment({ id: "a", status: "completed", customer_name: "Ana Ruiz" }),
        agendaAppointment({
          id: "b",
          status: "completed",
          customer_name: "Luz Mora",
          professional_id: "p2",
        }),
        agendaAppointment({
          id: "c",
          customer_name: "Eva Luna",
          starts_at: "2026-11-18T17:00:00.000Z",
          ends_at: "2026-11-18T17:45:00.000Z",
        }),
      ],
    });
    const { user } = await renderApp({ route });
    await screen.findByRole("button", { name: /Luz Mora/ });
    expect(chip(/^Todas/).textContent).toContain("3");
    expect(chip(/^Completada/).textContent).toContain("2");

    await user.click(chip(/^Completada/));

    await waitFor(() => expect(screen.queryByRole("button", { name: /Ana Ruiz/ })).toBeNull());
    expect(screen.queryByRole("button", { name: /Luz Mora/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Eva Luna/ })).toBeTruthy();
    expect(chip(/^Completada/).getAttribute("aria-pressed")).toBe("false");
    expect(chip(/^Todas/).textContent).toContain("1");

    await user.click(chip(/^Todas/));
    expect(await screen.findByRole("button", { name: /Ana Ruiz/ })).toBeTruthy();
  });

  it("el título abre el calendario y lleva al día elegido", async () => {
    asReception();
    const backend = agendaBackend();
    const { user } = await renderApp({ route });
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: /Agenda del miércoles 18 de noviembre/,
    });

    await pickDate(user, within(heading).getByRole("button"), "2026-11-20");

    await screen.findByRole("heading", { level: 1, name: /viernes 20 de noviembre/ });
    await waitFor(() => expect(backend.appointmentQueries.at(-1)?.get("from")).toBe("2026-11-20"));
  });

  it("la densidad compacta se recuerda al volver a la agenda", async () => {
    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    const first = await renderApp({ route });
    await screen.findByRole("button", { name: /Ana Ruiz/ });

    await first.user.click(screen.getByRole("button", { name: "Vista compacta" }));
    await waitFor(() =>
      expect(document.querySelector("[data-slot=agenda-view]")?.getAttribute("data-density")).toBe(
        "compact",
      ),
    );
    cleanup();

    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });
    await screen.findByRole("button", { name: /Ana Ruiz/ });
    expect(
      screen.getByRole("button", { name: "Vista compacta" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("la agenda ocupa el alto de la hoja y desplaza solo su cuerpo", async () => {
    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });
    await screen.findByRole("button", { name: /Ana Ruiz/ });

    const view = document.querySelector("[data-slot=agenda-view]")!;
    expect(view.closest("[data-slot=page-body]")).toBeTruthy();
    expect(view.closest("[data-slot=page-frame]")).toBeTruthy();
  });
});

describe("Agenda: semana", () => {
  it("al elegir otro profesional muestra sus citas de lunes a domingo en columnas", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [
        agendaAppointment({ id: "rosa-mie", customer_name: "Ana Ruiz" }),
        agendaAppointment({
          id: "luis-vie",
          professional_id: "p2",
          customer_name: "Eva Luna",
          starts_at: "2026-11-20T16:00:00.000Z",
          ends_at: "2026-11-20T17:00:00.000Z",
        }),
        agendaAppointment({
          id: "luis-dom",
          professional_id: "p2",
          customer_name: "Raúl Mora",
          starts_at: "2026-11-22T15:00:00.000Z",
          ends_at: "2026-11-22T16:00:00.000Z",
        }),
      ],
    });
    const { user } = await renderApp({ route: `${route}&view=week` });
    await screen.findByRole("button", { name: /Ana Ruiz/ });

    await user.click(screen.getByRole("combobox", { name: "Profesional de la semana" }));
    await user.click(await screen.findByRole("option", { name: "Luis Pérez" }));

    expect(await screen.findByRole("button", { name: /Eva Luna/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Raúl Mora/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ana Ruiz/ })).toBeNull();
    const query = backend.appointmentQueries.at(-1);
    expect([query?.get("from"), query?.get("to"), query?.get("professional_id")]).toEqual([
      "2026-11-16",
      "2026-11-22",
      "p2",
    ]);
    const days = screen
      .getAllByRole("columnheader")
      .map((item) => item.querySelector("time")?.getAttribute("datetime"));
    expect(days).toEqual([
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
  });
});

describe("Agenda: celular", () => {
  afterEach(() => vi.restoreAllMocks());

  function narrowScreen() {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query.includes("max-width"),
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
  }

  it("muestra la lista por profesional con un solo botón flotante de Nueva cita", async () => {
    narrowScreen();
    asReception();
    agendaBackend({ appointments: [agendaAppointment()] });
    await renderApp({ route });

    expect(await screen.findByRole("group", { name: "Profesional" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /Ana Ruiz/ })).toBeTruthy();
    expect(document.querySelector(".ec")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Nueva cita" })).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Densidad" })).toBeNull();
    // The phone list does not fade cards: a search box there would do nothing.
    expect(screen.queryByRole("searchbox", { name: "Buscar cliente o profesional" })).toBeNull();
  });

  const wednesdayHours = (id: string) => [
    { id, weekday: 3, starts_at_local: "09:00", ends_at_local: "17:00" },
  ];

  it("una cita oculta con los chips sigue ocupando su hueco", async () => {
    narrowScreen();
    asReception();
    agendaBackend({
      // 9:00 to 9:45 in Managua, Luis's.
      appointments: [agendaAppointment({ professional_id: "p2" })],
      branchSchedule: wednesdayHours("b"),
      professionalSchedules: { p2: wednesdayHours("l") },
    });
    const { user } = await renderApp({ route });
    const people = await screen.findByRole("group", { name: "Profesional" });
    await user.click(within(people).getByRole("button", { name: /Luis Pérez/ }));
    await screen.findAllByRole("button", { name: /^Libre/ });

    const filters = screen.getByRole("group", { name: "Filtrar por estado" });
    await user.click(within(filters).getByRole("button", { name: /^Confirmada/ }));

    await waitFor(() => expect(screen.queryByRole("button", { name: /Ana Ruiz/ })).toBeNull());
    const gaps = screen.getAllByRole("button", { name: /^Libre/ });
    expect(gaps[0]?.getAttribute("aria-label")).toContain("9:45");
  });

  it("en la vista por recurso los huecos se ven pero no abren una cita sin recurso", async () => {
    narrowScreen();
    asReception();
    agendaBackend({
      appointments: [agendaAppointment({ resource_id: "r1" })],
      branchSchedule: wednesdayHours("b"),
      resourceSchedules: { r1: wednesdayHours("r") },
    });
    await renderApp({ route: `${route}&view=resources` });

    expect(await screen.findByRole("button", { name: /Ana Ruiz/ })).toBeTruthy();
    expect((await screen.findAllByText(/^Libre/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Libre/ })).toBeNull();
  });

  it("tocar un hueco libre abre Nueva cita con ese profesional y esa hora", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-17T16:00:00.000Z") });
    onTestFinished(() => void vi.useRealTimers());
    narrowScreen();
    asReception();
    const wednesday = (id: string) => [
      { id, weekday: 3, starts_at_local: "09:00", ends_at_local: "17:00" },
    ];
    agendaBackend({
      appointments: [agendaAppointment()],
      branchSchedule: wednesday("b"),
      professionalSchedules: { p2: wednesday("l") },
    });
    const { user } = await renderApp({ route });

    const people = await screen.findByRole("group", { name: "Profesional" });
    await user.click(within(people).getByRole("button", { name: /Luis Pérez/ }));
    const [first] = await screen.findAllByRole("button", { name: /^Libre/ });
    // His own hours, not the agenda's default ones.
    expect(first!.getAttribute("aria-label")).toContain("9:00");
    await user.click(first!);

    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });
    const luis = within(dialog).getByRole("radio", { name: /Luis Pérez/ });
    expect(luis.getAttribute("aria-checked")).toBe("true");
    expect(within(dialog).getByText(/^Desde la agenda: Luis Pérez, 9:00\sa\.\sm\.$/)).toBeTruthy();
    expect(within(dialog).getByText(/^Miércoles 18 de nov, 9:00\sa\.\sm\.$/)).toBeTruthy();
  });
});

describe("Agenda: encabezado como en el prototipo", () => {
  const statusChips = () => screen.getByRole("group", { name: "Filtrar por estado" });
  const dimmed = (card: HTMLElement) =>
    card.querySelector(".agenda-card")?.getAttribute("data-dimmed") === "true";

  it("segmentado, búsqueda, chips con conteo, densidad con íconos, Llegadas y Nueva cita", async () => {
    asReception();
    agendaBackend({
      appointments: [
        agendaAppointment({ id: "a", status: "scheduled" }),
        agendaAppointment({ id: "b", status: "scheduled", professional_id: "p2" }),
        agendaAppointment({ id: "c", status: "checked_in", customer_name: "Eva Luna" }),
        agendaAppointment({ id: "d", status: "no_show", customer_name: "Luz Mora" }),
        agendaAppointment({ id: "e", status: "completed", customer_name: "Raúl Mora" }),
      ],
    });
    await renderApp({ route });
    await screen.findByRole("button", { name: /^Luz Mora/ });

    const view = screen.getByRole("group", { name: "Vista de la agenda" });
    const options = within(view).getAllByRole("button");
    expect(options.map((option) => option.textContent)).toEqual([
      "Profesionales",
      "Recursos",
      "Semana",
    ]);
    expect(options.filter((option) => option.getAttribute("aria-pressed") === "true")).toEqual([
      options[0],
    ]);
    expect(screen.getByRole("searchbox", { name: "Buscar cliente o profesional" })).toBeTruthy();

    const counts = within(statusChips())
      .getAllByRole("button")
      .map((chip) => chip.textContent);
    expect(counts).toEqual([
      "Todas5",
      "Por confirmar2",
      "Confirmadas0",
      "Llegó1",
      "No asistió1",
      "Completadas1",
    ]);

    const density = screen.getByRole("group", { name: "Densidad" });
    expect(within(density).getByRole("button", { name: "Vista cómoda" })).toBeTruthy();
    expect(within(density).getByRole("button", { name: "Vista compacta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Llegadas/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nueva cita" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Por profesional" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Por recurso" })).toBeNull();
  });

  it("buscar resalta por cliente o profesional sin tildes ni mayúsculas, se combina con los chips y no pide nada", async () => {
    asReception();
    const backend = agendaBackend({
      professionals: [
        { id: "p1", display_name: "Rosa Martínez", branch_ids: [ids.branchA], service_ids: ["s1"] },
        { id: "p2", display_name: "Luis Pérez", branch_ids: [ids.branchA], service_ids: ["s1"] },
      ],
      appointments: [
        agendaAppointment({ id: "a", customer_name: "Ana Ruiz" }),
        agendaAppointment({ id: "b", customer_name: "Carla Martinez", professional_id: "p2" }),
        agendaAppointment({
          id: "c",
          customer_name: "Eva Luna",
          professional_id: "p2",
          status: "completed",
          starts_at: "2026-11-18T17:00:00.000Z",
          ends_at: "2026-11-18T17:45:00.000Z",
        }),
      ],
    });
    const { user } = await renderApp({ route });
    await screen.findByRole("button", { name: /^Eva Luna/ });
    const requests = backend.appointmentQueries.length + backend.customerQueries.length;

    await user.type(
      screen.getByRole("searchbox", { name: "Buscar cliente o profesional" }),
      "MARTI",
    );

    // "Ana Ruiz" is with Rosa Martínez; "Carla Martinez" matches herself; Eva Luna, with Luis, matches nothing.
    await waitFor(async () =>
      expect(dimmed(await screen.findByRole("button", { name: /^Eva Luna/ }))).toBe(true),
    );
    expect(dimmed(screen.getByRole("button", { name: /^Ana Ruiz/ }))).toBe(false);
    expect(dimmed(screen.getByRole("button", { name: /^Carla Martinez/ }))).toBe(false);

    await user.click(within(statusChips()).getByRole("button", { name: /^Confirmadas/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Ana Ruiz/ })).toBeNull());
    expect(dimmed(screen.getByRole("button", { name: /^Eva Luna/ }))).toBe(true);

    await user.click(within(statusChips()).getByRole("button", { name: /^Todas/ }));
    await user.clear(screen.getByRole("searchbox", { name: "Buscar cliente o profesional" }));
    await waitFor(async () =>
      expect(dimmed(await screen.findByRole("button", { name: /^Eva Luna/ }))).toBe(false),
    );
    expect(backend.appointmentQueries.length + backend.customerQueries.length).toBe(requests);
  });
});
