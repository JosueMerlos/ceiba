import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http } from "msw";
import { describe, expect, it } from "vitest";
import {
  PROFESSIONAL_PERMISSIONS,
  RECEPTION_PERMISSIONS,
  agendaAppointment,
  agendaBackend,
} from "../../../test/agenda-backend";
import { branch, ids, meFixture } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { catalogKeys } from "../api/catalog";
import { server, signedInBackend } from "../../../test/server";

const route = "/agenda?date=2026-11-18";
// Long enough for the cards to be drawn before the hours arrive, as happens on a slow runner.
const LATE_HOURS_MS = 300;
// The hours start 200 ms after the appointments and answer LATE_HOURS_MS later: the default 1 s is tight on a slow runner.
const HOURS_TIMEOUT_MS = 3_000;
const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const ana = { id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588123456" };
// 9:00 to 10:00 a. m. in America/Managua, with Luis Pérez.
const nineToTen = agendaAppointment({
  professional_id: "p2",
  services: [
    { service_id: "s2", position: 0, duration_minutes: 60, price_minor: 30_000, currency: "NIO" },
  ],
  starts_at: "2026-11-18T15:00:00.000Z",
  ends_at: "2026-11-18T16:00:00.000Z",
});
const services = [
  { id: "s1", name: "Corte de dama" },
  { id: "s2", name: "Corte y barba" },
];
const detail = (overrides = {}) => ({ ...nineToTen, notes: null, ...overrides });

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

// A plain click: the calendar tracks pointer gestures with layout that jsdom does not have.
async function openDetail() {
  const card = await screen.findByRole("button", { name: /^Ana Ruiz, / });
  fireEvent.click(card);
  await new Promise((resolve) => setTimeout(resolve, 50));
  return { card, panel: await screen.findByRole("complementary", { name: "Ana Ruiz" }) };
}

/**
 * Waits for the agenda's hours: the branch's week and each column's hours and absences load once the screen is idle after
 * the appointments (200 ms later in jsdom, which has no requestIdleCallback), and drawing them rebuilds the grid and
 * replaces its cards. `isFetching() === 0` alone is not enough: it already holds before those queries start.
 */
async function hoursLoaded(app: Awaited<ReturnType<typeof renderApp>>["app"]) {
  const schedule = catalogKeys.schedule(ids.orgA, ids.companyA, ids.branchA);
  await waitFor(
    () => {
      expect(app.queryClient.getQueryState(schedule)?.status).toBe("success");
      expect(app.queryClient.isFetching()).toBe(0);
    },
    { timeout: HOURS_TIMEOUT_MS },
  );
}

/** The panel's facts as label → value pairs, in order. */
const facts = (panel: HTMLElement) =>
  [...panel.querySelectorAll("dt")].map((term) => [
    term.textContent,
    term.nextElementSibling?.textContent?.replace(/\u00a0/g, " "),
  ]);

describe("Detalle de la cita como en el prototipo", () => {
  it("recepción ve la tarjeta compacta: insignia, título, pares, acción principal, Reprogramar, menú y enlace", async () => {
    asReception();
    agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customers: [ana],
      services,
    });
    const { user } = await renderApp({ route });

    const { panel } = await openDetail();

    expect(within(panel).getByText("Confirmada").dataset.slot).toBe("status-badge");
    expect(within(panel).getByRole("heading", { name: "Ana Ruiz" })).toBeTruthy();
    await waitFor(() =>
      expect(facts(panel)).toEqual([
        ["Servicio", "Corte y barba"],
        ["Horario", "9:00 a. m. a 10:00 a. m."],
        ["Profesional", "Luis Pérez"],
        ["Teléfono", "+505 8812 3456"],
      ]),
    );
    const primary = within(panel).getByRole("button", { name: "Marcar llegada" });
    const reschedule = within(panel).getByRole("button", { name: "Reprogramar" });
    expect(primary.parentElement).toBe(reschedule.parentElement);
    const link = within(panel).getByRole("link", { name: "Ver ficha del cliente" });
    expect(link.getAttribute("href")).toBe("/customers/c1");
    // No open notes field and no full-width stack of every action.
    expect(within(panel).queryByRole("textbox")).toBeNull();
    expect(within(panel).queryByRole("button", { name: "Cancelar cita" })).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Más acciones" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "No asistió" })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: "Cancelar cita" })).toBeTruthy();
  });

  it("la acción principal sigue el estado: «Confirmar» para una cita por confirmar", async () => {
    asReception();
    agendaBackend({
      appointments: [{ ...nineToTen, status: "scheduled" }],
      details: { "cita-1": detail({ status: "scheduled" }) },
      customers: [ana],
      services,
    });
    await renderApp({ route });

    const { panel } = await openDetail();

    expect(within(panel).getByText("Por confirmar").dataset.slot).toBe("status-badge");
    const primary = within(panel).getByRole("button", { name: "Confirmar" });
    expect(primary.parentElement).toBe(
      within(panel).getByRole("button", { name: "Reprogramar" }).parentElement,
    );
    expect(within(panel).queryByRole("button", { name: "Marcar llegada" })).toBeNull();
  });

  it("recepción pide el teléfono una sola vez; el profesional no ve teléfono ni enlace y no lo pide", async () => {
    asReception();
    const reception = agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customers: [ana],
      services,
    });
    const first = await renderApp({ route });
    const { panel } = await openDetail();
    expect(await within(panel).findByText("+505 8812 3456")).toBeTruthy();
    expect(reception.customerReads).toEqual(["c1"]);
    first.unmount();

    asProfessional();
    // Any customer URL counts, handled or not: the proof must not depend on which endpoint a change would call.
    const customerRequests: string[] = [];
    const listen = ({ request }: { request: Request }) => {
      if (/\/customers(\/|\?|$)/.test(new URL(request.url).pathname))
        customerRequests.push(request.url);
    };
    server.events.on("request:start", listen);
    const own = agendaBackend({
      appointments: [{ ...nineToTen, professional_id: "p1" }],
      details: { "cita-1": detail({ professional_id: "p1" }) },
      customers: [ana],
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
      services,
    });
    await renderApp({ route });
    const mine = await openDetail();

    expect(
      await within(mine.panel).findByRole("button", { name: /^Notas de la cita/ }),
    ).toBeTruthy();
    expect(within(mine.panel).queryByText("Teléfono")).toBeNull();
    expect(within(mine.panel).queryByRole("link", { name: "Ver ficha del cliente" })).toBeNull();
    expect(own.customerReads).toEqual([]);
    expect(own.customerQueries).toEqual([]);
    expect(customerRequests).toEqual([]);
    server.events.removeListener("request:start", listen);
  });

  it("si el permiso de /me ya no vale (403), la fila dice «No disponible» y la agenda sigue", async () => {
    asReception();
    agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customerReadStatus: 403,
      services,
    });
    await renderApp({ route });

    const { panel } = await openDetail();

    expect(await within(panel).findByText("No disponible")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Luis Pérez" })).toBeTruthy();
  });

  it("si el cliente no se puede leer (404), la fila dice «No disponible» y el panel sigue", async () => {
    asReception();
    agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customerReadStatus: 404,
      services,
    });
    await renderApp({ route });

    const { panel } = await openDetail();

    expect(await within(panel).findByText("No disponible")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Marcar llegada" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Luis Pérez" })).toBeTruthy();
  });

  it("las notas aparecen plegadas con una vista previa y al desplegarlas se guardan con lock_version", async () => {
    asProfessional();
    const backend = agendaBackend({
      appointments: [{ ...nineToTen, professional_id: "p1" }],
      details: { "cita-1": detail({ professional_id: "p1", notes: "Alérgica al amoníaco" }) },
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
      services,
    });
    const { user } = await renderApp({ route });

    const { panel } = await openDetail();
    const toggle = await within(panel).findByRole("button", { name: /^Notas de la cita/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("Alérgica al amoníaco");
    expect(within(panel).queryByRole("textbox")).toBeNull();

    await user.click(toggle);
    const field = within(panel).getByLabelText("Notas");
    await user.clear(field);
    await user.type(field, "Trae su tinte");
    await user.click(within(panel).getByRole("button", { name: "Guardar notas" }));

    await waitFor(() => expect(backend.writes.at(-1)?.action).toBe("notes"));
    expect(backend.writes.at(-1)?.body).toEqual({ notes: "Trae su tinte", lock_version: 0 });
  });

  it("sin notas, la sección invita a agregar una", async () => {
    asReception();
    agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customers: [ana],
      services,
    });
    await renderApp({ route });

    const { panel } = await openDetail();

    expect(
      (await within(panel).findByRole("button", { name: /^Notas de la cita/ })).textContent,
    ).toContain("Agregar nota");
  });

  it("la tarjeta abierta queda marcada y al cerrar con Escape se desmarca y recupera el foco", async () => {
    asReception();
    agendaBackend({
      appointments: [nineToTen],
      details: { "cita-1": detail() },
      customers: [ana],
      services,
    });
    // Returns nothing, so after the delay the request falls through to the agenda backend's handler.
    server.use(
      http.get(/\/schedule$/, async () => {
        await delay(LATE_HOURS_MS);
      }),
    );
    const { app, user } = await renderApp({ route });

    // The card is drawn before the hours (the delay above): opened now, it would be replaced while the detail is open,
    // so it is opened, and looked up again, once they are drawn.
    await screen.findByRole("button", { name: /^Ana Ruiz, / });
    await hoursLoaded(app);
    // A pointer click focuses the card before opening it; jsdom's synthetic click does not.
    const card = await screen.findByRole("button", { name: /^Ana Ruiz, / });
    card.focus();
    fireEvent.click(card);
    const panel = await screen.findByRole("complementary", { name: "Ana Ruiz" });
    await waitFor(() => expect(card.getAttribute("aria-current")).toBe("true"));

    within(panel).getByRole("button", { name: "Reprogramar" }).focus();
    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("complementary", { name: "Ana Ruiz" })).toBeNull(),
    );
    // Asserted after the hours on purpose: if the card were opened before them, the redraw would land before this
    // check and fail every time, not only on a slow runner.
    await hoursLoaded(app);
    const again = await screen.findByRole("button", { name: /^Ana Ruiz, / });
    expect(again.getAttribute("aria-current")).toBeNull();
    expect(document.activeElement).toBe(again);
  });

  it("el profesional no ve Reprogramar ni Cancelar cita en su propia cita", async () => {
    asProfessional();
    agendaBackend({
      appointments: [{ ...nineToTen, professional_id: "p1" }],
      details: { "cita-1": detail({ professional_id: "p1" }) },
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
      services,
    });
    const { user } = await renderApp({ route });

    const { panel } = await openDetail();

    expect(await within(panel).findByRole("button", { name: "Marcar llegada" })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Reprogramar" })).toBeNull();
    const more = within(panel).queryByRole("button", { name: "Más acciones" });
    if (more) {
      await user.click(more);
      expect(
        within(await screen.findByRole("menu")).queryByRole("menuitem", { name: "Cancelar cita" }),
      ).toBeNull();
    }
  });
});

describe("Próximas llegadas como en el prototipo", () => {
  it("«Llegadas» cuenta las filas; la tarjeta lista hora, cliente, servicio · profesional y «Llegó»", async () => {
    asReception();
    const soon = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const backend = agendaBackend({
      appointments: [
        agendaAppointment({
          id: "a",
          customer_name: "Gabriela Solís",
          starts_at: soon(5),
          ends_at: soon(65),
        }),
        agendaAppointment({
          id: "b",
          customer_name: "Karla Mendoza",
          starts_at: soon(20),
          ends_at: soon(80),
          professional_id: "p2",
        }),
        agendaAppointment({
          id: "c",
          customer_name: "Kevin Zeledón",
          starts_at: soon(-10),
          ends_at: soon(35),
          status: "scheduled",
        }),
      ],
      services: [{ id: "s1", name: "Pedicure spa" }],
    });
    const { user } = await renderApp({
      route: `/agenda?date=${new Date().toLocaleDateString("en-CA", { timeZone: "America/Managua" })}`,
    });

    const button = await screen.findByRole("button", { name: /^Llegadas/ });
    await waitFor(() => expect(button.textContent).toBe("Llegadas3"));
    await user.click(button);
    const panel = await screen.findByRole("complementary", { name: "Próximas llegadas" });

    expect(
      within(panel).getByText("En la próxima hora y quien va hasta 30 min tarde"),
    ).toBeTruthy();
    const rows = within(panel).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain("Kevin Zeledón");
    expect(within(rows[1]!).getByText(/a\.\sm\.|p\.\sm\./).tagName).toBe("STRONG");
    expect(within(rows[2]!).getByText("Pedicure spa · Luis Pérez")).toBeTruthy();
    expect(within(panel).queryByText("Confirmada")).toBeNull();
    expect(panel.querySelector("[data-slot=avatar], .rounded-full.size-8")).toBeNull();

    await user.click(within(rows[0]!).getByRole("button", { name: "Llegó" }));
    await waitFor(() => expect(backend.writes[0]).toMatchObject({ action: "check_in", id: "c" }));
  });

  it("sin llegadas el botón no muestra insignia", async () => {
    asReception();
    agendaBackend({ appointments: [] });
    await renderApp({ route });

    const button = await screen.findByRole("button", { name: /^Llegadas/ });
    expect(button.textContent).toBe("Llegadas");
  });
});
