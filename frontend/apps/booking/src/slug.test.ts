import { describe, expect, it } from "vitest";
import { slugFromPath } from "./slug";

describe("slugFromPath", () => {
  it("decodifica el slug de /c/:slug", () => {
    expect(slugFromPath("/c/salon%20estilo")).toBe("salon estilo");
  });

  it("una codificación malformada no lanza: devuelve el segmento tal cual", () => {
    expect(() => slugFromPath("/c/%E0%A4")).not.toThrow();
    expect(slugFromPath("/c/%E0%A4")).toBe("%E0%A4");
  });

  it("sin empresa en la ruta no hay slug", () => {
    expect([slugFromPath("/c/"), slugFromPath("/")]).toEqual([null, null]);
  });
});
