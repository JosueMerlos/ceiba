import { describe, expect, it } from "vitest";
import { scheduleSlot } from "../../../test/fixtures";
import { branchToday, weekTotals } from "./branch-today";

// Monday 2026-12-14 in Managua (UTC−6, no DST).
const MANAGUA = "America/Managua";
const at = (iso: string) => new Date(iso);
const week = [
  scheduleSlot("a", 1, "09:00", "13:00"),
  scheduleSlot("b", 1, "14:00", "18:00"),
  scheduleSlot("c", 6, "09:00", "13:00"),
];

describe("branchToday", () => {
  it("un día con dos franjas: abierta en la primera y cierra a su fin", () => {
    expect(branchToday(week, MANAGUA, at("2026-12-14T16:00:00Z"))).toEqual({
      weekday: 1,
      ranges: [
        ["09:00", "13:00"],
        ["14:00", "18:00"],
      ],
      now: { kind: "open", closesAt: "13:00" },
    });
  });

  it("entre las dos franjas está cerrada y dice cuándo vuelve a abrir", () => {
    expect(branchToday(week, MANAGUA, at("2026-12-14T19:30:00Z")).now).toEqual({
      kind: "closed",
      opensAt: "14:00",
    });
  });

  it("justo a la hora de cierre ya está cerrada y no vuelve a abrir hoy", () => {
    expect(branchToday(week, MANAGUA, at("2026-12-15T00:00:00Z")).now).toEqual({
      kind: "closed",
      opensAt: null,
    });
  });

  it("un día sin franjas: cerrada hoy", () => {
    const today = branchToday(week, MANAGUA, at("2026-12-15T16:00:00Z"));
    expect(today.weekday).toBe(2);
    expect(today.ranges).toEqual([]);
    expect(today.now).toEqual({ kind: "closedToday" });
  });

  it("sin horario: no recibe citas", () => {
    expect(branchToday([], MANAGUA, at("2026-12-14T16:00:00Z")).now).toEqual({
      kind: "noSchedule",
    });
  });

  it("cuando en UTC ya es otro día, usa el día de la sucursal", () => {
    // 2026-12-15 03:00 UTC is still Monday 21:00 in Managua.
    const today = branchToday(week, MANAGUA, at("2026-12-15T03:00:00Z"));
    expect(today.weekday).toBe(1);
    expect(today.now).toEqual({ kind: "closed", opensAt: null });
  });

  it("con horario de verano usa la hora local de ese día", () => {
    const ny = [scheduleSlot("n", 1, "09:00", "17:00")];
    // Monday 2026-07-06, New York is UTC−4: 13:30 UTC is 9:30 local.
    expect(branchToday(ny, "America/New_York", at("2026-07-06T13:30:00Z")).now).toEqual({
      kind: "open",
      closesAt: "17:00",
    });
    // Monday 2026-12-14, New York is UTC−5: 13:30 UTC is 8:30 local.
    expect(branchToday(ny, "America/New_York", at("2026-12-14T13:30:00Z")).now).toEqual({
      kind: "closed",
      opensAt: "09:00",
    });
  });
});

describe("weekTotals", () => {
  it("cuenta los días con franjas y las horas de la semana", () => {
    expect(weekTotals(week)).toEqual({ days: 2, minutes: 12 * 60 });
    expect(weekTotals([])).toEqual({ days: 0, minutes: 0 });
  });
});
