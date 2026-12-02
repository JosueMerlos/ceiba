import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AvailabilitySlot } from "../api/agenda-availability";
import type { Service, ServiceOverride } from "../api/catalog";
import { agendaAppointment } from "../../../test/agenda-backend";
import {
  dayCells,
  dayContext,
  effectiveServices,
  findWanted,
  lostKey,
  missingParts,
  missingService,
  offeredSlots,
  seedFromAgenda,
  shownDay,
  slotsByDay,
  splitByNoon,
  stripDays,
} from "./new-appointment-model";

const MANAGUA = "America/Managua";
// Wednesday 2026-12-02, 10:00 in Managua; already Thursday in Tokyo.
const NOW = new Date("2026-12-02T16:00:00.000Z");
const TODAY = "2026-12-02";

const slot = (startsAt: string, professionalId = "ana"): AvailabilitySlot => ({
  starts_at: startsAt,
  ends_at: new Date(Date.parse(startsAt) + 45 * 60_000).toISOString(),
  professional_id: professionalId,
  resource_id: null,
});

const opening = (weekday: number) => ({
  id: `w${weekday}`,
  weekday,
  starts_at_local: "09:00",
  ends_at_local: "17:00",
});

beforeEach(() => vi.stubEnv("TZ", "Asia/Tokyo"));
afterEach(() => vi.unstubAllEnvs());

describe("días y horas de una cita nueva, con el navegador en Tokio y la sucursal en Managua", () => {
  it("agrupa cada inicio en el día de la sucursal, no en el del navegador ni en el de UTC", () => {
    const late = slot("2026-12-03T03:00:00.000Z");
    const morning = slot("2026-12-03T15:00:00.000Z");

    const days = slotsByDay([late, morning], MANAGUA);

    expect(days.get("2026-12-02")).toEqual([late]);
    expect(days.get("2026-12-03")).toEqual([morning]);
  });

  it("un día de partida pasado empieza la tira en hoy; uno futuro se respeta", () => {
    expect(stripDays("2026-11-18", TODAY)).toEqual([
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
    ]);
    expect(stripDays("2026-12-30", TODAY)[0]).toBe("2026-12-30");
    expect(stripDays("2026-12-30", TODAY).at(-1)).toBe("2027-01-05");
  });

  it("no ofrece un inicio de hace un minuto y sí el de ahora mismo", () => {
    const past = slot("2026-12-02T15:59:00.000Z");
    const current = slot("2026-12-02T16:00:00.000Z");

    expect(
      offeredSlots([past, current], {
        now: NOW,
        choice: "any",
        serviceIds: ["corte"],
        lost: new Set(),
        bufferBeforeMinutes: 0,
      }),
    ).toEqual([current]);
  });

  it("con 15 min de preparación, lo primero que se ofrece es lo que empieza dentro de 15 min", () => {
    const late = slot("2026-12-02T16:14:00.000Z");
    const onTime = slot("2026-12-02T16:15:00.000Z");

    expect(
      offeredSlots([late, onTime], {
        now: NOW,
        choice: "any",
        serviceIds: ["corte"],
        lost: new Set(),
        bufferBeforeMinutes: 15,
      }),
    ).toEqual([onTime]);
  });

  it("distingue cerrado, lleno y libre, y con el horario desconocido nunca dice cerrado", () => {
    const days = ["2026-12-02", "2026-12-03", "2026-12-06"];
    const byDay = new Map([["2026-12-02", [slot("2026-12-02T17:00:00.000Z")]]]);
    const states = (schedule: ReturnType<typeof opening>[] | null) =>
      dayCells({ days, today: TODAY, byDay, schedule }).map(({ state, count }) => [state, count]);

    expect(states([opening(3), opening(4)])).toEqual([
      ["free", 1],
      ["full", 0],
      ["closed", 0],
    ]);
    expect(states(null)).toEqual([
      ["free", 1],
      ["full", 0],
      ["full", 0],
    ]);
  });

  it("sin horas consultadas marca hoy y no dice lleno", () => {
    const cells = dayCells({
      days: ["2026-12-02", "2026-12-03"],
      today: TODAY,
      byDay: null,
      schedule: [opening(3), opening(4)],
    });

    expect(cells.map(({ state, isToday }) => [state, isToday])).toEqual([
      ["idle", true],
      ["idle", false],
    ]);
  });

  it("parte del primer día abierto, respeta el elegido y con todo cerrado se queda en el primero", () => {
    const cells = (weekdays: number[]) =>
      dayCells({
        days: stripDays("2026-12-06", TODAY),
        today: TODAY,
        byDay: null,
        schedule: weekdays.map(opening),
      });

    expect(shownDay(cells([1, 2]), null)).toBe("2026-12-07");
    expect(shownDay(cells([1, 2]), "2026-12-08")).toBe("2026-12-08");
    expect(shownDay(cells([]), null)).toBe("2026-12-06");
  });

  it("un día elegido que ya no está en la tira no se conserva (adversarial)", () => {
    const cells = dayCells({
      days: stripDays("2026-12-03", "2026-12-03"),
      today: "2026-12-03",
      byDay: null,
      schedule: null,
    });

    expect(shownDay(cells, "2026-12-02")).toBe("2026-12-03");
  });

  it("11:45 a. m. es de la mañana y 12:00 p. m. de la tarde", () => {
    const morning = slot("2026-12-02T17:45:00.000Z");
    const noon = slot("2026-12-02T18:00:00.000Z");

    expect(splitByNoon([morning, noon], MANAGUA)).toEqual({
      morning: [morning],
      afternoon: [noon],
    });
  });
});

describe("hora pedida y horas perdidas", () => {
  const ten = "2026-12-03T16:00:00.000Z";
  const asked = { now: NOW, serviceIds: ["corte"], bufferBeforeMinutes: 0 };

  it("con Cualquiera, una hora perdida no vuelve aunque el motor la ofrezca con otra persona", () => {
    const lost = new Set([lostKey({ choice: "any", serviceIds: ["corte"] }, ten)]);

    expect(offeredSlots([slot(ten, "rosa")], { ...asked, choice: "any", lost })).toEqual([]);
  });

  it("con un profesional concreto solo se pierde la suya", () => {
    const lost = new Set([lostKey({ choice: "ana", serviceIds: ["corte"] }, ten)]);

    expect(offeredSlots([slot(ten, "ana")], { ...asked, choice: "ana", lost })).toEqual([]);
    expect(offeredSlots([slot(ten, "rosa")], { ...asked, choice: "rosa", lost })).toHaveLength(1);
  });

  it("suelta la hora si la respuesta la trae con otro profesional y acepta a cualquiera si no había uno", () => {
    const offered = [slot(ten, "rosa")];

    expect(findWanted(offered, { startsAt: ten, professionalId: "ana" })).toBeNull();
    expect(findWanted(offered, { startsAt: ten, professionalId: null })).toBe(offered[0]);
    expect(findWanted(offered, null)).toBeNull();
  });

  it("reconoce el mismo instante escrito de otra forma", () => {
    const offered = [slot(ten, "ana")];

    expect(
      findWanted(offered, { startsAt: "2026-12-03T10:00:00-06:00", professionalId: "ana" }),
    ).toBe(offered[0]);
  });
});

describe("de dónde parte una cita nueva", () => {
  const base = { now: NOW, timeZone: MANAGUA };

  it("un hueco futuro trae su día, su hora y su profesional", () => {
    expect(
      seedFromAgenda({
        ...base,
        date: "2026-12-03",
        startsAt: "2026-12-03T18:00:00.000Z",
        professionalId: "ana",
      }),
    ).toEqual({
      day: "2026-12-03",
      choice: "ana",
      wanted: { startsAt: "2026-12-03T18:00:00.000Z", professionalId: "ana" },
    });
  });

  it("el hueco de un recurso parte de Cualquiera con la hora pedida", () => {
    expect(
      seedFromAgenda({
        ...base,
        date: "2026-12-03",
        startsAt: "2026-12-03T18:00:00.000Z",
        professionalId: null,
      }),
    ).toMatchObject({
      choice: "any",
      wanted: { startsAt: "2026-12-03T18:00:00.000Z", professionalId: null },
    });
  });

  it("un hueco pasado parte de hoy sin hora pedida", () => {
    expect(
      seedFromAgenda({
        ...base,
        date: "2026-12-01",
        startsAt: "2026-12-01T18:00:00.000Z",
        professionalId: "ana",
      }),
    ).toEqual({ day: TODAY, choice: "ana", wanted: null });
  });

  it("un hueco pasado parte de hoy aunque la agenda esté en un día posterior de la semana", () => {
    expect(
      seedFromAgenda({
        ...base,
        date: "2026-12-04",
        startsAt: "2026-12-02T15:59:00.000Z",
        professionalId: "ana",
      }),
    ).toEqual({ day: TODAY, choice: "ana", wanted: null });
  });

  it("sin hueco y con la agenda en un día pasado parte de hoy", () => {
    expect(
      seedFromAgenda({ ...base, date: "2026-11-18", startsAt: null, professionalId: null }),
    ).toEqual({ day: TODAY, choice: "any", wanted: null });
  });
});

describe("servicios y lo que falta", () => {
  const service = (id: string) =>
    ({ id, name: id, duration_minutes: 45, price_minor: 35_000, currency: "NIO" }) as Service;

  it("un precio propio de 0 reemplaza al base y lo que la sucursal no cambia se conserva", () => {
    const own = { service_id: "corte", price_minor: 0, duration_minutes: null } as ServiceOverride;

    expect(effectiveServices([service("corte"), service("tinte")], [own])).toMatchObject([
      { id: "corte", price_minor: 0, duration_minutes: 45 },
      { id: "tinte", price_minor: 35_000, duration_minutes: 45 },
    ]);
  });

  it("nombra el primer servicio marcado que el profesional no hace", () => {
    const ana = { service_ids: ["corte"] };

    expect(missingService(ana, ["corte", "tinte", "peinado"])).toBe("tinte");
    expect(missingService(ana, ["corte"])).toBeNull();
    expect(missingService(ana, [])).toBeNull();
  });

  it("lista lo que falta en el orden del formulario", () => {
    expect(missingParts({ hasCustomer: false, serviceIds: [], chosen: null })).toEqual([
      "customer",
      "service",
      "hour",
    ]);
    expect(
      missingParts({
        hasCustomer: true,
        serviceIds: ["corte"],
        chosen: slot("2026-12-03T16:00:00.000Z"),
      }),
    ).toEqual([]);
  });
});

describe("así queda el día del profesional", () => {
  // 10:00 to 10:45 on Thursday in Managua.
  const chosen = slot("2026-12-03T16:00:00.000Z");
  const at = (id: string, startsAt: string, endsAt: string) =>
    agendaAppointment({ id, professional_id: "ana", starts_at: startsAt, ends_at: endsAt });
  const before = at("antes", "2026-12-03T15:00:00.000Z", "2026-12-03T15:45:00.000Z");
  const known = {
    chosen,
    timeZone: MANAGUA,
    appointments: [before],
    openings: [[540, 1020]] as const,
    timeOffs: [],
    worksElsewhere: false,
  };

  it("sin más citas queda libre hasta el cierre, y muestra la cita anterior", () => {
    expect(dayContext(known)).toEqual({ previous: before, freeUntil: "2026-12-03T17:00:00" });
    expect(dayContext({ ...known, appointments: [] }).previous).toBeNull();
  });

  it("libre hasta lo que llegue antes: la cita siguiente o una ausencia", () => {
    const next = at("luego", "2026-12-03T19:00:00.000Z", "2026-12-03T20:00:00.000Z");
    const absence = { starts_at: "2026-12-03T18:00:00.000Z", ends_at: "2026-12-03T19:00:00.000Z" };

    expect(dayContext({ ...known, appointments: [next, before] }).freeUntil).toBe(
      "2026-12-03T13:00:00",
    );
    expect(dayContext({ ...known, appointments: [next], timeOffs: [absence] }).freeUntil).toBe(
      "2026-12-03T12:00:00",
    );
  });

  it("con la cita siguiente pegada no queda tiempo libre", () => {
    const next = at("pegada", chosen.ends_at, "2026-12-03T17:30:00.000Z");

    expect(dayContext({ ...known, appointments: [next] }).freeUntil).toBeNull();
  });

  it("una cita cancelada no ocupa el día", () => {
    const cancelled = { ...before, status: "cancelled" as const };

    expect(dayContext({ ...known, appointments: [cancelled] }).previous).toBeNull();
  });

  it("lo desconocido no es libre, ni el día de quien atiende en otra sucursal (adversarial)", () => {
    for (const unknown of [
      { appointments: null },
      { openings: null },
      { timeOffs: null },
      { worksElsewhere: true },
    ]) {
      expect(dayContext({ ...known, ...unknown }).freeUntil).toBeNull();
    }
  });
});
