import type { components } from "@ceiba/api-client";
import { describe, expect, it } from "vitest";
import {
  boundsOf,
  branchOpenAround,
  clipDay,
  closedReasons,
  effectiveRanges,
  effectiveWeek,
  merged,
  outsideRanges,
  sameCoverage,
  slotsOn,
  subtract,
} from "./effective-schedule";

type Slot = components["schemas"]["WeeklyScheduleSlot"];

const MONDAY = 1;
const TUESDAY = 2;
const SATURDAY = 6;

const slot = (weekday: number, starts: string, ends: string): Slot =>
  ({
    id: `${weekday}-${starts}-${ends}`,
    weekday,
    starts_at_local: starts,
    ends_at_local: ends,
  }) as Slot;

// Sucursal Centro, Monday to Friday.
const branchWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
  slot(weekday, "09:00", "13:00"),
  slot(weekday, "14:00", "18:00"),
]);

// Don Efraín: declared hours that reach outside the branch's.
const efrainWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
  slot(weekday, "08:00", "12:00"),
  slot(weekday, "13:00", "17:00"),
]);
efrainWeek.push(slot(SATURDAY, "08:00", "12:00"));

// Ramiro: Tuesday to Saturday, exactly the branch's hours.
const ramiroWeek = [2, 3, 4, 5, 6].flatMap((weekday) => [
  slot(weekday, "09:00", "13:00"),
  slot(weekday, "14:00", "18:00"),
]);

const branchDay = (weekday: number) => slotsOn(branchWeek, weekday);

describe("franjas abiertas (la misma regla del motor de disponibilidad)", () => {
  it("un profesional abre en la intersección de la sucursal y su horario", () => {
    expect(effectiveRanges(branchWeek, [slot(3, "07:00", "12:00")], "professional", 3)).toEqual([
      [540, 720],
    ]);
  });

  it("un profesional sin franjas propias queda cerrado", () => {
    expect(effectiveRanges(branchWeek, [], "professional", 3)).toEqual([]);
  });

  it("sin horario de sucursal disponible (rol profesional) usa solo el propio", () => {
    expect(effectiveRanges(null, [slot(3, "07:00", "12:00")], "professional", 3)).toEqual([
      [420, 720],
    ]);
  });

  it("un recurso sin franjas hereda la sucursal y con franjas intersecta", () => {
    expect(effectiveRanges(branchWeek, [], "resource", 3)).toEqual([
      [540, 780],
      [840, 1080],
    ]);
    expect(effectiveRanges(branchWeek, [slot(3, "17:00", "20:00")], "resource", 3)).toEqual([
      [1020, 1080],
    ]);
  });

  it("un recurso con franjas en otro día queda cerrado el día que no tiene; sin la sucursal, cerrado", () => {
    expect(effectiveRanges(branchWeek, [slot(1, "09:00", "12:00")], "resource", 3)).toEqual([]);
    expect(effectiveRanges(null, [], "resource", 3)).toEqual([]);
  });
});

describe("horario efectivo del escenario", () => {
  it("el lunes de Don Efraín queda dentro de la sucursal, con su apertura y su cierre", () => {
    expect(effectiveRanges(branchWeek, efrainWeek, "professional", MONDAY)).toEqual([
      [540, 720],
      [840, 1020],
    ]);
    expect(boundsOf(slotsOn(branchWeek, MONDAY))).toEqual({ opens: 540, closes: 1080 });
  });

  it("el martes de Ramiro no tiene nada fuera y el recurso sin franjas sigue la sucursal", () => {
    expect(effectiveRanges(branchWeek, ramiroWeek, "professional", TUESDAY)).toEqual([
      [540, 780],
      [840, 1080],
    ]);
    expect(outsideRanges(branchDay(TUESDAY), [540, 780])).toEqual([]);
    expect(outsideRanges(branchDay(TUESDAY), [840, 1080])).toEqual([]);
    expect(effectiveRanges(branchWeek, [], "resource", MONDAY)).toEqual([
      [540, 780],
      [840, 1080],
    ]);
  });

  it("el sábado la sucursal cierra: no hay apertura, el día queda cerrado y el efectivo vacío", () => {
    expect(boundsOf(slotsOn(branchWeek, SATURDAY))).toBeNull();
    expect(outsideRanges(branchDay(SATURDAY), [480, 720])).toEqual([
      { kind: "branchClosed", start: 480, end: 720 },
    ]);
    expect(effectiveRanges(branchWeek, efrainWeek, "professional", SATURDAY)).toEqual([]);
  });

  it("la semana efectiva trae solo las franjas que quedan abiertas, en orden de lunes a domingo", () => {
    expect(effectiveWeek(branchWeek, efrainWeek, "professional")).toEqual([
      { weekday: 1, start: "09:00", end: "12:00" },
      { weekday: 1, start: "14:00", end: "17:00" },
      { weekday: 2, start: "09:00", end: "12:00" },
      { weekday: 2, start: "14:00", end: "17:00" },
      { weekday: 3, start: "09:00", end: "12:00" },
      { weekday: 3, start: "14:00", end: "17:00" },
      { weekday: 4, start: "09:00", end: "12:00" },
      { weekday: 4, start: "14:00", end: "17:00" },
      { weekday: 5, start: "09:00", end: "12:00" },
      { weekday: 5, start: "14:00", end: "17:00" },
    ]);
  });
});

describe("tramos fuera de la sucursal", () => {
  it("antes de abrir, el cierre del almuerzo y después de cerrar", () => {
    expect(outsideRanges(branchDay(MONDAY), [480, 720])).toEqual([
      { kind: "beforeOpen", start: 480, end: 540 },
    ]);
    expect(outsideRanges(branchDay(MONDAY), [780, 1020])).toEqual([
      { kind: "gap", start: 780, end: 840 },
    ]);
    expect(outsideRanges(branchDay(MONDAY), [900, 1140])).toEqual([
      { kind: "afterClose", start: 1080, end: 1140 },
    ]);
  });

  it("una franja por tramo abierto, pegada a la apertura y al cierre, no deja ningún tramo", () => {
    expect(outsideRanges(branchDay(MONDAY), [540, 720])).toEqual([]);
    expect(outsideRanges(branchDay(MONDAY), [840, 1020])).toEqual([]);
  });

  it("una franja de longitud cero no es efectiva", () => {
    expect(effectiveRanges(branchWeek, [slot(1, "09:00", "09:00")], "professional", 1)).toEqual([]);
  });
});

describe("clipDay", () => {
  const drafts = [
    { weekday: MONDAY, start: "08:00", end: "12:00" },
    { weekday: MONDAY, start: "12:00", end: "15:00" },
  ];

  it("recorta cada franja y parte la que cruza el almuerzo", () => {
    expect(clipDay(drafts, slotsOn(branchWeek, MONDAY), MONDAY)).toEqual([
      { weekday: MONDAY, start: "09:00", end: "12:00" },
      { weekday: MONDAY, start: "12:00", end: "13:00" },
      { weekday: MONDAY, start: "14:00", end: "15:00" },
    ]);
  });

  it("una franja a medio escribir no inventa horas: solo se recortan las completas", () => {
    expect(
      clipDay(
        [
          { weekday: MONDAY, start: "", end: "12:00" },
          { weekday: MONDAY, start: "14:00", end: "16:00" },
        ],
        slotsOn(branchWeek, MONDAY),
        MONDAY,
      ),
    ).toEqual([{ weekday: MONDAY, start: "14:00", end: "16:00" }]);
  });

  it("un día cerrado no deja franjas", () => {
    expect(
      clipDay(
        [{ weekday: SATURDAY, start: "08:00", end: "12:00" }],
        slotsOn(branchWeek, SATURDAY),
        SATURDAY,
      ),
    ).toEqual([]);
  });
});

describe("closedReasons", () => {
  it("parte el hueco donde cambia el motivo: el almuerzo de la sucursal o el dueño", () => {
    expect(closedReasons([720, 840], branchDay(MONDAY))).toEqual([
      { start: 720, end: 780, reason: "owner" },
      { start: 780, end: 840, reason: "branch" },
    ]);
  });

  it("sin horario de sucursal conocido todo es del dueño", () => {
    expect(closedReasons([720, 840], null)).toEqual([{ start: 720, end: 840, reason: "owner" }]);
  });
});

describe("subtract", () => {
  it("devuelve lo que los tramos cubiertos dejan abierto, en orden", () => {
    expect(subtract([480, 720], [[540, 720]])).toEqual([[480, 540]]);
    expect(subtract([780, 1020], branchDay(MONDAY))).toEqual([[780, 840]]);
    expect(subtract([480, 1200], branchDay(MONDAY))).toEqual([
      [480, 540],
      [780, 840],
      [1080, 1200],
    ]);
  });

  it("un tramo cubierto por completo no deja nada", () => {
    expect(subtract([540, 720], [[540, 720]])).toEqual([]);
    expect(subtract([540, 720], [])).toEqual([[540, 720]]);
  });
});

describe("merged y sameCoverage", () => {
  it("junta los tramos que se tocan o se cruzan y deja aparte los separados", () => {
    expect(
      merged([
        [780, 1080],
        [540, 780],
        [1100, 1200],
        [1150, 1180],
      ]),
    ).toEqual([
      [540, 1080],
      [1100, 1200],
    ]);
  });

  it("dos semanas cubren lo mismo aunque partan sus franjas distinto; una hora menos ya no", () => {
    const split = [
      { weekday: MONDAY, start: "09:00", end: "13:00" },
      { weekday: MONDAY, start: "13:00", end: "18:00" },
    ];
    expect(sameCoverage(split, [{ weekday: MONDAY, start: "09:00", end: "18:00" }])).toBe(true);
    expect(sameCoverage(split, [{ weekday: MONDAY, start: "09:00", end: "17:00" }])).toBe(false);
  });
});

describe("branchOpenAround", () => {
  const closed = [
    { weekday: 6, starts_at_local: "08:00", ends_at_local: "12:00" },
    { weekday: 1, starts_at_local: "07:00", ends_at_local: "08:00" },
  ];

  it("es todo el día menos lo que la sucursal cierra de las horas propias ese día", () => {
    expect(branchOpenAround(closed, 6)).toEqual([
      [0, 480],
      [720, 1440],
    ]);
  });

  it("no mezcla los cierres de otro día", () => {
    expect(branchOpenAround(closed, 1)).toEqual([
      [0, 420],
      [480, 1440],
    ]);
  });

  it("sin cierres ese día, la sucursal no le cierra nada", () => {
    expect(branchOpenAround(closed, 3)).toEqual([[0, 1440]]);
  });
});
