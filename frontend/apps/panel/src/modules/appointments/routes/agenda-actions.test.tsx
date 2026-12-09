import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PROFESSIONAL_PERMISSIONS,
  RECEPTION_PERMISSIONS,
  agendaAppointment,
  agendaBackend,
} from "../../../test/agenda-backend";
import { branch, ids, meFixture, validationProblem } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { server, signedInBackend } from "../../../test/server";

const route = "/agenda?date=2026-11-18";
const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const CONFLICT = { status: 409, code: "appointments.slot_unavailable" };

// Wednesday 18 November 2026, 10:00 in Managua: the day of the scenario is still ahead.
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-17T16:00:00.000Z") }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
const slot = {
  professional_id: "p1",
  resource_id: null,
  starts_at: "2026-11-18T16:00:00.000Z",
  ends_at: "2026-11-18T16:45:00.000Z",
};

const asReception = () =>
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: RECEPTION_PERMISSIONS }),
    branches: [centro],
  });
const detail = (overrides = {}) => ({ ...agendaAppointment(overrides), notes: null });

// A plain click: the calendar tracks pointer gestures with layout that jsdom does not have. It reports the click from
// outside React, so the test yields to the scheduler before looking for the panel.
async function openDetail(name: RegExp = /Ana Ruiz/) {
  fireEvent.click(await screen.findByRole("button", { name }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  return screen.findByRole("complementary", { name: "Ana Ruiz" });
}

describe("Crear una cita", () => {
  it("los profesionales pausados no se ofrecen para reservar", async () => {
    asReception();
    agendaBackend({
      professionals: [
        {
          id: "p1",
          display_name: "Rosa Martínez",
          branch_ids: [ids.branchA],
          service_ids: ["s1"],
          active: false,
        },
        { id: "p2", display_name: "Luis Pérez", branch_ids: [ids.branchA], service_ids: ["s1"] },
      ],
    });
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Nueva cita" }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });

    expect(await within(dialog).findByRole("radio", { name: /Luis Pérez/ })).toBeTruthy();
    expect(within(dialog).queryByRole("radio", { name: /Rosa Martínez/ })).toBeNull();
  });

  it("desde la semana de un profesional, Nueva cita lo propone a él", async () => {
    asReception();
    agendaBackend();
    const { user } = await renderApp({ route: `${route}&view=week&pro=p2` });

    await user.click(await screen.findByRole("button", { name: "Nueva cita" }));
    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });

    const luis = await within(dialog).findByRole("radio", { name: /Luis Pérez/ });
    expect(luis.getAttribute("aria-checked")).toBe("true");
  });
});

describe("Próximas llegadas", () => {
  it("a quien llegó tarde sin confirmar se le marca la llegada directamente", async () => {
    asReception();
    const late = new Date(Date.now() - 10 * 60_000).toISOString();
    const backend = agendaBackend({
      appointments: [agendaAppointment({ starts_at: late, status: "scheduled" })],
    });
    const { user } = await renderApp({
      route: `/agenda?date=${new Date().toLocaleDateString("en-CA", { timeZone: "America/Managua" })}`,
    });

    await user.click(await screen.findByRole("button", { name: /^Llegadas/ }));
    const panel = await screen.findByRole("complementary", { name: "Próximas llegadas" });
    await user.click(await within(panel).findByRole("button", { name: "Llegó" }));

    await waitFor(() => expect(backend.writes[0]).toMatchObject({ action: "check_in" }));
  });
});

describe("Detalle y estados", () => {
  it("recepción marca la llegada y la agenda se actualiza", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    const before = backend.appointmentQueries.length;
    await user.click(await within(panel).findByRole("button", { name: "Marcar llegada" }));

    await waitFor(() =>
      expect(backend.writes[0]).toMatchObject({ action: "check_in", id: "cita-1" }),
    );
    await waitFor(() => expect(backend.appointmentQueries.length).toBeGreaterThan(before));
  });

  it("cancelar exige un motivo y lo envía como código", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Más acciones" }));
    await user.click(await screen.findByRole("menuitem", { name: "Cancelar cita" }));
    const confirm = within(panel).getByRole("button", { name: "Confirmar cancelación" });
    expect(confirm.hasAttribute("disabled")).toBe(true);
    await user.click(within(panel).getByRole("combobox", { name: "Motivo" }));
    await user.click(await screen.findByRole("option", { name: "Lo pidió el cliente" }));
    await user.click(confirm);

    await waitFor(() =>
      expect(backend.writes[0]).toMatchObject({
        action: "cancel",
        body: { reason: "customer_request" },
      }),
    );
  });

  it("el profesional no ve cancelar ni reprogramar", async () => {
    signedInBackend({
      me: meFixture({ role: "professional", permissions: PROFESSIONAL_PERMISSIONS }),
      branches: [centro],
    });
    agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      professionalsForbidden: true,
      profiles: { p1: "Rosa Martínez" },
    });
    await renderApp({ route });

    const panel = await openDetail();

    expect(await within(panel).findByRole("button", { name: "Marcar llegada" })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Reprogramar" })).toBeNull();
    const more = within(panel).queryByRole("button", { name: "Más acciones" });
    if (more) {
      fireEvent.pointerDown(more, { button: 0, ctrlKey: false });
      const menu = await screen.findByRole("menu");
      expect(within(menu).queryByRole("menuitem", { name: "Cancelar cita" })).toBeNull();
    }
  });

  it("mover por formulario llama a reprogramar con su clave", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      availability: [slot],
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));
    await user.click(await within(panel).findByRole("button", { name: /10:00/ }));
    await user.click(within(panel).getByRole("button", { name: "Mover cita" }));

    await waitFor(() =>
      expect(backend.writes[0]).toMatchObject({
        action: "reschedule",
        id: "cita-1",
        body: { starts_at: "2026-11-18T16:00:00.000Z", professional_id: "p1" },
      }),
    );
    expect(backend.writes[0]?.key).toBeTruthy();
  });

  it("reprogramar solo ofrece los inicios que la disponibilidad da por libres", async () => {
    asReception();
    agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      availability: [slot],
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));
    await within(panel).findByRole("button", { name: /10:00/ });

    // The appointment runs 9:00 to 9:45: starts over itself are not free, so they are not offered.
    const times = within(panel)
      .getAllByRole("button", { pressed: false })
      .map((button) => button.textContent)
      .filter((text) => /\d:\d\d/.test(text ?? ""));
    expect(times).toEqual(["10:00\u00a0a.\u00a0m."]);
  });

  it("un conflicto al mover avisa y refresca la agenda", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      availability: [slot],
      writeFailure: CONFLICT,
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));
    await user.click(await within(panel).findByRole("button", { name: /10:00/ }));
    const before = backend.appointmentQueries.length;
    await user.click(within(panel).getByRole("button", { name: "Mover cita" }));

    // Toasts outlive a test, so an earlier one may still be on screen.
    expect((await screen.findAllByText(/El horario ya no está disponible/)).length).toBeGreaterThan(
      0,
    );
    await waitFor(() => expect(backend.appointmentQueries.length).toBeGreaterThan(before));
  });

  it("muestra de dónde viene una cita reprogramada", async () => {
    asReception();
    const moved = agendaAppointment({ rescheduled_from_id: "origen" });
    const origin = detail({
      id: "origen",
      status: "rescheduled",
      starts_at: "2026-11-17T15:00:00.000Z",
    });
    agendaBackend({
      appointments: [moved],
      details: { "cita-1": { ...moved, notes: null }, origen: origin },
    });
    await renderApp({ route });

    const panel = await openDetail();

    expect(await within(panel).findByText(/Reprogramada desde/)).toBeTruthy();
    expect(within(panel).getByText(/mar\s17\snov\s2026/)).toBeTruthy();
  });

  it("si no puede leer la cita de origen, el detalle sigue funcionando", async () => {
    asReception();
    const moved = agendaAppointment({ rescheduled_from_id: "ajena" });
    agendaBackend({ appointments: [moved], details: { "cita-1": { ...moved, notes: null } } });
    await renderApp({ route });

    const panel = await openDetail();

    expect(await within(panel).findByRole("button", { name: "Marcar llegada" })).toBeTruthy();
    expect(within(panel).queryByText(/Reprogramada desde/)).toBeNull();
  });

  it("las notas sin guardar sobreviven a un cambio de estado de la cita", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: /^Notas de la cita/ }));
    await user.type(await within(panel).findByLabelText("Notas"), "Trae su propio tinte");
    const readsBefore = backend.detailReads;
    await user.click(within(panel).getByRole("button", { name: "Marcar llegada" }));
    await waitFor(() => expect(backend.detailReads).toBeGreaterThan(readsBefore));

    expect((within(panel).getByLabelText("Notas") as HTMLTextAreaElement).value).toBe(
      "Trae su propio tinte",
    );
    await user.click(within(panel).getByRole("button", { name: "Guardar notas" }));
    await waitFor(() => expect(backend.writes.at(-1)?.action).toBe("notes"));
    expect(backend.writes.at(-1)?.body).toEqual({ notes: "Trae su propio tinte", lock_version: 1 });
  });

  it("si otra persona guardó otras notas, muestra las suyas y no las pisa sin que se elija", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      notesSavedByOther: "Pagó por adelantado",
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: /^Notas de la cita/ }));
    await user.type(await within(panel).findByLabelText("Notas"), "Alérgica al amoníaco");
    await user.click(within(panel).getByRole("button", { name: "Guardar notas" }));

    expect(await within(panel).findByText(/Pagó por adelantado/)).toBeTruthy();
    expect(
      within(panel).getByRole("button", { name: "Guardar notas" }).hasAttribute("disabled"),
    ).toBe(true);
    expect((within(panel).getByLabelText("Notas") as HTMLTextAreaElement).value).toBe(
      "Alérgica al amoníaco",
    );

    await user.click(within(panel).getByRole("button", { name: "Reemplazar con mi nota" }));
    await user.click(within(panel).getByRole("button", { name: "Guardar notas" }));
    await waitFor(() => expect(backend.writes).toHaveLength(2));
    expect(backend.writes[1]?.body).toEqual({ notes: "Alérgica al amoníaco", lock_version: 1 });
  });

  it("no se puede escribir mientras se guardan las notas, así nada tecleado se pierde", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      notesDelayMs: 300,
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: /^Notas de la cita/ }));
    await user.type(await within(panel).findByLabelText("Notas"), "Primera visita");
    await user.click(within(panel).getByRole("button", { name: "Guardar notas" }));

    await waitFor(() => expect(backend.writes).toHaveLength(1));
    expect(within(panel).getByLabelText("Notas").hasAttribute("disabled")).toBe(true);
  });
});

describe("Reprogramar: días pasados y hora que ya pasó", () => {
  it("con el navegador en Tokio no ofrece días anteriores a hoy en Managua", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    asReception();
    agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      availability: [slot],
    });
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));
    await user.click(within(panel).getByLabelText("Nueva fecha"));

    const calendar = await screen.findByRole("dialog", { name: "Calendario" });
    const dayButton = async (text: string) => {
      const buttons = await within(calendar).findAllByRole("button");
      return buttons.find((item) => item.textContent === text);
    };
    await waitFor(async () => expect(await dayButton("16")).toHaveProperty("disabled", true));
    expect(await dayButton("17")).toHaveProperty("disabled", false);
  });

  it("una cita de un día pasado abre el formulario en hoy", async () => {
    // 10:00 on 18 November in Managua: the appointment below is already yesterday.
    vi.setSystemTime("2026-11-18T16:00:00.000Z");
    asReception();
    const backend = agendaBackend({
      appointments: [
        agendaAppointment({
          starts_at: "2026-11-17T15:00:00.000Z",
          ends_at: "2026-11-17T15:45:00.000Z",
        }),
      ],
      details: { "cita-1": detail({ starts_at: "2026-11-17T15:00:00.000Z" }) },
      availability: [slot],
    });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-17" });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));

    await waitFor(() => expect(backend.availabilityQueries[0]?.get("from")).toBe("2026-11-18"));
    expect(backend.availabilityQueries[0]?.get("to")).toBe("2026-11-18");
  });

  it("una hora que el servidor da por pasada avisa, desaparece y conserva profesional y día", async () => {
    asReception();
    const backend = agendaBackend({
      appointments: [agendaAppointment()],
      details: { "cita-1": detail() },
      availability: [slot],
    });
    server.use(
      http.post("*/appointments/:id/reschedule", () =>
        HttpResponse.json(validationProblem("starts_at", "in_the_past", "La hora ya pasó."), {
          status: 422,
        }),
      ),
    );
    const { user } = await renderApp({ route });

    const panel = await openDetail();
    await user.click(await within(panel).findByRole("button", { name: "Reprogramar" }));
    await user.click(await within(panel).findByRole("button", { name: /10:00/ }));
    const before = backend.availabilityQueries.length;
    // The hour passed in the meantime: the next answer no longer offers it. Any write's answer reads the hours again.
    backend.availability = [];
    await user.click(within(panel).getByRole("button", { name: "Mover cita" }));

    expect(await within(panel).findByText("Esa hora ya pasó. Elija otra.")).toBeTruthy();
    await waitFor(() => expect(backend.availabilityQueries.length).toBeGreaterThan(before));
    await waitFor(() => expect(within(panel).queryByRole("button", { name: /10:00/ })).toBeNull());
    expect(within(panel).getByRole("combobox", { name: "Profesional" })).toBeTruthy();
  });
});
