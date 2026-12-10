import { describe, expect, it } from "vitest";

import { calendarFile } from "./ics";

const event = {
  id: "cita-1",
  title: "Corte de dama",
  startsAt: "2026-11-16T16:00:00Z",
  endsAt: "2026-11-16T16:45:00Z",
  location: "Sucursal Centro",
};

describe("calendarFile", () => {
  it("escribe un retorno de carro suelto como \\n, sin romper la línea ni inyectar propiedades", () => {
    const file = calendarFile({
      ...event,
      location: "Centro\rATTENDEE:mailto:x@y.z\r\nDESCRIPTION:hola\nfin",
    });

    expect(file.split("\r\n")).toContain(
      "LOCATION:Centro\\nATTENDEE:mailto:x@y.z\\nDESCRIPTION:hola\\nfin",
    );
    expect(file.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });
});
