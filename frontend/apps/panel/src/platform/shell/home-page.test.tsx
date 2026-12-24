import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { agendaBackend } from "../../test/agenda-backend";
import { meFixture } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { signedInBackend } from "../../test/server";
import { summaryBackend } from "../../test/summary-backend";

const GREETING = /^(Buenos días|Buenas tardes|Buenas noches), Julia$/;
const AGENDA = { name: /^Agenda del / };
const mainNav = () => screen.findByRole("navigation", { name: "Navegación principal" });

async function home(permissions: string[], modules?: string[]) {
  signedInBackend({ me: meFixture({ permissions, modules }) });
  await renderApp();
  return mainNav();
}

const current = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);

beforeEach(() => {
  agendaBackend();
  summaryBackend();
});

describe("el inicio depende del permiso", () => {
  it("con appointments.appointment.count es el Resumen, sin redirigir", async () => {
    const nav = await home(["appointments.appointment.count"]);

    expect(await screen.findByRole("heading", { level: 1, name: GREETING })).toBeTruthy();
    expect(current(nav)).toEqual(["Resumen de citas"]);
  });

  it("quien atiende la recepción llega a la agenda", async () => {
    const nav = await home(["appointments.appointment.read"]);

    expect(await screen.findByRole("heading", AGENDA)).toBeTruthy();
    expect(current(nav)).toEqual(["Agenda"]);
  });

  it("con los dos permisos manda el Resumen", async () => {
    await home(["appointments.appointment.count", "appointments.appointment.read"]);

    expect(await screen.findByRole("heading", { level: 1, name: GREETING })).toBeTruthy();
  });

  it("con el módulo de citas apagado sigue la rejilla de accesos", async () => {
    signedInBackend({ me: meFixture({ modules: [] }) });
    await renderApp();

    expect(await screen.findByText("Su empresa todavía no tiene módulos activos.")).toBeTruthy();
  });

  it("con el módulo activo y sin esos permisos, sigue la rejilla", async () => {
    await home(["appointments.service.read"]);

    expect(await screen.findByRole("heading", { name: "Hola, Julia" })).toBeTruthy();
  });
});
