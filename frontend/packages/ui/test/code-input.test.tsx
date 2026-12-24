import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { CodeInput } from "../src";

function Harness() {
  const [value, setValue] = useState("");
  return (
    <>
      <CodeInput
        length={6}
        value={value}
        onChange={setValue}
        label="Código de 6 dígitos"
        digitLabel={(position) => `Dígito ${position}`}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const box = (position: number) =>
  screen.getByRole("textbox", { name: `Dígito ${position}` }) as HTMLInputElement;

const latest = () => screen.getByTestId("value").textContent;

async function setup() {
  const user = userEvent.setup();
  render(<Harness />);
  return { user };
}

describe("CodeInput", () => {
  it("escribir avanza de casilla", async () => {
    const { user } = await setup();

    await user.click(box(1));
    await user.keyboard("123456");

    expect(latest()).toBe("123456");
    expect(document.activeElement).toBe(box(6));
  });

  it("escribir sobre una casilla llena la reemplaza", async () => {
    const { user } = await setup();
    await user.click(box(1));
    await user.keyboard("123");

    await user.click(box(2));
    await user.keyboard("9");

    expect(latest()).toBe("193");
  });

  it("retroceso en una casilla vacía vuelve a la anterior y la borra", async () => {
    const { user } = await setup();
    await user.click(box(1));
    await user.keyboard("12");

    await user.keyboard("{Backspace}");

    expect(latest()).toBe("1");
    expect(document.activeElement).toBe(box(2));
  });

  it("pegar «123 456» llena las seis", async () => {
    const { user } = await setup();
    await user.click(box(1));

    await user.paste("123 456");

    expect(latest()).toBe("123456");
  });

  it("pegar 8 dígitos usa 6", async () => {
    const { user } = await setup();
    await user.click(box(3));

    await user.paste("12345678");

    expect(latest()).toBe("123456");
  });

  it("el autocompletado del navegador en la primera casilla reparte el código", async () => {
    await setup();

    fireEvent.change(box(1), { target: { value: "654321" } });

    expect(latest()).toBe("654321");
  });

  it("las letras no escriben nada", async () => {
    const { user } = await setup();
    await user.click(box(1));

    await user.keyboard("ab-");

    expect(latest()).toBe("");
    expect(box(1).value).toBe("");
  });

  it("el grupo y cada casilla tienen nombre; la primera pide el código de un solo uso", async () => {
    await setup();

    expect(screen.getByRole("group", { name: "Código de 6 dígitos" })).toBeTruthy();
    expect(screen.getAllByRole("textbox")).toHaveLength(6);
    expect(box(1).getAttribute("autocomplete")).toBe("one-time-code");
    expect(box(2).getAttribute("autocomplete")).toBe("off");
  });
});
