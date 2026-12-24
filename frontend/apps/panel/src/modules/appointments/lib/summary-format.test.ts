import { createI18n, translator } from "@ceiba/i18n";
import { beforeAll, describe, expect, it } from "vitest";
import { summaryFigures, summaryFixture } from "../../../test/summary-backend";
import {
  figureDeltas,
  greetingKey,
  money,
  periodLabel,
  periodNote,
  bucketLabel,
} from "./summary-format";

let t: ReturnType<typeof translator>;
beforeAll(async () => {
  const i18n = await createI18n({ onMissingKey: "throw", preload: "all" });
  t = translator(i18n.getFixedT(null, "appointments"));
});

// es-NI separates with non-breaking spaces; what the screen says is what matters.
const plain = (text: string) => text.replace(/\s+/g, " ");
const deltas = (overrides: Parameters<typeof summaryFixture>[0] = {}) => {
  const { attended, noShows, online, revenue } = figureDeltas(summaryFixture(overrides), t);
  return [attended, noShows, online, revenue].map((text) => plain(text ?? ""));
};

const comparison = (overrides: object) => ({
  ...summaryFixture().comparison,
  ...overrides,
});

describe("variaciones", () => {
  it("compara atendidas, porcentajes e ingresos con el mes anterior a la fecha", () => {
    expect(deltas()).toEqual([
      "+9 % que noviembre a la fecha",
      "−1.2 puntos que el periodo anterior",
      "+6 puntos que el periodo anterior",
      "+11 % que el periodo anterior",
    ]);
  });

  it("un trimestre y un año se nombran a su manera, y uno cerrado no dice «a la fecha»", () => {
    expect(
      deltas({
        period: { ...summaryFixture().period, unit: "quarter", from: "2026-10-01" },
        comparison: comparison({ from: "2026-07-01", through: "2026-09-15" }),
      })[0],
    ).toBe("+9 % que jul – sep a la fecha");
    expect(
      deltas({
        period: { ...summaryFixture().period, unit: "year", in_progress: false },
        comparison: comparison({ from: "2025-01-01", through: "2025-12-31" }),
      })[0],
    ).toBe("+9 % que 2025");
  });

  it("sin citas en el periodo no hay ninguna variación, ni siquiera el primer periodo", () => {
    const figures = summaryFigures({
      attended: 0,
      bookings: 0,
      online_rate: null,
      no_show_rate: null,
    });

    expect(
      deltas({ figures, comparison: comparison({ first_period: true, figures: null }) }),
    ).toEqual(["", "", "", ""]);
  });

  it("el primer periodo con citas lo dice solo en la primera cifra", () => {
    expect(deltas({ comparison: comparison({ first_period: true, figures: null }) })).toEqual([
      "primer mes con datos",
      "",
      "",
      "",
    ]);
  });

  it("distingue un tramo anterior vacío de un periodo anterior vacío", () => {
    const empty = comparison({ figures: null });
    expect(deltas({ comparison: empty })[0]).toBe("sin datos en el mismo tramo anterior");
    expect(
      deltas({ comparison: empty, period: { ...summaryFixture().period, in_progress: false } })[0],
    ).toBe("sin datos en el periodo anterior");
  });

  it("con base cero o porcentajes sin dato no inventa un porcentaje", () => {
    const previous = summaryFigures({
      attended: 0,
      no_show_rate: null,
      revenue: { amount_minor: 0, currency: "NIO" },
    });
    const result = deltas({ comparison: comparison({ figures: previous }) });

    expect(result[0]).toBe("");
    expect(result[1]).toBe("");
    expect(result[3]).toBe("");
    expect(result.join(" ")).not.toMatch(/Infinity|NaN/);
  });

  it("sin cambio lo dice", () => {
    const same = comparison({ figures: summaryFigures() });

    expect(deltas({ comparison: same })).toEqual([
      "igual que noviembre a la fecha",
      "igual que el periodo anterior",
      "igual que el periodo anterior",
      "igual que el periodo anterior",
    ]);
  });
});

describe("periodo", () => {
  const period = (overrides: object) => ({ ...summaryFixture().period, ...overrides });

  it("rotula y anota mes, trimestre y año", () => {
    const month = period({});
    const quarter = period({ unit: "quarter", from: "2026-10-01" });
    const year = period({ unit: "year", from: "2026-01-01" });

    expect([month, quarter, year].map((each) => periodLabel(each))).toEqual([
      "Diciembre 2026",
      "Oct – dic 2026",
      "2026",
    ]);
    expect([month, quarter, year].map((each) => plain(periodNote(each, t)))).toEqual([
      "del 1 al 15 de diciembre",
      "del 1 de octubre al 15 de diciembre",
      "de enero al 15 de diciembre",
    ]);
  });

  it("rotula las barras por día, semana ISO y mes", () => {
    expect(bucketLabel("2026-12-15", "day")).toBe("15");
    expect(bucketLabel("2026-10-01", "week")).toBe("S40");
    expect(bucketLabel("2027-01-01", "week")).toBe("S53");
    expect(bucketLabel("2026-01-01", "month")).toBe("ene");
  });
});

describe("saludo y dinero", () => {
  it("saluda según la hora de la zona de la respuesta", () => {
    const at = (hour: number) => new Date(`2026-12-15T${String(hour).padStart(2, "0")}:00:00Z`);

    expect([at(15), at(20), at(2)].map((now) => greetingKey("America/Managua", now))).toEqual([
      "morning",
      "afternoon",
      "evening",
    ]);
  });

  it("quita los centavos solo cuando son cero", () => {
    expect(money({ amount_minor: 11_245_000, currency: "NIO" })).toBe("C$112,450");
    expect(money({ amount_minor: 11_245_050, currency: "NIO" })).toBe("C$112,450.50");
    expect(money({ amount_minor: 0, currency: "NIO" })).toBe("C$0");
  });
});
