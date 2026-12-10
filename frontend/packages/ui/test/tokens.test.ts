import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Three-layer model: primitive (--palette-*) -> semantic (shadcn/ui names, with --brand-* as the brand layer overridden
// per company) -> component (--button-*, --input-*...).
const css = readFileSync(join(import.meta.dirname, "../src/styles/tokens.css"), "utf8");

const declarations = new Map<string, string>();
for (const match of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
  declarations.set(match[1]!, match[2]!.trim().replace(/\s+/g, " "));
}

/** Follows var(--x) chains down to a final value (#hex). */
function resolve(name: string): string {
  let value = declarations.get(name);
  if (value === undefined) throw new Error(`token ${name} no definido`);
  for (let guard = 0; guard < 10; guard += 1) {
    const reference = /^var\((--[\w-]+)\)$/.exec(value);
    if (!reference) return value;
    value = declarations.get(reference[1]!);
    if (value === undefined) throw new Error(`token ${reference[1]} no definido`);
  }
  throw new Error(`ciclo en ${name}`);
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(resolve(foreground)), luminance(resolve(background))].sort(
    (a, b) => b - a,
  ) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe("capa de marca: --brand-*", () => {
  const brand = [
    "--brand-primary",
    "--brand-primary-foreground",
    "--brand-secondary",
    "--brand-secondary-foreground",
    "--brand-accent",
    "--brand-accent-foreground",
    "--brand-font",
  ];

  it("define un valor por defecto para cada variable de marca (ADR-0025)", () => {
    for (const name of brand) expect(declarations.has(name), name).toBe(true);
  });

  it("los defaults de marca salen de la paleta primitiva, sin valores sueltos", () => {
    for (const name of brand.filter((item) => item !== "--brand-font")) {
      expect(declarations.get(name), name).toMatch(/^var\(--palette-[\w-]+\)$/);
    }
  });
});

describe("capa semántica: nombres de shadcn/ui", () => {
  const semantic = [
    "--background",
    "--foreground",
    "--card",
    "--card-foreground",
    "--popover",
    "--popover-foreground",
    "--primary",
    "--primary-foreground",
    "--secondary",
    "--secondary-foreground",
    "--muted",
    "--muted-foreground",
    "--accent",
    "--accent-foreground",
    "--destructive",
    "--destructive-foreground",
    "--border",
    "--input",
    "--ring",
    "--radius",
  ];

  it("conserva todos los nombres de shadcn/ui", () => {
    for (const name of semantic) expect(declarations.has(name), name).toBe(true);
  });

  it("--primary y --secondary leen de la capa de marca (así M2.04 cambia el tema sin tocar componentes)", () => {
    expect(declarations.get("--primary")).toBe("var(--brand-primary)");
    expect(declarations.get("--primary-foreground")).toBe("var(--brand-primary-foreground)");
    expect(declarations.get("--secondary")).toBe("var(--brand-secondary)");
    expect(declarations.get("--secondary-foreground")).toBe("var(--brand-secondary-foreground)");
  });

  it("expone el acento de marca como --highlight (--accent conserva el rol de shadcn: superficie al pasar el cursor)", () => {
    expect(declarations.get("--highlight")).toBe("var(--brand-accent)");
    expect(declarations.get("--highlight-foreground")).toBe("var(--brand-accent-foreground)");
  });
});

describe("capa de componente", () => {
  it("los tokens de componente solo referencian la capa semántica", () => {
    const component = [...declarations].filter(([name]) =>
      /^--((button|input|dialog|nav)-|sidebar-width)/.test(name),
    );

    expect(component.length).toBeGreaterThan(5);
    for (const [name, value] of component) {
      expect(value, name).not.toMatch(/--palette-|--brand-|#[0-9a-f]{3,8}/i);
    }
  });
});

describe("contraste WCAG AA (4.5:1) de los pares por defecto", () => {
  const pairs: [string, string][] = [
    ["--foreground", "--background"],
    ["--card-foreground", "--card"],
    ["--popover-foreground", "--popover"],
    ["--primary-foreground", "--primary"],
    ["--secondary-foreground", "--secondary"],
    ["--muted-foreground", "--muted"],
    ["--muted-foreground", "--background"],
    ["--highlight-foreground", "--highlight"],
    ["--destructive-foreground", "--destructive"],
    ["--sidebar-foreground", "--sidebar"],
    ["--sidebar-foreground", "--sidebar-accent"],
    ["--sidebar-accent-foreground", "--sidebar-accent"],
    ["--sidebar-accent-foreground", "--sidebar"],
    ["--sidebar-primary-foreground", "--sidebar-primary"],
    ["--muted-foreground", "--sidebar"],
    ["--override-foreground", "--override"],
    ["--warning-foreground", "--warning"],
  ];

  it.each(pairs)("%s sobre %s", (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});

// WCAG 1.4.11: UI components and their states need 3:1 against the adjacent background.
describe("contraste no textual (3:1)", () => {
  const pairs: [string, string][] = [
    ["--input", "--card"],
    ["--input", "--background"],
    ["--ring", "--background"],
    ["--ring", "--card"],
    ["--nav-item-active-indicator", "--card"],
    ["--sidebar-ring", "--sidebar"],
    ["--sidebar-ring", "--sidebar-accent"],
    ["--sidebar-primary", "--sidebar"],
  ];

  it.each(pairs)("%s sobre %s", (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
  });
});

describe("marca re-alcanzable en un contenedor (ADR-0031, vista previa de M2.04)", () => {
  it("la capa semántica se declara en :root Y en [data-brand-scope]", () => {
    expect(css).toMatch(/:root,\s*\[data-brand-scope\]\s*\{[^}]*--primary:/s);
  });

  it("--ring sigue a la marca", () => {
    expect(declarations.get("--ring")).toBe("var(--brand-primary)");
  });
});

describe("marco y hoja: --sidebar-* y hoja blanca", () => {
  const sidebar = [
    "--sidebar",
    "--sidebar-foreground",
    "--sidebar-border",
    "--sidebar-accent",
    "--sidebar-accent-foreground",
    "--sidebar-primary",
    "--sidebar-primary-foreground",
    "--sidebar-ring",
  ];

  it("la hoja es blanca: --background resuelve a #ffffff", () => {
    expect(resolve("--background")).toBe("#ffffff");
  });

  it("el marco es el tinte verdoso de la primitiva kapok-50, y el ítem activo es blanco", () => {
    expect(resolve("--sidebar")).toBe("#f2f4ef");
    expect(resolve("--sidebar-accent")).toBe("#ffffff");
  });

  it("define toda la familia --sidebar-* de shadcn/ui", () => {
    for (const name of sidebar) expect(declarations.has(name), name).toBe(true);
  });

  it("--sidebar-primary y --sidebar-ring siguen a la marca, como --primary y --ring", () => {
    expect(declarations.get("--sidebar-primary")).toBe("var(--brand-primary)");
    expect(declarations.get("--sidebar-primary-foreground")).toBe(
      "var(--brand-primary-foreground)",
    );
    expect(declarations.get("--sidebar-ring")).toBe("var(--brand-primary)");
  });

  it("el riel contraído mide 60 px", () => {
    expect(declarations.get("--sidebar-width-collapsed")).toBe("3.75rem");
  });

  it("la familia se declara también en [data-brand-scope]", () => {
    expect(css).toMatch(/:root,\s*\[data-brand-scope\]\s*\{[^}]*--sidebar:/s);
  });

  it("theme.css expone bg-sidebar y las demás utilidades de la familia", () => {
    const theme = readFileSync(join(import.meta.dirname, "../src/styles/theme.css"), "utf8");
    for (const name of sidebar) {
      expect(theme, name).toContain(`--color-${name.slice(2)}: var(${name});`);
    }
  });
});

describe("valor propio de una sucursal: --override", () => {
  it("tiene nombre propio (no reutiliza los --appointment-*) y lee de la paleta", () => {
    for (const name of ["--override", "--override-foreground"]) {
      expect(declarations.get(name), name).toMatch(/^var\(--palette-/);
    }
  });

  it("theme.css expone bg-override y text-override-foreground", () => {
    const theme = readFileSync(join(import.meta.dirname, "../src/styles/theme.css"), "utf8");
    expect(theme).toContain("--color-override: var(--override);");
    expect(theme).toContain("--color-override-foreground: var(--override-foreground);");
  });
});

describe("aviso que pide atención sin ser un error: --warning", () => {
  it("lee de la paleta y theme.css expone bg-warning y text-warning-foreground", () => {
    const theme = readFileSync(join(import.meta.dirname, "../src/styles/theme.css"), "utf8");
    for (const name of ["--warning", "--warning-foreground"]) {
      expect(declarations.get(name), name).toMatch(/^var\(--palette-/);
    }
    expect(theme).toContain("--color-warning: var(--warning);");
    expect(theme).toContain("--color-warning-foreground: var(--warning-foreground);");
  });
});

describe("estados de la cita (ADR-0032): se distinguen por luminosidad, no solo por tono", () => {
  const states = ["pending", "confirmed", "arrived", "done", "missed"];
  const surface = (state: string) => luminance(resolve(`--appointment-${state}-bg`));
  const text = (state: string) => luminance(resolve(`--appointment-${state}-fg`));

  it.each(states)("el texto de %s cumple 4.5:1 sobre su fondo", (state) => {
    expect(
      contrast(`--appointment-${state}-fg`, `--appointment-${state}-bg`),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("confirmada es la superficie más clara y llegó, la más oscura", () => {
    for (const state of ["pending", "done"]) {
      expect(surface("confirmed")).toBeGreaterThan(surface(state));
      expect(surface(state) - surface("arrived")).toBeGreaterThan(0.1);
    }
  });

  it("no asistió se separa en luminosidad de todos los demás", () => {
    for (const state of states.filter((item) => item !== "missed")) {
      expect(Math.abs(surface("missed") - surface(state))).toBeGreaterThan(0.05);
    }
  });

  it("completada apaga el texto frente a confirmada", () => {
    expect(text("done")).toBeGreaterThan(text("confirmed"));
  });

  it("los estados leen de la paleta, sin valores sueltos", () => {
    for (const state of states) {
      for (const part of ["bg", "fg", "border", "dot"]) {
        expect(declarations.get(`--appointment-${state}-${part}`)).toMatch(/^var\(--palette-/);
      }
    }
  });
});
