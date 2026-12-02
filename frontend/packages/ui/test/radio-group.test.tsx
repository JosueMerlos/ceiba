import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RadioGroup, RadioGroupItem } from "../src";

describe("RadioGroup", () => {
  it("elige una sola opción y no deja elegir la deshabilitada", async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(
      <RadioGroup aria-label="Día" value="lun" onValueChange={onValueChange}>
        <RadioGroupItem value="lun">Lunes</RadioGroupItem>
        <RadioGroupItem value="mar" disabled>
          Martes
        </RadioGroupItem>
        <RadioGroupItem value="mie">Miércoles</RadioGroupItem>
      </RadioGroup>,
    );
    expect(screen.getByRole("radiogroup", { name: "Día" })).toBeTruthy();
    expect(screen.getByRole("radio", { checked: true }).textContent).toBe("Lunes");

    await user.click(screen.getByRole("radio", { name: "Martes" }));
    expect(onValueChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "Miércoles" }));
    expect(onValueChange).toHaveBeenCalledWith("mie");
  });

  it("sin elección ninguna opción queda marcada", () => {
    render(
      <RadioGroup aria-label="Tarde" value="" onValueChange={() => {}}>
        <RadioGroupItem value="14:00">2:00</RadioGroupItem>
      </RadioGroup>,
    );
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });
});
