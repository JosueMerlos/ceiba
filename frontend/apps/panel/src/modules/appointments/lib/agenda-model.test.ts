import type { components } from "@ceiba/api-client";
import { describe, expect, it } from "vitest";
import {
  NO_RESOURCE,
  closeUnknownHours,
  closedBlocks,
  mergeProfessionalColumns,
  timeRange,
  upcomingArrivals,
  visibleAppointments,
} from "./agenda-model";

type Appointment = components["schemas"]["AgendaAppointment"];
type TimeOff = components["schemas"]["TimeOff"];

const MANAGUA = "America/Managua";
const WEDNESDAY = "2026-11-18";

const appointment = (overrides: Partial<Appointment>): Appointment =>
  ({
    id: "a1",
    branch_id: "b1",
    professional_id: "p1",
    resource_id: null,
    customer_id: "c1",
    customer_name: "Ana Ruiz",
    status: "confirmed",
    starts_at: "2026-11-18T15:00:00.000Z",
    ends_at: "2026-11-18T15:30:00.000Z",
    ...overrides,
  }) as Appointment;

const timeOff = (starts_at: string, ends_at: string, reason: string | null = null): TimeOff =>
  ({ id: "t1", starts_at, ends_at, reason }) as TimeOff;

describe("citas visibles en la grilla", () => {
  it("las canceladas y reprogramadas liberan el hueco y no se dibujan", () => {
    const list = [
      appointment({ id: "a", status: "scheduled" }),
      appointment({ id: "b", status: "cancelled" }),
      appointment({ id: "c", status: "rescheduled" }),
      appointment({ id: "d", status: "no_show" }),
      appointment({ id: "e", status: "completed" }),
      appointment({ id: "f", status: "checked_in" }),
    ];
    expect(visibleAppointments(list).map((item) => item.id)).toEqual(["a", "d", "e", "f"]);
  });
});

describe("columnas de profesionales", () => {
  const person = (id: string, branch_ids: string[]) => ({ id, branch_ids });
  const names: Record<string, string> = { p1: "Rosa", p3: "Ana" };
  const nameOf = (id: string) => names[id] ?? "Profesional";

  it("une los asignados a la sucursal con los que tienen citas aunque ya no estén asignados", () => {
    const columns = mergeProfessionalColumns({
      branchId: "b1",
      professionals: [person("p1", ["b1"]), person("p2", ["b2"])],
      appointments: [appointment({ professional_id: "p3" })],
      nameOf,
    });
    expect(columns).toEqual([
      { id: "p1", title: "Rosa" },
      { id: "p3", title: "Ana" },
    ]);
  });

  it("sin perfil conocido usa el texto de respaldo y no pierde la cita", () => {
    const columns = mergeProfessionalColumns({
      branchId: "b1",
      professionals: [],
      appointments: [appointment({ professional_id: "p9" })],
      nameOf,
    });
    expect(columns).toEqual([{ id: "p9", title: "Profesional" }]);
  });
});

describe("bloqueos", () => {
  const range = { startMinute: 480, endMinute: 1080 };

  it("marca lo cerrado alrededor de las franjas abiertas", () => {
    const blocks = closedBlocks({
      columns: [{ id: "p1", openOn: () => [[540, 720]], branchOpenOn: () => null, timeOffs: [] }],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks).toEqual([
      {
        resourceId: "p1",
        start: "2026-11-18T08:00:00",
        end: "2026-11-18T09:00:00",
        kind: "closed",
        reason: "owner",
      },
      {
        resourceId: "p1",
        start: "2026-11-18T12:00:00",
        end: "2026-11-18T18:00:00",
        kind: "closed",
        reason: "owner",
      },
    ]);
  });

  it("parte el hueco donde cambia el motivo y marca el almuerzo de la sucursal", () => {
    const blocks = closedBlocks({
      columns: [
        {
          id: "p1",
          openOn: () => [
            [540, 720],
            [840, 1020],
          ],
          branchOpenOn: () => [
            [540, 780],
            [840, 1080],
          ],
          timeOffs: [],
        },
      ],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks).toEqual([
      {
        resourceId: "p1",
        start: "2026-11-18T08:00:00",
        end: "2026-11-18T09:00:00",
        kind: "closed",
        reason: "branch",
      },
      {
        resourceId: "p1",
        start: "2026-11-18T12:00:00",
        end: "2026-11-18T13:00:00",
        kind: "closed",
        reason: "owner",
      },
      {
        resourceId: "p1",
        start: "2026-11-18T13:00:00",
        end: "2026-11-18T14:00:00",
        kind: "closed",
        reason: "branch",
      },
      {
        resourceId: "p1",
        start: "2026-11-18T17:00:00",
        end: "2026-11-18T18:00:00",
        kind: "closed",
        reason: "owner",
      },
    ]);
  });

  it("recorta una ausencia de varios días al día visible", () => {
    const blocks = closedBlocks({
      columns: [
        {
          id: "p1",
          openOn: () => [[480, 1080]],
          branchOpenOn: () => null,
          timeOffs: [timeOff("2026-11-17T20:00:00Z", "2026-11-18T16:00:00Z")],
        },
      ],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks).toEqual([
      {
        resourceId: "p1",
        start: "2026-11-18T08:00:00",
        end: "2026-11-18T10:00:00",
        kind: "absence",
        reason: null,
        span: "between",
      },
    ]);
  });

  it("una ausencia que sigue hasta el cierre es «desde», con su motivo", () => {
    const blocks = closedBlocks({
      columns: [
        {
          id: "p1",
          openOn: () => [
            [480, 720],
            [780, 1080],
          ],
          branchOpenOn: () => null,
          // 2:00 p. m. to 7:00 p. m. in Managua (UTC−6): past the 6:00 p. m. closing.
          timeOffs: [timeOff("2026-11-18T20:00:00Z", "2026-11-19T01:00:00Z", "Cita médica")],
        },
      ],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks).toContainEqual({
      resourceId: "p1",
      start: "2026-11-18T14:00:00",
      end: "2026-11-18T18:00:00",
      kind: "absence",
      reason: "Cita médica",
      span: "from",
    });
    // The lunch hour between the two open spans stays a closed band.
    expect(blocks).toContainEqual({
      resourceId: "p1",
      start: "2026-11-18T12:00:00",
      end: "2026-11-18T13:00:00",
      kind: "closed",
      reason: "owner",
    });
  });

  it("una ausencia que cubre toda la jornada abierta es «todo el día», aunque empiece antes del rango", () => {
    const blocks = closedBlocks({
      columns: [
        {
          id: "p1",
          openOn: () => [[540, 1020]],
          branchOpenOn: () => null,
          timeOffs: [timeOff("2026-11-17T12:00:00Z", "2026-11-19T12:00:00Z")],
        },
      ],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks.find((block) => block.kind === "absence")?.span).toBe("allDay");
  });

  it("una ausencia de otro día no bloquea nada", () => {
    const blocks = closedBlocks({
      columns: [
        {
          id: "p1",
          openOn: () => [[480, 1080]],
          branchOpenOn: () => null,
          timeOffs: [timeOff("2026-11-20T15:00:00Z", "2026-11-20T16:00:00Z")],
        },
      ],
      days: [WEDNESDAY],
      timeZone: MANAGUA,
      range,
    });
    expect(blocks).toEqual([]);
  });
});

describe("rango horario visible", () => {
  it("sin datos usa la jornada por defecto", () => {
    expect(timeRange({ openings: [], appointments: [], timeZone: MANAGUA })).toEqual({
      startMinute: 480,
      endMinute: 1080,
    });
  });

  it("se amplía en horas completas para no esconder una cita fuera de horario", () => {
    const range = timeRange({
      openings: [[540, 1020]],
      appointments: [
        appointment({
          starts_at: "2026-11-18T13:20:00.000Z",
          ends_at: "2026-11-19T01:10:00.000Z",
        }),
      ],
      timeZone: MANAGUA,
    });
    expect(range).toEqual({ startMinute: 420, endMinute: 1200 });
  });
});

describe("rango horario nunca vacío", () => {
  it("una cita de duración cero a la hora en punto deja al menos una hora visible", () => {
    const range = timeRange({
      openings: [],
      appointments: [
        appointment({
          starts_at: "2026-11-18T15:00:00.000Z",
          ends_at: "2026-11-18T15:00:00.000Z",
        }),
      ],
      timeZone: MANAGUA,
    });
    expect(range).toEqual({ startMinute: 540, endMinute: 600 });
  });
});

describe("próximas llegadas", () => {
  const now = new Date("2026-11-18T15:00:00.000Z");

  it("conserva a quien llega tarde durante media hora, para poder marcar su llegada", () => {
    const list = [
      appointment({ id: "tarde", starts_at: "2026-11-18T14:40:00.000Z" }),
      appointment({ id: "muy-tarde", starts_at: "2026-11-18T14:20:00.000Z" }),
    ];
    expect(upcomingArrivals(list, now).map((item) => item.id)).toEqual(["tarde"]);
  });

  it("lista por hora las citas por llegar de la próxima hora", () => {
    const list = [
      appointment({ id: "later", starts_at: "2026-11-18T15:40:00.000Z" }),
      appointment({ id: "soon", starts_at: "2026-11-18T15:10:00.000Z", status: "scheduled" }),
      appointment({ id: "edge", starts_at: "2026-11-18T16:00:00.000Z" }),
      appointment({ id: "past", starts_at: "2026-11-18T14:29:00.000Z" }),
      appointment({ id: "here", starts_at: "2026-11-18T15:20:00.000Z", status: "checked_in" }),
      appointment({ id: "gone", starts_at: "2026-11-18T15:20:00.000Z", status: "cancelled" }),
    ];
    expect(upcomingArrivals(list, now).map((item) => item.id)).toEqual(["soon", "later"]);
  });
});

it("expone una columna para las citas sin recurso", () => {
  expect(NO_RESOURCE).toBe("sin-recurso");
});

describe("closeUnknownHours", () => {
  const range = { startMinute: 8 * 60, endMinute: 18 * 60 };
  const DAY = "2026-11-18";

  it("cierra el día entero de quien todavía no tiene horario cargado y respeta lo conocido", () => {
    const known = [
      {
        resourceId: "rosa",
        start: `${DAY}T12:00:00`,
        end: `${DAY}T13:00:00`,
        kind: "closed" as const,
        reason: "owner" as const,
      },
    ];
    expect(
      closeUnknownHours({
        blocks: known,
        ownerIds: ["rosa", "luis"],
        knownIds: new Set(["rosa"]),
        days: [DAY],
        range,
      }),
    ).toEqual([
      ...known,
      {
        resourceId: "luis",
        start: `${DAY}T08:00:00`,
        end: `${DAY}T18:00:00`,
        kind: "closed",
        reason: "unknown",
      },
    ]);
  });

  it("con todo conocido devuelve los mismos bloques", () => {
    const blocks = [
      {
        resourceId: "luis",
        start: `${DAY}T08:00:00`,
        end: `${DAY}T09:00:00`,
        kind: "closed" as const,
        reason: "owner" as const,
      },
    ];
    expect(
      closeUnknownHours({
        blocks,
        ownerIds: ["luis"],
        knownIds: new Set(["luis"]),
        days: [DAY],
        range,
      }),
    ).toBe(blocks);
  });

  it("sin nada conocido cierra cada día de cada fila (adversarial)", () => {
    expect(
      closeUnknownHours({
        blocks: [],
        ownerIds: ["luis"],
        knownIds: new Set(),
        days: [DAY, "2026-11-19"],
        range,
      }),
    ).toHaveLength(2);
  });
});
