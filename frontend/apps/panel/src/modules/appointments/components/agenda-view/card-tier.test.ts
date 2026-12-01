import { describe, expect, it } from "vitest";
import { cardHeight, cardTier, HOUR_HEIGHT } from "./card-tier";

describe("cardTier", () => {
  it("en cómoda: 15 min línea mínima, 30 min cliente, 45 min cliente y servicio, 60 min además la hora", () => {
    expect(cardTier(15, "comfortable")).toBe("mini");
    expect(cardTier(30, "comfortable")).toBe("name");
    expect(cardTier(45, "comfortable")).toBe("two");
    expect(cardTier(60, "comfortable")).toBe("full");
  });

  it("en compacta la misma cita es más baja: 45 min solo el cliente y 60 min cliente y servicio", () => {
    expect(cardTier(45, "compact")).toBe("name");
    expect(cardTier(60, "compact")).toBe("two");
    expect(cardTier(90, "compact")).toBe("full");
  });

  it("decide por la altura en píxeles, con los bordes exactos de cada nivel", () => {
    expect(cardHeight(60, "comfortable")).toBe(60);
    expect(cardHeight(45, "compact")).toBe(32);
    // Three lines need 52 px: 52 min in comfortable are 55.5 − 4 ≈ 51.5 px, 53 min ≈ 52.5 px.
    expect(cardTier(52, "comfortable")).toBe("two");
    expect(cardTier(53, "comfortable")).toBe("full");
    // 38 px for two lines and 22 px for the name.
    expect(cardTier(39, "comfortable")).toBe("name");
    expect(cardTier(40, "comfortable")).toBe("two");
    expect(cardTier(24, "comfortable")).toBe("mini");
    expect(cardTier(25, "comfortable")).toBe("name");
  });

  it("una duración nula o negativa nunca rompe: queda en la línea mínima", () => {
    expect(cardTier(0, "compact")).toBe("mini");
    expect(cardTier(-30, "comfortable")).toBe("mini");
  });

  it("la hora mide 64 px en cómoda (la de la semana) y 48 px en compacta", () => {
    expect(HOUR_HEIGHT).toEqual({ comfortable: 64, compact: 48 });
  });
});
