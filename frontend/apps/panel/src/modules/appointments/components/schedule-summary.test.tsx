import { formatClock } from "@ceiba/i18n";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { scheduleSlot } from "../../../test/fixtures";
import { renderWithI18n } from "../../../test/render-with-i18n";
import { ScheduleSummary } from "./schedule-summary";

const range = (start: string, end: string) => `${formatClock(start)} – ${formatClock(end)}`;

const rows = () =>
  screen
    .getAllByRole("term")
    .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

const workWeek = [1, 2, 3, 4, 5].flatMap((day) => [
  scheduleSlot(`m${day}`, day, "08:00", "12:00"),
  scheduleSlot(`t${day}`, day, "13:00", "18:00"),
]);

describe("ScheduleSummary", () => {
  it("resume la semana por días agrupados: «Lun–Vie:», «Sáb:» y «Dom: Cerrado»", async () => {
    await renderWithI18n(
      <ScheduleSummary slots={[...workWeek, scheduleSlot("s", 6, "08:00", "13:00")]} />,
    );

    expect(rows()).toEqual([
      ["Lun–Vie:", `${range("08:00", "12:00")}, ${range("13:00", "18:00")}`],
      ["Sáb:", range("08:00", "13:00")],
      ["Dom:", "Cerrado"],
    ]);
    // The closed day reads dimmer than the open ones.
    expect(screen.getByText("Cerrado").className).toMatch(/text-muted-foreground/);
  });

  it("el sábado cerrado y el domingo con franjas quedan cada uno en su fila", async () => {
    await renderWithI18n(
      <ScheduleSummary slots={[...workWeek, scheduleSlot("d", 0, "09:00", "13:00")]} />,
    );

    expect(rows().slice(1)).toEqual([
      ["Sáb:", "Cerrado"],
      ["Dom:", range("09:00", "13:00")],
    ]);
  });

  it("sin franjas es una sola línea «Sin horario», no siete días cerrados", async () => {
    await renderWithI18n(<ScheduleSummary slots={[]} />);

    expect(screen.getByText("Sin horario")).toBeTruthy();
    expect(screen.queryAllByRole("term")).toHaveLength(0);
    expect(screen.queryByText("Cerrado")).toBeNull();
  });
});
