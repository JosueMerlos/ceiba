import { describe, expect, test } from "vitest";
import {
  capableProfessionals,
  dayStrip,
  effectiveServices,
  initials,
  localDay,
  missingDetails,
  nextFreeSlot,
  splitByNoon,
  summarize,
  todayHours,
} from "./model";
import { page } from "../test/fixtures";

const TZ = "America/Managua";

describe("servicios y profesionales", () => {
  test("los precios y duraciones de la sucursal pisan los del servicio", () => {
    const services = effectiveServices(page, "branch-centro");

    expect(services.find((s) => s.id === "dye")).toMatchObject({
      durationMinutes: 90,
      priceMinor: 110_000,
    });
    expect(services.find((s) => s.id === "cut")).toMatchObject({
      durationMinutes: 45,
      priceMinor: 35_000,
    });
    expect(summarize(services.filter((s) => s.id !== "nails"))).toEqual({
      count: 2,
      minutes: 135,
      priceMinor: 145_000,
    });
  });

  test("solo aparecen quienes hacen TODOS los servicios elegidos, en la sucursal elegida", () => {
    expect(capableProfessionals(page, "branch-centro", ["cut", "dye"]).map((p) => p.id)).toEqual([
      "rosa",
      "ana",
    ]);
    expect(capableProfessionals(page, "branch-centro", ["cut"]).map((p) => p.id)).toEqual([
      "rosa",
      "ana",
      "luis",
    ]);
    expect(capableProfessionals(page, "branch-altamira", ["cut"]).map((p) => p.id)).toEqual([
      "luis",
    ]);
  });

  test("dos servicios que nadie hace juntos dejan la lista vacía", () => {
    expect(capableProfessionals(page, "branch-centro", ["dye", "nails"])).toEqual([]);
  });

  test("iniciales de una o varias palabras", () => {
    expect([initials("Rosa Martínez"), initials("Cher"), initials("  ana  de la  o ")]).toEqual([
      "RM",
      "C",
      "AO",
    ]);
  });
});

describe("días y horas en la zona de la sucursal", () => {
  test("el día local de un instante no depende de la zona del navegador", () => {
    // 2026-12-10T05:30Z is still the 9th in Managua (UTC-6).
    expect(localDay("2026-12-10T05:30:00Z", TZ)).toBe("2026-12-09");
  });

  test("la tira tiene 14 días desde hoy y marca cerrados los días sin horario", () => {
    const strip = dayStrip("2026-12-09", page.branches[0]!.weekly_hours);

    expect(strip).toHaveLength(14);
    expect(strip[0]).toMatchObject({ day: "2026-12-09", today: true, closed: false });
    expect(strip[4]).toMatchObject({ day: "2026-12-13", today: false, closed: true });
    expect(strip[13]!.day).toBe("2026-12-22");
  });

  test("las 11:59 van a la mañana y las 12:00 a la tarde, en la hora de la sucursal", () => {
    const slots = [
      {
        starts_at: "2026-12-10T17:59:00Z",
        ends_at: "x",
        professional_id: "rosa",
        resource_id: null,
      },
      {
        starts_at: "2026-12-10T18:00:00Z",
        ends_at: "x",
        professional_id: "rosa",
        resource_id: null,
      },
    ];

    const { morning, afternoon } = splitByNoon(slots, TZ);

    expect([morning.map((s) => s.starts_at), afternoon.map((s) => s.starts_at)]).toEqual([
      ["2026-12-10T17:59:00Z"],
      ["2026-12-10T18:00:00Z"],
    ]);
  });

  test("la siguiente hora libre es la primera de un día posterior; sin ninguna, nada", () => {
    const slots = [
      {
        starts_at: "2026-12-10T15:00:00Z",
        ends_at: "x",
        professional_id: "rosa",
        resource_id: null,
      },
      {
        starts_at: "2026-12-14T21:00:00Z",
        ends_at: "x",
        professional_id: "rosa",
        resource_id: null,
      },
      {
        starts_at: "2026-12-14T15:00:00Z",
        ends_at: "x",
        professional_id: "rosa",
        resource_id: null,
      },
    ];

    expect(nextFreeSlot(slots, "2026-12-12", TZ)?.starts_at).toBe("2026-12-14T15:00:00Z");
    expect(nextFreeSlot(slots, "2026-12-14", TZ)).toBeNull();
  });

  test("el horario de hoy de la sucursal: de la primera apertura al último cierre, o cerrado", () => {
    const hours = page.branches[0]!.weekly_hours;

    expect(todayHours(hours, "2026-12-09")).toEqual({ opens: "08:00", closes: "18:00" });
    expect(todayHours(hours, "2026-12-13")).toBeNull();
  });
});

describe("datos del visitante", () => {
  test("lo que falta, en el orden del formulario", () => {
    expect(missingDetails({ name: "M", phone: "8877", email: "mal@" })).toEqual([
      "name",
      "phone",
      "email",
    ]);
    expect(missingDetails({ name: "Mariela", phone: "88772210", email: "" })).toEqual([]);
    expect(missingDetails({ name: " Mariela ", phone: "88772210", email: "m@correo.com" })).toEqual(
      [],
    );
  });
});
