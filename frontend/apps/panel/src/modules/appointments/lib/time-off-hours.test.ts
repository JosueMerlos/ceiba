import { describe, expect, it } from "vitest";
import { endClocks, reseat, shortcuts, startClocks } from "./time-off-hours";

// 9–12 and 2–5, in minutes since midnight.
const split = [
  [540, 720],
  [840, 1020],
] as const;

describe("startClocks y endClocks", () => {
  it("cada 15 minutos dentro de las franjas: el inicio sin el cierre, el fin sin la apertura", () => {
    const starts = startClocks(split).options;
    expect([starts[0], starts.at(-1), starts.length]).toEqual(["09:00", "16:45", 24]);
    expect(starts).toContain("11:45");
    expect(starts).not.toContain("12:00");

    const ends = endClocks(split).options;
    expect([ends[0], ends.at(-1), ends.length]).toEqual(["09:15", "17:00", 24]);
    expect(ends).toContain("12:00");
    expect(ends).not.toContain("14:00");
  });

  it("el mismo día el fin es posterior al inicio", () => {
    const ends = endClocks(split, "11:30");
    expect(ends.options.slice(0, 3)).toEqual(["11:45", "12:00", "14:15"]);
    expect(ends.allows("11:30")).toBe(false);
  });

  it("acepta lo escrito entre dos opciones y rechaza lo que cae fuera", () => {
    expect(startClocks(split).allows("09:10")).toBe(true);
    expect(startClocks(split).allows("13:00")).toBe(false);
    expect(endClocks(split).allows("13:00")).toBe(false);
  });

  it("ofrece los bordes fuera de la cuadrícula, incluidas las 23:59", () => {
    expect(startClocks([[550, 600]]).options).toEqual(["09:10", "09:15", "09:30", "09:45"]);
    expect(endClocks([[1410, 1439]]).options).toEqual(["23:45", "23:59"]);
  });
});

describe("reseat", () => {
  it("conserva la hora que sigue valiendo; si no, el inicio de la primera franja o el fin de la última", () => {
    expect(reseat("10:00", startClocks(split), "first")).toBe("10:00");
    expect(reseat("08:00", startClocks(split), "first")).toBe("09:00");
    expect(reseat("", endClocks(split), "last")).toBe("17:00");
    expect(reseat("09:00", startClocks([]), "first")).toBe("");
  });
});

describe("shortcuts", () => {
  it("la mañana y la tarde de un día partido", () => {
    expect(shortcuts(split)).toEqual({
      morning: { start: "09:00", end: "12:00" },
      afternoon: { start: "14:00", end: "17:00" },
    });
    expect(shortcuts([[540, 1020]])).toBeNull();
  });

  it.each([
    [
      "dos franjas de la tarde",
      [
        [840, 960],
        [1080, 1200],
      ],
    ],
    [
      "dos franjas contiguas, sin pausa",
      [
        [540, 780],
        [780, 1080],
      ],
    ],
    [
      "tres franjas",
      [
        [480, 660],
        [720, 900],
        [960, 1080],
      ],
    ],
  ] as const)("con %s no ofrece «mañana» ni «tarde»", (_, ranges) => {
    expect(shortcuts(ranges)).toBeNull();
  });
});
