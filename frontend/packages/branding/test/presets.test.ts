import { describe, expect, it } from "vitest";
import { readSurfaces } from "../src/apply";
import { contrastRatio } from "../src/contrast";
import { BRAND_PRESETS, matchBrandPreset } from "../src/presets";
import { analyzeBranding } from "../src/resolve";

// Written by hand from the milestone's table, not copied from the module.
const EXPECTED = {
  bosque: { fontChoice: "figtree", colors: ["#1D6C4E", "#E3EFE7", "#F3E3B8"] },
  ciruela: { fontChoice: "lora", colors: ["#6B2D5C", "#F3E8EF", "#EBD9B0"] },
  marino: { fontChoice: "nunito", colors: ["#1D4F7A", "#E4EEF6", "#FADBD2"] },
} as const;

type Id = keyof typeof EXPECTED;
const IDS = Object.keys(EXPECTED) as Id[];

const input = (id: Id) => {
  const { fontChoice, colors } = EXPECTED[id];
  return { primaryColor: colors[0], secondaryColor: colors[1], accentColor: colors[2], fontChoice };
};

const preset = (id: Id) => {
  const found = BRAND_PRESETS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`BRAND_PRESETS has no ${id}`);
  return found;
};

const NONE = { primaryColor: null, secondaryColor: null, accentColor: null, fontChoice: null };
// Without the stylesheet readSurfaces returns the fallbacks that surfaces-sync pins to the tokens.
const SURFACES = readSurfaces(document.createElement("div"));

describe("BRAND_PRESETS", () => {
  it("son Bosque, Ciruela y Marino con los colores y la fuente del hito", () => {
    expect(
      BRAND_PRESETS.map(({ id, primaryColor, secondaryColor, accentColor, fontChoice }) => ({
        id,
        fontChoice,
        colors: [primaryColor, secondaryColor, accentColor],
      })),
    ).toEqual(Object.entries(EXPECTED).map(([id, value]) => ({ id, ...value })));
  });

  it.each(IDS)("%s pasa analyzeBranding sin ningún aviso de contraste", (id) => {
    const { vars, notices } = analyzeBranding(preset(id), SURFACES);

    expect(notices).toEqual({ darkText: [], ringFallback: false, unreadable: [] });
    expect(vars["--brand-primary-foreground"]).toBe("var(--palette-kapok-0)");
    expect(vars["--brand-secondary-foreground"]).toBe("var(--palette-kapok-900)");
    expect(vars["--brand-accent-foreground"]).toBe("var(--palette-kapok-900)");
  });

  it("cada principal da al menos 4,5:1 con texto blanco", () => {
    const ratio = (id: Id) => contrastRatio(preset(id).primaryColor, "#FFFFFF");
    for (const id of IDS) expect(ratio(id)).toBeGreaterThanOrEqual(4.5);
    expect(ratio("bosque")).toBeCloseTo(6.35, 1);
    expect(ratio("ciruela")).toBeCloseTo(9.75, 1);
    expect(ratio("marino")).toBeCloseTo(8.57, 1);
  });
});

describe("matchBrandPreset", () => {
  it("reconoce cada estilo con sus valores exactos", () => {
    expect(matchBrandPreset(input("bosque"))).toBe("bosque");
    expect(matchBrandPreset(input("ciruela"))).toBe("ciruela");
    expect(matchBrandPreset(input("marino"))).toBe("marino");
  });

  it("no distingue mayúsculas en los colores", () => {
    const lower = input("marino");
    expect(
      matchBrandPreset({
        ...lower,
        primaryColor: lower.primaryColor.toLowerCase(),
        accentColor: lower.accentColor.toLowerCase(),
      }),
    ).toBe("marino");
  });

  it("una marca sin fuente cuenta como Figtree: los colores de Bosque son Bosque", () => {
    expect(matchBrandPreset({ ...input("bosque"), fontChoice: null })).toBe("bosque");
  });

  it("adversarial: los colores de Ciruela con otra fuente, o un color cambiado en un dígito, son Personalizado", () => {
    expect(matchBrandPreset({ ...input("ciruela"), fontChoice: "nunito" })).toBeNull();
    expect(matchBrandPreset({ ...input("ciruela"), fontChoice: null })).toBeNull();
    expect(matchBrandPreset({ ...input("ciruela"), accentColor: "#EBD9B1" })).toBeNull();
  });

  it("adversarial: una empresa sin marca, o con un color a medio escribir, es Personalizado", () => {
    expect(matchBrandPreset(NONE)).toBeNull();
    expect(matchBrandPreset({ ...input("bosque"), secondaryColor: null })).toBeNull();
  });
});
