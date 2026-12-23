import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { renderApp } from "../test/render-app";

describe("back-office app", () => {
  test("paints its own title at the root", async () => {
    await renderApp();

    expect(await screen.findByRole("heading", { name: "Ceiba Plataforma" })).toBeTruthy();
  });

  test("an unknown path shows the not-found page", async () => {
    await renderApp({ route: "/organizaciones-que-no-existen" });

    expect(await screen.findByRole("heading", { name: "No encontramos esta página" })).toBeTruthy();
  });
});
