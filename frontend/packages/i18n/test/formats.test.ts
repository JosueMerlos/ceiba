// The browser's zone must never leak into the output: run as if the machine were in Madrid.
process.env.TZ = "Europe/Madrid";

import { describe, expect, it } from "vitest";
import {
  formatClock,
  formatClockRange,
  formatCompactClockRange,
  formatHourLabel,
  formatShortClock,
  formatZoneLabel,
  formatZoneName,
  currencySymbol,
  formatCurrency,
  formatMinor,
  formatDate,
  formatDateTime,
  formatDayMonth,
  formatDayMonthYear,
  formatDuration,
  formatList,
  formatLongDay,
  formatRecentUse,
  formatMonthHeading,
  formatNumber,
  formatPlainDate,
  formatSinceMonth,
  formatTime,
  dateBlock,
  dayTile,
  formatDayHeading,
} from "../src";

const NBSP = "\u00a0";
const MANAGUA = "America/Managua";

// Intl with es-NI: formats come from the runtime, not from hand-written strings.
describe("formatos es-NI", () => {
  it("corre con una zona de proceso distinta de la de la sucursal", () => {
    // Madrid is UTC+1 in December; Managua is UTC-6.
    expect(new Date("2026-12-14T15:00:00Z").getTimezoneOffset()).toBe(-60);
  });

  it("el símbolo solo de una moneda, para la etiqueta de un importe", () => {
    expect(currencySymbol("NIO")).toBe("C$");
    expect(currencySymbol("USD")).toBe("US$");
  });

  it("formatea córdobas y dólares con su símbolo", () => {
    expect(formatCurrency(1250.5, "NIO")).toMatch(/C\$\s?1,250\.50|NIO\s?1,250\.50/);
    expect(formatCurrency(35, "USD")).toMatch(/US\$\s?35\.00|\$\s?35\.00/);
  });

  describe("formatMinor", () => {
    it("lee un monto en unidades menores: 45000 son C$ 450.00", () => {
      expect(formatMinor(45_000, "NIO")).toBe(formatCurrency(450, "NIO"));
    });

    it("conserva los centavos", () => {
      expect(formatMinor(12_345, "USD")).toBe(formatCurrency(123.45, "USD"));
    });

    it("cero es cero, no un monto vacío", () => {
      expect(formatMinor(0, "NIO")).toBe(formatCurrency(0, "NIO"));
    });
  });

  it("formatea números con separador de miles", () => {
    expect(formatNumber(1234567.891)).toBe("1,234,567.891");
  });

  describe("hora", () => {
    it("lee un instante en la zona de la sucursal como «9:00 a. m.»", () => {
      expect(formatTime("2026-12-14T15:00:00Z", MANAGUA)).toBe(`9:00${NBSP}a.${NBSP}m.`);
    });

    it("mediodía es p. m. y medianoche es 12 a. m.", () => {
      expect(formatTime("2026-12-14T18:00:00Z", MANAGUA)).toBe(`12:00${NBSP}p.${NBSP}m.`);
      expect(formatTime("2026-12-14T06:00:00Z", MANAGUA)).toBe(`12:00${NBSP}a.${NBSP}m.`);
    });

    it("formatea una hora de pared «HH:mm» sin zona", () => {
      expect(formatClock("21:30")).toBe(`9:30${NBSP}p.${NBSP}m.`);
      expect(formatClock("00:05")).toBe(`12:05${NBSP}a.${NBSP}m.`);
      expect(formatClock("09:00")).toBe(`9:00${NBSP}a.${NBSP}m.`);
    });

    it("la franja corta de una grilla con eje de horas va sin a. m. ni p. m.", () => {
      expect(formatClockRange("09:00", "10:00")).toBe(`9:00${NBSP}–${NBSP}10:00`);
      expect(formatClockRange("08:00", "09:00")).toBe(`8:00${NBSP}–${NBSP}9:00`);
      expect(formatClockRange("12:30", "13:15")).toBe(`12:30${NBSP}–${NBSP}1:15`);
      expect(formatClockRange("00:00", "00:30")).toBe(`12:00${NBSP}–${NBSP}12:30`);
      expect(formatClockRange("21:45", "22:00")).not.toMatch(/[ap]\./);
    });

    it("la hora corta suelta, para la tarjeta de un recurso: «9:00»", () => {
      expect(formatShortClock("09:00")).toBe("9:00");
      expect(formatShortClock("14:30")).toBe("2:30");
      expect(formatShortClock("00:15")).toBe("12:15");
    });

    it("la etiqueta de una hora del eje va sin «:00»: «6 a. m.», «12 p. m.», «8 p. m.»", () => {
      expect(formatHourLabel(6)).toBe(`6${NBSP}a.${NBSP}m.`);
      expect(formatHourLabel(11)).toBe(`11${NBSP}a.${NBSP}m.`);
      expect(formatHourLabel(12)).toBe(`12${NBSP}p.${NBSP}m.`);
      expect(formatHourLabel(13)).toBe(`1${NBSP}p.${NBSP}m.`);
      expect(formatHourLabel(20)).toBe(`8${NBSP}p.${NBSP}m.`);
      expect(formatHourLabel(0)).toBe(`12${NBSP}a.${NBSP}m.`);
    });

    it("la franja compacta lleva a. m. o p. m. solo al final: «8:00 – 12:00 p. m.»", () => {
      expect(formatCompactClockRange("08:00", "12:00")).toBe(
        `8:00${NBSP}–${NBSP}12:00${NBSP}p.${NBSP}m.`,
      );
      expect(formatCompactClockRange("13:00", "18:00")).toBe(
        `1:00${NBSP}–${NBSP}6:00${NBSP}p.${NBSP}m.`,
      );
      expect(formatCompactClockRange("08:00", "11:30")).toBe(
        `8:00${NBSP}–${NBSP}11:30${NBSP}a.${NBSP}m.`,
      );
    });

    it("la franja compacta que acaba a medianoche («24:00») termina en «12:00 a. m.»", () => {
      expect(formatCompactClockRange("20:00", "24:00")).toBe(
        `8:00${NBSP}–${NBSP}12:00${NBSP}a.${NBSP}m.`,
      );
    });

    it("nunca deja espacios normales ni estrechos de ICU", () => {
      const outputs = [
        formatTime("2026-12-14T15:00:00Z", MANAGUA),
        formatClock("13:15"),
        formatDateTime("2026-12-14T15:00:00Z", MANAGUA),
      ];
      for (const text of outputs) expect(text).not.toMatch(/\d [ap]\.|[ap]\. m\.|\u202f/);
    });
  });

  describe("zona", () => {
    const DECEMBER = "2026-12-14T15:00:00Z";

    it("nombra la zona con su ciudad y el desfase en UTC, sin texto de la interfaz: «Managua (UTC−6)»", () => {
      expect(formatZoneLabel(MANAGUA, DECEMBER)).toBe("Managua (UTC\u22126)");
    });

    it("una ciudad de dos palabras lleva espacio en lugar de «_»", () => {
      expect(formatZoneLabel("America/El_Salvador", DECEMBER)).toBe("El Salvador (UTC\u22126)");
      expect(formatZoneLabel("America/Argentina/Buenos_Aires", DECEMBER)).toBe(
        "Buenos Aires (UTC\u22123)",
      );
    });

    it("un desfase positivo lleva «+» y nunca «GMT»", () => {
      expect(formatZoneLabel("Europe/Madrid", DECEMBER)).toBe("Madrid (UTC+1)");
    });

    it("el desfase de media hora sale con minutos: «UTC+5:30»", () => {
      expect(formatZoneLabel("Asia/Kolkata", DECEMBER)).toBe("Kolkata (UTC+5:30)");
    });

    it("el desfase cero es solo «UTC»", () => {
      expect(formatZoneLabel("Atlantic/Reykjavik", DECEMBER)).toBe("Reykjavik (UTC)");
    });

    it("el desfase es el del instante dado (horario de verano)", () => {
      expect(formatZoneLabel("Europe/Madrid", "2026-07-01T12:00:00Z")).toBe("Madrid (UTC+2)");
    });

    it("la variante corta es solo la ciudad: «Managua»", () => {
      expect(formatZoneName(MANAGUA)).toBe("Managua");
      expect(formatZoneName("America/El_Salvador")).toBe("El Salvador");
    });
  });

  describe("fecha", () => {
    it("lee un instante como «lun 14 dic 2026» en la zona de la sucursal", () => {
      expect(formatDate("2026-12-14T15:00:00Z", MANAGUA)).toBe(`lun${NBSP}14${NBSP}dic${NBSP}2026`);
    });

    it("de noche en Managua sigue siendo el mismo día aunque en UTC ya sea el siguiente", () => {
      expect(formatDate("2026-12-15T03:30:00Z", MANAGUA)).toBe(`lun${NBSP}14${NBSP}dic${NBSP}2026`);
    });

    it("formatea una fecha civil «yyyy-MM-dd» sin que la zona mueva el día", () => {
      expect(formatPlainDate("2026-12-14")).toBe(`lun${NBSP}14${NBSP}dic${NBSP}2026`);
      expect(formatPlainDate("2026-01-01")).toBe(`jue${NBSP}1${NBSP}ene${NBSP}2026`);
    });

    it("junta fecha y hora con el mismo formato", () => {
      expect(formatDateTime("2026-12-14T15:00:00Z", MANAGUA)).toBe(
        `lun${NBSP}14${NBSP}dic${NBSP}2026, 9:00${NBSP}a.${NBSP}m.`,
      );
    });
  });
});

describe("formatDuration", () => {
  it("minutos sueltos, horas exactas y horas con minutos", () => {
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(90)).toBe("1 h 30 min");
    expect(formatDuration(480)).toBe("8 h");
  });
});

describe("fechas de la ficha del cliente, en la zona de la sucursal", () => {
  // 21:00 of 30 November in Managua, already 1 December in UTC and in Madrid.
  const LATE = "2026-12-01T03:00:00Z";

  it("formatSinceMonth: mes corto con punto y año", () => {
    expect(formatSinceMonth(LATE, MANAGUA)).toBe("nov. 2026");
  });

  it("formatDayMonth: día y mes corto con punto, sin año si es el año en curso", () => {
    const now = "2026-12-28T15:00:00Z";
    expect(formatDayMonth(LATE, MANAGUA, now)).toBe("30 nov.");
    expect(formatDayMonth("2026-11-05T15:00:00Z", MANAGUA, now)).toBe("5 nov.");
  });

  it("formatDayMonthYear: siempre con el año, en la zona de la sucursal: «3 mar. 2026»", () => {
    expect(formatDayMonthYear("2026-03-03T15:00:00Z", MANAGUA)).toBe("3 mar. 2026");
    expect(formatDayMonthYear("2026-01-01T03:00:00Z", MANAGUA)).toBe("31 dic. 2025");
  });

  it("formatDayMonth: de otro año lleva el año: «11 nov. 2024»", () => {
    const now = "2026-12-28T15:00:00Z";
    expect(formatDayMonth("2024-11-11T15:00:00Z", MANAGUA, now)).toBe("11 nov. 2024");
    // 31 Dec 2025 at 9 p. m. in Managua is already 2026 in UTC: the year is the branch's.
    expect(formatDayMonth("2026-01-01T03:00:00Z", MANAGUA, now)).toBe("31 dic. 2025");
  });

  it("formatMonthHeading: mes largo con mayúscula inicial y año", () => {
    expect(formatMonthHeading(LATE, MANAGUA)).toBe("Noviembre 2026");
  });

  it("dateBlock: mes corto sin punto sobre el día", () => {
    expect(dateBlock(LATE, MANAGUA)).toEqual({ month: "nov", day: "30" });
  });
});

describe("formatList", () => {
  it("une con comas y «y» antes del último", () => {
    expect(formatList(["8:00 – 9:00 a. m."])).toBe("8:00 – 9:00 a. m.");
    expect(formatList(["a", "b"])).toBe("a y b");
    expect(formatList(["a", "b", "c"])).toBe("a, b y c");
  });
});

describe("días de calendario de la tira de una cita nueva", () => {
  it("titula un día de calendario sin que ninguna zona lo mueva", () => {
    expect(formatDayHeading("2026-12-01")).toBe("Martes 1 de dic");
    expect(formatDayHeading("2026-12-05")).toBe("Sábado 5 de dic");
  });

  it("da el día corto y el número de una casilla de la tira", () => {
    expect(dayTile("2026-12-02")).toEqual({ weekday: "mié", day: "2" });
    expect(dayTile("2026-12-31")).toEqual({ weekday: "jue", day: "31" });
  });
});

describe("fechas de una lista sin sucursal", () => {
  const zone = "America/Managua";
  const now = new Date("2026-12-24T18:00:00Z");
  const plain = (text: string) => text.replace(/\u00a0/g, " ");

  it("formatLongDay: día y mes, con el año solo si no es el actual", () => {
    expect(plain(formatLongDay("2026-12-31T18:00:00Z", zone, now))).toBe("31 de diciembre");
    expect(plain(formatLongDay("2025-11-03T18:00:00Z", zone, now))).toBe("3 de noviembre de 2025");
  });

  it("formatRecentUse: hoy y ayer con la hora, antes solo el día", () => {
    const use = (instant: string) => plain(formatRecentUse(instant, zone, now));

    expect(use("2026-12-24T15:42:00Z")).toBe("hoy, 9:42 a. m.");
    expect(use("2026-12-24T00:10:00Z")).toBe("ayer, 6:10 p. m.");
    expect(use("2026-12-22T15:00:00Z")).toBe("22 de diciembre");
    expect(use("2025-12-24T15:00:00Z")).toBe("24 de diciembre de 2025");
  });

  it("formatRecentUse: el cambio de día es el de la zona", () => {
    const instant = "2026-12-24T03:00:00Z"; // the 23rd in Managua, the 24th in UTC

    expect(plain(formatRecentUse(instant, zone, now))).toBe("ayer, 9:00 p. m.");
    expect(plain(formatRecentUse(instant, "UTC", now))).toBe("hoy, 3:00 a. m.");
  });
});
