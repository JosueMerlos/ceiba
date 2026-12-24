import { createI18n, type TFunction } from "@ceiba/i18n";
import { beforeAll, describe, expect, it } from "vitest";
import { bandLabel } from "./agenda-bands";
import type { AgendaBlock, ClosedReason } from "./agenda-model";

let t: TFunction<"appointments">;
beforeAll(async () => {
  const i18n = await createI18n({ onMissingKey: "throw", preload: "all" });
  t = i18n.getFixedT(null, "appointments");
});

const DAY = "2026-11-18";
type Absence = Extract<AgendaBlock, { kind: "absence" }>;
const absence = (overrides: Partial<Absence> = {}): Absence => ({
  resourceId: "p1",
  start: `${DAY}T14:00:00`,
  end: `${DAY}T18:00:00`,
  kind: "absence",
  reason: "Cita médica",
  span: "from",
  ...overrides,
});

// Times keep their non-breaking spaces (a time never wraps); the assertions read them as plain spaces.
const label = (...args: Parameters<typeof bandLabel>) =>
  bandLabel(...args)?.replace(/\u00a0/g, " ");

describe("bandLabel", () => {
  it("una ausencia hasta el cierre dice desde cuándo, con su motivo", () => {
    expect(label(absence(), "professional", t)).toBe("Ausente desde las 2:00 p. m. · Cita médica");
  });

  it("en soporte dice que el motivo está oculto, para no parecer una ausencia sin motivo", () => {
    expect(label(absence({ reason: null }), "professional", t, true)).toBe(
      "Ausente desde las 2:00 p. m. · motivo oculto en soporte",
    );
  });

  it("sin motivo no agrega el separador", () => {
    expect(label(absence({ reason: null }), "professional", t)).toBe(
      "Ausente desde las 2:00 p. m.",
    );
    expect(label(absence({ reason: "  " }), "professional", t)).toBe(
      "Ausente desde las 2:00 p. m.",
    );
  });

  it("una ausencia que termina antes del cierre dice de cuándo a cuándo", () => {
    expect(
      label(absence({ end: `${DAY}T16:00:00`, span: "between", reason: null }), "professional", t),
    ).toBe("Ausente de 2:00 p. m. a 4:00 p. m.");
  });

  it("una ausencia de toda la jornada lo dice así", () => {
    expect(label(absence({ span: "allDay", reason: null }), "professional", t)).toBe(
      "Ausente todo el día",
    );
  });

  it("en Recursos es «Fuera de servicio» con la misma forma", () => {
    expect(label(absence({ reason: "Mantenimiento" }), "resource", t)).toBe(
      "Fuera de servicio desde las 2:00 p. m. · Mantenimiento",
    );
  });

  it("una banda cerrada dice por qué: sucursal cerrada o el dueño no atiende", () => {
    const closed = (reason: ClosedReason): AgendaBlock => ({
      resourceId: "p1",
      start: `${DAY}T12:00:00`,
      end: `${DAY}T13:00:00`,
      kind: "closed",
      reason,
    });
    expect(label(closed("branch"), "professional", t)).toBe("Sucursal cerrada");
    expect(label(closed("owner"), "professional", t)).toBe("No atiende");
    expect(label(closed("owner"), "resource", t)).toBe("No disponible");
  });

  it("las horas cerradas sin motivo conocido y el tiempo ocupado no llevan texto", () => {
    expect(
      label(
        {
          resourceId: "p1",
          start: `${DAY}T12:00:00`,
          end: `${DAY}T13:00:00`,
          kind: "closed",
          reason: "unknown",
        },
        "professional",
        t,
      ),
    ).toBeUndefined();
    expect(
      label(
        { resourceId: "p1", start: `${DAY}T12:00:00`, end: `${DAY}T13:00:00`, kind: "busy" },
        "professional",
        t,
      ),
    ).toBeUndefined();
  });
});
