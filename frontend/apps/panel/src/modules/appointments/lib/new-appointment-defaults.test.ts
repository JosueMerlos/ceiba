import { describe, expect, it } from "vitest";
import { newAppointmentProfessional } from "./new-appointment-defaults";

const professionals = [{ id: "rosa" }, { id: "luis" }];
const at10 = "2026-11-18T16:00:00.000Z";
const base = { weekProfessionalId: null, professionals };

describe("profesional inicial de una cita nueva", () => {
  it("en la vista por profesional toma el de la columna clicada", () => {
    const slot = { startsAt: at10, resourceId: "luis" };
    expect(newAppointmentProfessional({ ...base, mode: "professionals", slot })).toBe("luis");
  });

  it("desde el botón parte de «Cualquiera»", () => {
    expect(newAppointmentProfessional({ ...base, mode: "professionals", slot: null })).toBeNull();
  });

  it("en la semana de un profesional propone a ese profesional, desde la grilla o desde el botón", () => {
    for (const slot of [{ startsAt: at10, resourceId: null }, null]) {
      expect(
        newAppointmentProfessional({ ...base, mode: "week", slot, weekProfessionalId: "luis" }),
      ).toBe("luis");
    }
  });

  it("en la vista por recurso la columna es un sillón, no un profesional: parte de «Cualquiera»", () => {
    const slot = { startsAt: at10, resourceId: "sillon-1" };
    expect(newAppointmentProfessional({ ...base, mode: "resources", slot })).toBeNull();
  });

  it("una columna o semana de alguien que no se puede reservar no se propone (adversarial)", () => {
    const slot = { startsAt: at10, resourceId: "pausado" };
    expect(newAppointmentProfessional({ ...base, mode: "professionals", slot })).toBeNull();
    expect(
      newAppointmentProfessional({
        ...base,
        mode: "week",
        slot: null,
        weekProfessionalId: "pausado",
      }),
    ).toBeNull();
  });
});
