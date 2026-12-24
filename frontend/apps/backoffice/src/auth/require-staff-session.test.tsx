import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { platformBackend, problem } from "../test/platform-backend";
import { renderApp } from "../test/render-app";

describe("pantallas con sesión", () => {
  test.each(["/", "/otra-pantalla"])("sin sesión, %s lleva al ingreso", async (route) => {
    platformBackend();

    const { app } = await renderApp({ route });

    expect(await screen.findByLabelText("Correo de trabajo")).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/login");
  });

  test("un fallo al comprobar la sesión ofrece reintentar, no manda al ingreso", async () => {
    let attempts = 0;
    platformBackend({
      signedIn: true,
      override: {
        session: () =>
          ++attempts === 1
            ? problem(500, "http.500")
            : Response.json({ data: { staff: { full_name: "Ana Ruiz" }, csrf_token: "x" } }),
      },
    });
    const { user } = await renderApp();

    await user.click(await screen.findByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { name: "Hola, Ana Ruiz" })).toBeTruthy();
  });
});
