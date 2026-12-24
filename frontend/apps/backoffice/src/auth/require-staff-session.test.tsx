import { act, screen } from "@testing-library/react";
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

  test("si la sesión vence con el back-office abierto, vuelve al ingreso", async () => {
    let expired = false;
    platformBackend({
      signedIn: true,
      override: {
        session: () =>
          expired
            ? problem(404, "route.not_found")
            : Response.json({ data: { staff: { full_name: "Ana Ruiz" }, csrf_token: "x" } }),
      },
    });
    const { app } = await renderApp();
    await screen.findByRole("heading", { name: "Organizaciones" });

    expired = true;
    await act(() => app.queryClient.invalidateQueries());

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

    expect(await screen.findByRole("heading", { name: "Organizaciones" })).toBeTruthy();
  });
});
