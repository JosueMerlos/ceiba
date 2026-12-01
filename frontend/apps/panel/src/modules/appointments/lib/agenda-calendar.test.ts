import { describe, expect, it } from "vitest";
import type { AgendaViewEvent } from "../components/agenda-view/types";
import { toCalendarResources } from "./agenda-calendar";

const DAY = "2026-11-18";
const booking = (resourceId: string, start: string, end: string) =>
  ({
    id: `${resourceId}${start}`,
    resourceId,
    start: `${DAY}T${start}`,
    end: `${DAY}T${end}`,
  }) as AgendaViewEvent;

const labels = {
  detail: (count: number, hours: number) => `${count} citas · ${hours} h`,
  occupancy: (percent: number) => `Ocupación: ${percent} %`,
};

describe("toCalendarResources", () => {
  // 5 appointments adding up to 6 h, with 9 h of hours that day.
  const luis = [
    booking("luis", "08:00:00", "09:30:00"),
    booking("luis", "09:30:00", "11:00:00"),
    booking("luis", "11:00:00", "12:00:00"),
    booking("luis", "13:00:00", "14:00:00"),
    booking("luis", "14:00:00", "15:00:00"),
  ];

  it("cuenta citas y horas reservadas y calcula la ocupación sobre el horario del día", () => {
    const [column] = toCalendarResources({
      columns: [{ id: "luis", title: "Luis Pérez" }],
      events: luis,
      openMinutesOf: () => 9 * 60,
      kind: "professional",
      labels,
    });

    expect(column).toEqual({
      id: "luis",
      title: "Luis Pérez",
      detail: "5 citas · 6 h",
      kind: "professional",
      occupancy: { percent: 67, label: "Ocupación: 67 %" },
    });
  });

  it("cerrado ese día la barra queda vacía, sin horario conocido no hay barra, y nunca pasa de 100 %", () => {
    const open: Record<string, number | null> = { luis: 0, ana: null, rosa: 60 };
    const [closed, unknown, full] = toCalendarResources({
      columns: [
        { id: "luis", title: "Luis Pérez" },
        { id: "ana", title: "Ana Gómez" },
        { id: "rosa", title: "Rosa Martínez" },
      ],
      events: [...luis, booking("rosa", "08:00:00", "12:00:00")],
      openMinutesOf: (id) => open[id] ?? null,
      kind: "professional",
      labels,
    });

    expect(closed?.occupancy?.percent).toBe(0);
    expect(unknown?.occupancy).toBeUndefined();
    expect(full?.occupancy?.percent).toBe(100);
  });

  it("las horas se redondean a un decimal y una columna sin citas cuenta cero", () => {
    const [ana, rosa] = toCalendarResources({
      columns: [
        { id: "ana", title: "Ana Gómez" },
        { id: "rosa", title: "Rosa Martínez" },
      ],
      events: [booking("ana", "09:00:00", "10:30:00")],
      openMinutesOf: () => 8 * 60,
      kind: "professional",
      labels,
    });

    expect(ana?.detail).toBe("1 citas · 1.5 h");
    expect(rosa?.detail).toBe("0 citas · 0 h");
  });
});
