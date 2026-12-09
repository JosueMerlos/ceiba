import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RECEPTION_PERMISSIONS,
  agendaAppointment,
  agendaBackend,
} from "../../../test/agenda-backend";
import { branch, ids, meFixture } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { signedInBackend } from "../../../test/server";
import {
  agendaHandlers,
  type AgendaDropInfo,
} from "../components/agenda-view/adapters/event-calendar";
import type * as EventCalendarModule from "../components/agenda-view/adapters/event-calendar";
import type { AgendaViewProps } from "../components/agenda-view/types";

// The calendar needs layout that jsdom does not have: this stub keeps what the page hands it, and the tests drive the
// adapter's real handlers with those props, the way the library calls them.
const drawn = vi.hoisted(() => ({ props: null as AgendaViewProps | null }));
vi.mock("../components/agenda-view/adapters/event-calendar", async (importOriginal) => {
  const actual = await importOriginal<typeof EventCalendarModule>();
  return {
    ...actual,
    default: (props: AgendaViewProps) => {
      drawn.props = props;
      return <div data-testid="agenda-stub" />;
    },
  };
});

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const asReception = () =>
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: RECEPTION_PERMISSIONS }),
    branches: [centro],
  });

// Monday to Friday 9:00–13:00 and 14:00–18:00; the weekend closed.
const weekdays = [1, 2, 3, 4, 5];
const branchWeek = weekdays.flatMap((weekday) => [
  { id: `b${weekday}a`, weekday, starts_at_local: "09:00", ends_at_local: "13:00" },
  { id: `b${weekday}b`, weekday, starts_at_local: "14:00", ends_at_local: "18:00" },
]);
const fullDays = (owner: string) =>
  weekdays.map((weekday) => ({
    id: `${owner}${weekday}`,
    weekday,
    starts_at_local: "09:00",
    ends_at_local: "18:00",
  }));

// Tuesday 17 November 2026, 10:00 in Managua.
beforeEach(() => {
  drawn.props = null;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-17T16:00:00.000Z") });
});
afterEach(() => vi.useRealTimers());

/** The library hands the handlers Dates whose local fields are the branch's wall clock. */
const local = (day: number, hours: number, minutes = 0) => new Date(2026, 10, day, hours, minutes);

/** The props once the hours have arrived and the bands are drawn. */
async function drawnAgenda() {
  return waitFor(() => {
    const props = drawn.props;
    expect(props?.blocks.some((block) => block.kind === "closed")).toBe(true);
    return props!;
  });
}

/** A drag as the library runs it: the constraint on the last position, the stop, and the drop only when allowed. */
function dragAndDrop(info: AgendaDropInfo) {
  const handlers = agendaHandlers(() => drawn.props!);
  const allowed = handlers.dragConstraint(info);
  handlers.eventDragStop();
  if (allowed) handlers.eventDrop(info);
}

const dropOf = (
  start: Date,
  minutes: number,
  revert = vi.fn(),
  resourceId: string | null = "p1",
): AgendaDropInfo & { revert: typeof revert } => ({
  event: { id: "cita-1", start, end: new Date(start.getTime() + minutes * 60_000) },
  oldEvent: { resourceIds: ["p1"] },
  newResource: resourceId === null ? null : { id: resourceId },
  revert,
});

const click = (date: Date, resourceId: string | null = "p1") =>
  agendaHandlers(() => drawn.props!).dateClick({
    date,
    resource: resourceId === null ? null : { id: resourceId },
  });

const bookingDialog = () => screen.queryByRole("dialog", { name: "Nueva cita" });

describe("Agenda: no se ofrece el pasado", () => {
  it("con ayer en pantalla, un clic no abre Nueva cita y soltar una cita la devuelve sin petición", async () => {
    asReception();
    const backend = agendaBackend({
      branchSchedule: branchWeek,
      professionalSchedules: { p1: fullDays("p"), p2: fullDays("q") },
      appointments: [
        agendaAppointment({
          starts_at: "2026-11-16T16:00:00.000Z",
          ends_at: "2026-11-16T16:45:00.000Z",
        }),
      ],
    });
    await renderApp({ route: "/agenda?date=2026-11-16" });
    await drawnAgenda();

    click(local(16, 15));
    const revert = vi.fn();
    dragAndDrop(dropOf(local(16, 15, 30), 45, revert));

    expect(await screen.findByText("No se puede agendar en el pasado.")).toBeTruthy();
    expect(bookingDialog()).toBeNull();
    expect(backend.writes).toEqual([]);
  });

  it("hoy, un clic en una hora ya pasada no abre Nueva cita y en una hora por venir sí", async () => {
    asReception();
    agendaBackend({
      branchSchedule: branchWeek,
      professionalSchedules: { p1: fullDays("p"), p2: fullDays("q") },
    });
    await renderApp({ route: "/agenda?date=2026-11-17" });
    await drawnAgenda();

    click(local(17, 9, 15));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bookingDialog()).toBeNull();

    click(local(17, 11));
    expect(await screen.findByRole("dialog", { name: "Nueva cita" })).toBeTruthy();
  });
});

describe("Agenda: soltar mira la cita entera", () => {
  it("una cita de 60 min soltada a las 12:30 cruza el cierre de la 1:00 y vuelve sin petición; a las 12:00 sí se mueve", async () => {
    asReception();
    const backend = agendaBackend({
      branchSchedule: branchWeek,
      professionalSchedules: { p1: fullDays("p"), p2: fullDays("q") },
      appointments: [
        agendaAppointment({
          starts_at: "2026-11-18T16:00:00.000Z",
          ends_at: "2026-11-18T17:00:00.000Z",
        }),
      ],
    });
    await renderApp({ route: "/agenda?date=2026-11-18" });
    await drawnAgenda();

    const crossing = vi.fn();
    dragAndDrop(dropOf(local(18, 12, 30), 60, crossing));
    expect(await screen.findByText("No se puede agendar en un horario cerrado.")).toBeTruthy();
    expect(backend.writes).toEqual([]);

    dragAndDrop(dropOf(local(18, 12), 60));
    await waitFor(() =>
      expect(backend.writes.map((write) => write.action)).toEqual(["reschedule"]),
    );
  });

  it("una cita de 60 min soltada a las 5:30 p. m. termina después del cierre de las 6:00 y vuelve sin petición", async () => {
    asReception();
    const backend = agendaBackend({
      branchSchedule: branchWeek,
      professionalSchedules: { p1: fullDays("p"), p2: fullDays("q") },
      appointments: [
        agendaAppointment({
          starts_at: "2026-11-18T16:00:00.000Z",
          ends_at: "2026-11-18T17:00:00.000Z",
        }),
      ],
    });
    await renderApp({ route: "/agenda?date=2026-11-18" });
    await drawnAgenda();

    const revert = vi.fn();
    dragAndDrop(dropOf(local(18, 17, 30), 60, revert));

    expect(await screen.findByText("No se puede agendar en un horario cerrado.")).toBeTruthy();
    expect(backend.writes).toEqual([]);
  });
});

describe("Agenda: Semana de un profesional", () => {
  it("un clic o un soltar sobre el almuerzo de la sucursal o el sábado no hace nada; en un hueco libre sí", async () => {
    asReception();
    const backend = agendaBackend({
      branchSchedule: branchWeek,
      professionalSchedules: { p1: fullDays("p"), p2: fullDays("q") },
      appointments: [
        agendaAppointment({
          starts_at: "2026-11-19T16:00:00.000Z",
          ends_at: "2026-11-19T16:45:00.000Z",
        }),
      ],
    });
    await renderApp({ route: "/agenda?date=2026-11-18&view=week&pro=p1" });
    const props = await drawnAgenda();
    expect(props.mode).toBe("week");

    click(local(19, 13, 30), null);
    click(local(21, 10), null);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(bookingDialog()).toBeNull();

    dragAndDrop(dropOf(local(19, 13, 15), 45, vi.fn(), null));
    dragAndDrop(dropOf(local(21, 10), 45, vi.fn(), null));
    expect(
      await screen.findAllByText("No se puede agendar en un horario cerrado."),
    ).not.toHaveLength(0);
    expect(backend.writes).toEqual([]);

    click(local(19, 15), null);
    expect(await screen.findByRole("dialog", { name: "Nueva cita" })).toBeTruthy();
  });
});
