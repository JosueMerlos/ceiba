import { formatClock } from "@ceiba/i18n";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { scheduleSlot } from "../../../test/fixtures";
import { renderWithI18n } from "../../../test/render-with-i18n";
import { ScheduleSummary } from "./schedule-summary";

const range = (start: string, end: string) => `${formatClock(start)} a ${formatClock(end)}`;
const declaredRange = (start: string, end: string) =>
  `${formatClock(start)} – ${formatClock(end)}`;

const rows = () =>
  screen
    .getAllByRole("term")
    .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

// The branch's week not asked for: the declared week is all there is.
const OFF = { status: "off" } as const;

const workWeek = [1, 2, 3, 4, 5].flatMap((day) => [
  scheduleSlot(`m${day}`, day, "08:00", "12:00"),
  scheduleSlot(`t${day}`, day, "13:00", "18:00"),
]);

describe("ScheduleSummary", () => {
  it("resume la semana por días agrupados: «Lun a vie», «Sáb» y «Dom»", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={[...workWeek, scheduleSlot("s", 6, "08:00", "13:00")]}
        branchWeek={OFF}
        ownerKind="professional"
      />,
    );

    expect(rows()).toEqual([
      ["Lun a vie", `${range("08:00", "12:00")}${range("13:00", "18:00")}`],
      ["Sáb", range("08:00", "13:00")],
      ["Dom", "No atiende"],
    ]);
    // The closed day reads dimmer than the open ones.
    expect(screen.getByText("No atiende").className).toMatch(/text-muted-foreground/);
  });

  it("el sábado cerrado y el domingo con franjas quedan cada uno en su fila", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={[...workWeek, scheduleSlot("d", 0, "09:00", "13:00")]}
        branchWeek={OFF}
        ownerKind="professional"
      />,
    );

    expect(rows().slice(1)).toEqual([
      ["Sáb", "No atiende"],
      ["Dom", range("09:00", "13:00")],
    ]);
  });

  it("sin franjas es una sola línea «Sin horario», no siete días cerrados", async () => {
    await renderWithI18n(<ScheduleSummary slots={[]} branchWeek={OFF} ownerKind="professional" />);

    expect(screen.getByText("Sin horario")).toBeTruthy();
    expect(screen.queryAllByRole("term")).toHaveLength(0);
    expect(screen.queryByText("Cerrado")).toBeNull();
  });
});

describe("ScheduleSummary: horario efectivo", () => {
  const branchWeek = [1, 2, 3, 4, 5].flatMap((day) => [
    scheduleSlot(`b${day}m`, day, "09:00", "13:00"),
    scheduleSlot(`b${day}t`, day, "14:00", "18:00"),
  ]);
  const declaredWeek = [1, 2, 3, 4, 5].flatMap((day) => [
    scheduleSlot(`d${day}m`, day, "08:00", "12:00"),
    scheduleSlot(`d${day}t`, day, "13:00", "17:00"),
  ]);

  it("muestra el efectivo y, si difiere, también lo declarado con su chip", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={declaredWeek}
        branchWeek={{ status: "ready", slots: branchWeek }}
        ownerKind="professional"
      />,
    );

    expect(rows()).toEqual([
      ["Lun a vie", `${range("09:00", "12:00")}${range("14:00", "17:00")}`],
      ["Sáb y dom", "No atiende"],
    ]);
    expect(screen.getByText(/^Declarado:/).textContent).toBe(
      `Declarado: Lun a vie: ${declaredRange("08:00", "12:00")}, ${declaredRange("13:00", "17:00")} · Sáb y dom: No atiende`,
    );
    expect(screen.getByText("Horas fuera de la sucursal")).toBeTruthy();
  });

  it("sin diferencia muestra solo el resumen", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={branchWeek}
        branchWeek={{ status: "ready", slots: branchWeek }}
        ownerKind="professional"
      />,
    );

    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toEqual(["Sáb y dom", "No atiende"]);
    expect(screen.queryByText(/^Declarado:/)).toBeNull();
    expect(screen.queryByText("Horas fuera de la sucursal")).toBeNull();
  });

  it("un recurso sin franjas sigue el horario de la sucursal", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={[]}
        branchWeek={{ status: "ready", slots: branchWeek }}
        ownerKind="resource"
      />,
    );

    expect(rows()).toEqual([
      ["Lun a vie", `${range("09:00", "13:00")}${range("14:00", "18:00")}`],
      ["Sáb y dom", "Cerrado"],
    ]);
    expect(screen.getByText("Sigue el horario de la sucursal")).toBeTruthy();
  });

  it("un profesional sin franjas no hereda la sucursal: «Sin horario»", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={[]}
        branchWeek={{ status: "ready", slots: branchWeek }}
        ownerKind="professional"
      />,
    );

    expect(screen.getByText("Sin horario")).toBeTruthy();
    expect(screen.queryAllByRole("term")).toHaveLength(0);
  });

  it("si todo el horario declarado queda fuera, no lo pinta como efectivo", async () => {
    const outside = [scheduleSlot("o1", 1, "06:00", "08:00")];
    await renderWithI18n(
      <ScheduleSummary
        slots={outside}
        branchWeek={{ status: "ready", slots: branchWeek }}
        ownerKind="professional"
      />,
    );

    expect(screen.getByText("Sin horario")).toBeTruthy();
    expect(screen.queryAllByRole("term")).toHaveLength(0);
    expect(screen.getByText(/^Declarado:/).textContent).toContain(declaredRange("06:00", "08:00"));
    expect(screen.getByText("Horas fuera de la sucursal")).toBeTruthy();
  });

  it("una sucursal con franjas que se tocan no inventa horas fuera de un horario que las cubre", async () => {
    const touching = [1, 2, 3, 4, 5].flatMap((day) => [
      scheduleSlot(`c${day}m`, day, "09:00", "13:00"),
      scheduleSlot(`c${day}t`, day, "13:00", "18:00"),
    ]);
    await renderWithI18n(
      <ScheduleSummary
        slots={[1, 2, 3, 4, 5].map((day) => scheduleSlot(`w${day}`, day, "09:00", "18:00"))}
        branchWeek={{ status: "ready", slots: touching }}
        ownerKind="professional"
      />,
    );

    expect(screen.queryByText(/^Declarado:/)).toBeNull();
    expect(screen.queryByText("Horas fuera de la sucursal")).toBeNull();
  });

  it("mientras carga la semana de la sucursal muestra un esqueleto, no lo declarado como si fuera efectivo", async () => {
    await renderWithI18n(
      <ScheduleSummary
        slots={workWeek}
        branchWeek={{ status: "loading" }}
        ownerKind="professional"
      />,
    );

    expect(screen.queryAllByRole("term")).toEqual([]);
    expect(screen.getByRole("status", { name: "Cargando horario" })).toBeTruthy();
  });
});
