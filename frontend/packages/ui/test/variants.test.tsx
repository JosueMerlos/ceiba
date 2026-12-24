import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, Button } from "../src";

describe("variantes que pide el lienzo", () => {
  it("la insignia de aviso usa los tokens de advertencia", () => {
    render(<Badge variant="warning">Pendiente</Badge>);

    expect(screen.getByText("Pendiente").className).toContain("bg-warning text-warning-foreground");
  });

  it.each([
    ["dark", "bg-foreground text-background"],
    ["destructive-outline", "text-destructive"],
  ] as const)("el botón %s", (variant, expected) => {
    render(<Button variant={variant}>Acción</Button>);

    expect(screen.getByRole("button", { name: "Acción" }).className).toContain(expected);
  });
});
