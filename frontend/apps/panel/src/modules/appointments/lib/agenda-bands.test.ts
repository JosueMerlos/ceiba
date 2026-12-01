import { createI18n } from "@ceiba/i18n";
import type { TFunction } from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import { bandLabel } from "./agenda-bands";
import type { AgendaBlock } from "./agenda-model";

let t: TFunction;
beforeAll(async () => {
  const i18n = await createI18n({ onMissingKey: "throw", preload: "all" });
  t = i18n.getFixedT(null, "appointments");
});

const DAY = "2026-11-18";
const absence = (overrides: Partial<AgendaBlock> = {}): AgendaBlock => ({
  resourceId: "p1",
  start: `${DAY}T14:00:00`,
  end: `${DAY}T18:00:00`,
  kind: "absence",
  reason: "Cita médica",
  span: "from",
  ...overrides,
});

describe("bandLabel", () => {
  it("una ausencia hasta el cierre dice desde cuándo, con su motivo", () => {
    expect(bandLabel(absence(), "professional", t)).toBe(
      "Ausente desde las 2:00 p. m. · Cita médica",
    );
  });

  it("sin motivo no agrega el separador", () => {
    expect(bandLabel(absence({ reason: null }), "professional", t)).toBe(
      "Ausente desde las 2:00 p. m.",
    );
    expect(bandLabel(absence({ reason: "  " }), "professional", t)).toBe(
      "Ausente desde las 2:00 p. m.",
    );
  });

  it("una ausencia que termina antes del cierre dice de cuándo a cuándo", () => {
    expect(
      bandLabel(absence({ end: `${DAY}T16:00:00`, span: "between", reason: null }), "professional", t),
    ).toBe("Ausente de 2:00 p. m. a 4:00 p. m.");
  });

  it("una ausencia de toda la jornada lo dice así", () => {
    expect(bandLabel(absence({ span: "allDay", reason: null }), "professional", t)).toBe(
      "Ausente todo el día",
    );
  });

  it("en Recursos es «Fuera de servicio» con la misma forma", () => {
    expect(bandLabel(absence({ reason: "Mantenimiento" }), "resource", t)).toBe(
      "Fuera de servicio desde las 2:00 p. m. · Mantenimiento",
    );
  });

  it("las horas cerradas (y un bloque sin tipo) no llevan texto", () => {
    expect(
      bandLabel({ resourceId: "p1", start: `${DAY}T12:00:00`, end: `${DAY}T13:00:00`, kind: "closed" }, "professional", t),
    ).toBeUndefined();
    expect(
      bandLabel({ resourceId: "p1", start: `${DAY}T12:00:00`, end: `${DAY}T13:00:00` }, "professional", t),
    ).toBeUndefined();
  });
});
