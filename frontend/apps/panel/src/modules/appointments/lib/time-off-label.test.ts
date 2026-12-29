import { createI18n } from "@ceiba/i18n";
import { describe, expect, it } from "vitest";
import { timeOffLabel } from "./time-off-label";

const zone = "America/Managua";
const TODAY = "2026-12-28";

const label = async (starts_at: string, ends_at: string) => {
  const i18n = await createI18n({ onMissingKey: "throw", preload: "all" });
  // Times carry non-breaking spaces: plain ones read better in the expectations.
  return timeOffLabel(
    { starts_at, ends_at },
    zone,
    TODAY,
    i18n.getFixedT(null, "appointments"),
  ).replaceAll("\u00a0", " ");
};

describe("timeOffLabel", () => {
  it("un día completo y varios", async () => {
    expect(await label("2026-12-31T06:00:00Z", "2027-01-01T06:00:00Z")).toBe(
      "Jue 31 dic, todo el día",
    );
    expect(await label("2027-01-11T06:00:00Z", "2027-01-16T06:00:00Z")).toBe(
      "Lun 11 al vie 15 ene, 5 días",
    );
    expect(await label("2026-12-30T06:00:00Z", "2027-01-03T06:00:00Z")).toBe(
      "Mié 30 dic al sáb 2 ene, 4 días",
    );
  });

  it("por horas, en un día o en varios", async () => {
    expect(await label("2026-12-25T15:00:00Z", "2026-12-25T18:00:00Z")).toBe(
      "Vie 25 dic, de 9:00 a. m. a 12:00 p. m.",
    );
    expect(await label("2026-12-25T15:00:00Z", "2026-12-28T23:00:00Z")).toBe(
      "Vie 25 dic, 9:00 a. m. a lun 28 dic, 5:00 p. m.",
    );
  });

  it("una ausencia fuera del horario conserva sus horas", async () => {
    expect(await label("2026-12-26T02:00:00Z", "2026-12-26T03:30:00Z")).toBe(
      "Vie 25 dic, de 8:00 p. m. a 9:30 p. m.",
    );
  });

  it("el año aparece solo en una fecha a más de 180 días de hoy", async () => {
    expect(await label("2027-08-02T06:00:00Z", "2027-08-03T06:00:00Z")).toBe(
      "Lun 2 ago 2027, todo el día",
    );
    expect(await label("2026-01-05T06:00:00Z", "2026-01-07T06:00:00Z")).toBe(
      "Lun 5 al mar 6 ene 2026, 2 días",
    );
  });
});
