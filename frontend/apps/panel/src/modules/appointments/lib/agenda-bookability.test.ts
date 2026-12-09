import { describe, expect, it } from "vitest";
import type { AgendaBlock } from "./agenda-model";
import { refusalReason } from "./agenda-bookability";
import { wallClockToInstant } from "./agenda-time";

const MANAGUA = "America/Managua";
const DAY = "2026-11-18";
// A moment before the scenario's day: nothing on it has passed yet.
const EARLIER = "2026-11-17T08:00:00";
// The visible day, 8:00 to 18:00: no band is drawn outside it.
const DAY_WINDOW = { startMinute: 8 * 60, endMinute: 18 * 60 };
const at = (clock: string) => {
  const instant = wallClockToInstant(`${DAY}T${clock}:00`, MANAGUA);
  if (!instant) throw new Error("invalid wall clock");
  return instant;
};

const closed: AgendaBlock = {
  resourceId: "p1",
  start: `${DAY}T12:00:00`,
  end: `${DAY}T13:00:00`,
  kind: "closed",
  reason: "branch",
};
const absence: AgendaBlock = {
  resourceId: "p2",
  start: `${DAY}T15:00:00`,
  end: `${DAY}T16:00:00`,
  kind: "absence",
  reason: null,
  span: "between",
};

describe("refusalReason", () => {
  it("una banda cerrada o una ausencia no se puede agendar; un hueco sí", () => {
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p1", startsAt: at("12:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBe("closed");
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p2", startsAt: at("15:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBe("closed");
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p1", startsAt: at("13:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBeNull();
  });

  it("la banda de otra columna no bloquea; la vista Semana mira todas", () => {
    expect(
      refusalReason(
        [closed],
        { resourceId: "p2", startsAt: at("12:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBeNull();
    expect(
      refusalReason(
        [closed],
        { resourceId: null, startsAt: at("12:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBe("closed");
  });

  it("con la duración, una cita que empieza libre y entra en una banda se rechaza; la que termina al empezar la banda, no", () => {
    expect(
      refusalReason(
        [closed],
        { resourceId: "p1", startsAt: at("11:30") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
        60,
      ),
    ).toBe("closed");
    expect(
      refusalReason(
        [closed],
        { resourceId: "p1", startsAt: at("11:00") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
        60,
      ),
    ).toBeNull();
  });

  it("el pasado se mide en el reloj de la sucursal, con el instante exacto permitido", () => {
    const now = `${DAY}T14:00:00`;
    expect(
      refusalReason(
        [],
        { resourceId: "p1", startsAt: at("13:59") },
        { bookableFrom: now, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBe("past");
    expect(
      refusalReason(
        [],
        { resourceId: "p1", startsAt: at("14:00") },
        { bookableFrom: now, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBeNull();
    expect(
      refusalReason(
        [],
        { resourceId: "p1", startsAt: at("09:00") },
        { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBeNull();
    expect(
      refusalReason(
        [],
        { resourceId: "p1", startsAt: at("17:00") },
        { bookableFrom: "2026-11-19T08:00:00", timeZone: MANAGUA, window: DAY_WINDOW },
      ),
    ).toBe("past");
  });
  it("una cita que sale de la ventana del día no se puede agendar, aunque no haya banda", () => {
    const opts = { bookableFrom: EARLIER, timeZone: MANAGUA, window: DAY_WINDOW };
    expect(refusalReason([], { resourceId: "p1", startsAt: at("17:30") }, opts, 60)).toBe("closed");
    expect(refusalReason([], { resourceId: "p1", startsAt: at("17:00") }, opts, 60)).toBeNull();
    expect(refusalReason([], { resourceId: "p1", startsAt: at("07:45") }, opts, 30)).toBe("closed");
  });
});
