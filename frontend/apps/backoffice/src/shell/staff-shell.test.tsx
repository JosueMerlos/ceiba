import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { platformBackend, problem } from "../test/platform-backend";
import { renderApp } from "../test/render-app";

const greeting = () => screen.findByRole("heading", { name: "Organizaciones" });
const logout = () => screen.getByRole("button", { name: "Cerrar sesión" });

describe("shell del operador", () => {
  test("ofrece Organizaciones, y Sidekiq y Flipper como enlaces que sirve Rails", async () => {
    platformBackend({ signedIn: true });

    await renderApp();
    await greeting();

    const nav = screen.getByRole("navigation", { name: "Secciones de la plataforma" });
    expect(nav.textContent).toContain("Sistema");
    for (const [name, href] of [
      ["Trabajos en cola", "/sidekiq"],
      ["Funciones activas", "/flipper"],
    ]) {
      const links = screen.getAllByRole("link", { name: new RegExp(name!) });
      expect(links.map((link) => link.getAttribute("href"))).toEqual([href]);
    }
    expect(screen.getAllByRole("link", { name: "Organizaciones" })[0]!.getAttribute("href")).toBe(
      "/organizaciones",
    );
    expect(screen.getByText("Operador")).toBeTruthy();
  });

  test("una ruta desconocida muestra «no encontrada» dentro del shell", async () => {
    platformBackend({ signedIn: true });

    await renderApp({ route: "/no-existe" });

    expect(await screen.findByRole("heading", { name: "No encontramos esta página" })).toBeTruthy();
    expect(logout()).toBeTruthy();
  });

  test.each([
    ["vigente", undefined],
    ["ya vencida", () => problem(404, "route.not_found")],
  ])("cerrar una sesión %s vuelve al ingreso", async (_name, answer) => {
    const backend = platformBackend({
      signedIn: true,
      override: answer ? { logout: answer, session: undefined } : {},
    });
    const { user, app } = await renderApp();
    await greeting();

    await user.click(logout());

    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    expect(backend.calls.map((call) => call.route)).toContain("logout");
  });

  test.each([
    ["un 500", () => problem(500, "http.500")],
    ["un 403", () => problem(403, "auth.csrf_invalid")],
    ["un fallo de red", () => Response.error()],
  ])("con %s al cerrar sesión avisa y deja al operador donde estaba", async (_name, answer) => {
    platformBackend({ signedIn: true, override: { logout: answer } });
    const { user, app } = await renderApp();
    await greeting();

    await user.click(logout());

    await waitFor(() => expect(document.querySelector("[data-sonner-toast]")).toBeTruthy());
    expect(app.router.state.location.pathname).toBe("/organizaciones");
    expect(await greeting()).toBeTruthy();
  });
});
