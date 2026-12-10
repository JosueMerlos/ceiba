import { afterEach, describe, expect, it, vi } from "vitest";

import { calendarFile, downloadCalendar } from "./ics";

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

describe("downloadCalendar", () => {
  afterEach(() => vi.useRealTimers());

  it("suelta el archivo después del clic, no en el mismo instante (algunos móviles lo cancelarían)", () => {
    vi.useFakeTimers();
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:cita");
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    downloadCalendar(event);

    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:cita");
    expect(document.querySelector('a[download="cita.ics"]')).toBeNull();
  });
});
