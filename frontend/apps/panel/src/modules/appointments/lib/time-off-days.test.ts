import { describe, expect, it } from "vitest";
import { asWholeDays, exceedsMaxDuration, startOfDay, wholeDays } from "./time-off-days";

const range = (first: string, last: string, zone: string) => wholeDays(first, last, zone)!;

describe("días completos en la zona de la sucursal", () => {
  it("en Managua, del 11 al 15 de enero va de la medianoche del 11 a la del 16", () => {
    const value = range("2027-01-11", "2027-01-15", "America/Managua");

    expect(value).toEqual({
      starts_at: "2027-01-11T06:00:00.000Z",
      ends_at: "2027-01-16T06:00:00.000Z",
    });
    expect(asWholeDays(value, "America/Managua")).toEqual({
      firstDay: "2027-01-11",
      lastDay: "2027-01-15",
      count: 5,
    });
  });

  it("un cambio de hora dentro del rango no corre los días (Nueva York, 13 al 15 de marzo de 2027)", () => {
    const value = range("2027-03-13", "2027-03-15", "America/New_York");

    expect(value).toEqual({
      starts_at: "2027-03-13T05:00:00.000Z",
      ends_at: "2027-03-16T04:00:00.000Z",
    });
    expect(asWholeDays(value, "America/New_York")?.count).toBe(3);
  });

  it("si la medianoche no existe, el día empieza en su primer instante y no la víspera (Santiago)", () => {
    // Clocks jump from 00:00 to 01:00 on 2026-09-06.
    expect(startOfDay("2026-09-06", "America/Santiago")).toBe("2026-09-06T04:00:00.000Z");
    expect(
      asWholeDays(range("2026-09-06", "2026-09-06", "America/Santiago"), "America/Santiago"),
    ).toEqual({ firstDay: "2026-09-06", lastDay: "2026-09-06", count: 1 });
  });

  it("si la medianoche se repite, el día empieza en la primera (La Habana)", () => {
    expect(startOfDay("2026-11-01", "America/Havana")).toBe("2026-11-01T04:00:00.000Z");
  });

  it("solo es de día completo de inicio de día a inicio de día", () => {
    const hours = (starts_at: string, ends_at: string) =>
      asWholeDays({ starts_at, ends_at }, "America/Managua");

    // 6:00 p. m. to 6:00 p. m.
    expect(hours("2027-01-11T00:00:00.000Z", "2027-01-12T00:00:00.000Z")).toBeNull();
    // Midnight to 11:59 p. m.
    expect(hours("2027-01-11T06:00:00.000Z", "2027-01-12T05:59:00.000Z")).toBeNull();
    // The server may send the same instants without milliseconds.
    expect(hours("2027-01-11T06:00:00Z", "2027-01-12T06:00:00Z")?.count).toBe(1);
  });

  it("un día o una fecha vacíos no dan un intervalo", () => {
    expect(wholeDays("", "2027-01-15", "America/Managua")).toBeNull();
    expect(wholeDays("2027-01-15", "2027-01-11", "America/Managua")).toBeNull();
  });

  it("el límite es de 366 días transcurridos, no de calendario", () => {
    const fits = range("2027-01-01", "2028-01-01", "America/Managua");
    expect(exceedsMaxDuration(fits.starts_at, fits.ends_at)).toBe(false);
    const over = range("2027-01-01", "2028-01-02", "America/Managua");
    expect(exceedsMaxDuration(over.starts_at, over.ends_at)).toBe(true);
    // 366 calendar days that gain an hour.
    const dst = range("2027-11-07", "2028-11-06", "America/New_York");
    expect(exceedsMaxDuration(dst.starts_at, dst.ends_at)).toBe(true);
  });
});
