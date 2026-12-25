import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import { business, figures, metricsBackend, metricsDetail } from "../test/metrics-backend";
import { ORG_ID } from "../test/organizations-backend";
import { problem } from "../test/platform-backend";
import { renderApp } from "../test/render-app";

const route = `/metricas/${ORG_ID}`;
const heading = () => screen.findByRole("heading", { level: 1, name: "Clínica Sonrisas" });
const answer = (over: Parameters<typeof metricsDetail>[0]) => ({
  businessMetrics: () => HttpResponse.json({ data: metricsDetail(over) }),
});
const region = (name: string) => within(screen.getByRole("region", { name }));

describe("las métricas de un negocio", () => {
  test("pinta las ausencias contra su dato y las cuatro medidas", async () => {
    const { calls } = metricsBackend();

    await renderApp({ route });
    await heading();

    expect(calls.at(-1)!.url.searchParams.get("period")).toBe("8_weeks");
    expect(screen.getByText(/En Ceiba desde el 2 dic 2026/)).toBeTruthy();
    expect(screen.getByText("10 semanas completas, del 21 dic al 14 feb")).toBeTruthy();
    const absences = region("Ausencias");
    expect(absences.getByText("9 %")).toBeTruthy();
    expect(absences.getByText("18 de 200 citas terminadas")).toBeTruthy();
    expect(absences.getByText("Bajó 9 puntos")).toBeTruthy();
    expect(absences.getByText("18 %")).toBeTruthy();
    expect(absences.getByText("Antes de Ceiba: 18 %")).toBeTruthy();
    expect(absences.getByRole("button", { name: "Cambiar" })).toBeTruthy();
    expect(
      absences.getByRole("img", {
        name: "Ausencias por semana: 1 feb 13 por ciento, 8 feb 9 por ciento",
      }),
    ).toBeTruthy();
    expect(region("Citas creadas por día").getByText("en promedio, 230 en total")).toBeTruthy();
    expect(
      region("Equipo activo por día").getByRole("img", {
        name: "Equipo activo por día: 1 feb sin dato, 8 feb 5",
      }),
    ).toBeTruthy();
    expect(region("De dónde llegan las citas").getByText("50 %")).toBeTruthy();
    expect(screen.getByRole("region", { name: "De dónde llegan las citas" }).textContent).toContain(
      "Reserva en línea 115Desde el panel 115",
    );
    expect(region("Recordatorios").getByText("60 %")).toBeTruthy();
  });

  test("sin el dato de antes lo pide y no compara", async () => {
    metricsBackend(
      answer({
        organization: business({
          baseline_no_show_percent: null,
          comparison: { result: "no_baseline", points: null },
        }),
      }),
    );

    await renderApp({ route });
    await heading();

    const absences = region("Ausencias");
    expect(absences.getByText("Falta el dato de antes de Ceiba")).toBeTruthy();
    expect(absences.getByText("Falta el dato de antes")).toBeTruthy();
    expect(absences.getByRole("button", { name: "Agregar el dato" })).toBeTruthy();
    expect(absences.queryByText(/Antes de Ceiba:/)).toBeNull();
  });

  test("con pocas citas muestra cuántas y no el porcentaje", async () => {
    metricsBackend(
      answer({
        organization: business({
          weeks_count: 1,
          comparison: { result: "few", points: null },
          totals: figures({ finished: 14, no_shows: 2, no_show_percent: 14 }),
        }),
      }),
    );

    await renderApp({ route });
    await heading();

    const absences = region("Ausencias");
    expect(absences.getByText("2 de 14")).toBeTruthy();
    expect(absences.getByText("citas terminadas sin que llegara el cliente")).toBeTruthy();
    expect(absences.getByText("Pocas citas todavía")).toBeTruthy();
  });

  test("se puede ver como tabla y volver a los gráficos", async () => {
    metricsBackend();

    const { user } = await renderApp({ route });
    await heading();
    await user.click(screen.getByRole("button", { name: "Ver como tabla" }));

    const row = within(screen.getByRole("row", { name: /1 feb/ }));
    expect(row.getByText("9 (13 %)")).toBeTruthy();
    expect(row.getByText("—")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Ausencias" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "Ver gráficos" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await user.click(toggle);
    expect(screen.getByRole("region", { name: "Ausencias" })).toBeTruthy();
  });

  test("con muchas semanas rotula una de cada dos y siempre la última", async () => {
    const mondays = ["12-21", "12-28"].map((day) => `2026-${day}`);
    const january = ["01-04", "01-11", "01-18", "01-25", "02-01", "02-08"].map(
      (day) => `2027-${day}`,
    );
    const weeks = [...mondays, ...january].map((from) => ({ from, ...figures() }));
    metricsBackend(answer({ weeks }));

    await renderApp({ route });
    await heading();

    const absences = region("Ausencias");
    expect(absences.getByText("8 feb", { selector: "[data-axis]" })).toBeTruthy();
    expect(absences.queryByText("21 dic", { selector: "[data-axis]" })).toBeNull();
    expect(absences.getByText("28 dic", { selector: "[data-axis]" })).toBeTruthy();
  });

  test("sin semanas completas en el periodo deja el dato de antes y ningún gráfico", async () => {
    metricsBackend(answer({ weeks: [], organization: business({ weeks_count: 0 }) }));

    await renderApp({ route });
    await heading();

    expect(screen.getByText("Todavía no hay una semana completa que mostrar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cambiar" })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  test("una organización que no existe lo dice y vuelve a la lista", async () => {
    metricsBackend({ businessMetrics: () => problem(404, "resource.not_found") });

    await renderApp({ route });

    expect(
      await screen.findByRole("heading", { name: "No encontramos esta organización" }),
    ).toBeTruthy();
    // The menu entry and the way back.
    expect(screen.getAllByRole("link", { name: "Métricas" })).toHaveLength(2);
  });
});

describe("lo que ya no está", () => {
  test("una organización suspendida no conserva sus cifras al volver atrás", async () => {
    let suspended = false;
    metricsBackend({
      businessMetrics: () =>
        suspended
          ? problem(404, "resource.not_found")
          : HttpResponse.json({ data: metricsDetail() }),
    });
    const { user, app } = await renderApp({ route });
    await heading();

    await act(() => app.router.navigate(`/organizaciones/${ORG_ID}`));
    await user.click(await screen.findByRole("button", { name: "Suspender" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("Motivo"), "Fin del piloto");
    suspended = true;
    await user.click(within(dialog).getByRole("button", { name: "Suspender organización" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await act(() => app.router.navigate(route));

    expect(
      await screen.findByRole("heading", { name: "No encontramos esta organización" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar" })).toBeNull();
  });

  test("sin citas creadas, la barra de origen queda vacía y no llena de un lado", async () => {
    const nothing = figures({ created: 0, online: 0, online_percent: null });
    metricsBackend(answer({ organization: business({ totals: nothing }) }));

    await renderApp({ route });
    await heading();

    const origin = screen.getByRole("region", { name: "De dónde llegan las citas" });
    expect(origin.querySelector("div[aria-hidden] > .flex-1")).toBeNull();
  });
});

describe("el dato de antes de Ceiba", () => {
  const open = async (override: Parameters<typeof metricsBackend>[0] = {}) => {
    const backend = metricsBackend(override);
    const view = await renderApp({ route });
    await heading();
    await view.user.click(screen.getByRole("button", { name: "Cambiar" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    const field = dialog.getByRole("textbox", {
      name: "De cada 100 citas, a cuántas no llegaba el cliente",
    });
    const sent = () => backend.calls.filter((call) => call.method !== "GET");
    return { ...view, dialog, field, sent, calls: backend.calls };
  };
  const save = "Guardar";

  test("guarda el número y vuelve a pedir las métricas", async () => {
    const { user, dialog, field, sent, calls } = await open();
    const reads = () => calls.filter((call) => call.url.pathname.endsWith("/metrics")).length;
    const before = reads();

    await user.clear(field);
    await user.type(field, "20");
    await user.click(dialog.getByRole("button", { name: save }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.method).toBe("PUT");
    expect(sent()[0]!.body).toEqual({ percent: 20 });
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  test("cero es un dato válido", async () => {
    const { user, dialog, field, sent } = await open();

    await user.clear(field);
    await user.type(field, "0");
    await user.click(dialog.getByRole("button", { name: save }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]!.body).toEqual({ percent: 0 });
  });

  test.each(["101", "9.5", ""])("no envía «%s»", async (value) => {
    const { user, dialog, field, sent } = await open();

    await user.clear(field);
    if (value) await user.type(field, value);
    await user.click(dialog.getByRole("button", { name: save }));

    expect(await dialog.findByText("Escriba un número entero entre 0 y 100.")).toBeTruthy();
    expect(sent()).toHaveLength(0);
  });

  test("quitar el dato lo borra", async () => {
    const { user, dialog, sent } = await open();

    await user.click(dialog.getByRole("button", { name: "Quitar el dato" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sent().map((call) => call.method)).toEqual(["DELETE"]);
  });

  test("sin dato guardado no ofrece quitarlo", async () => {
    metricsBackend(
      answer({
        organization: business({
          baseline_no_show_percent: null,
          comparison: { result: "no_baseline", points: null },
        }),
      }),
    );
    const { user } = await renderApp({ route });
    await heading();

    await user.click(screen.getByRole("button", { name: "Agregar el dato" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.queryByRole("button", { name: "Quitar el dato" })).toBeNull();
  });

  test("un doble clic envía una sola vez", async () => {
    const { user, dialog, sent } = await open();

    await user.dblClick(dialog.getByRole("button", { name: save }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sent()).toHaveLength(1);
  });

  test("si falla, el diálogo sigue abierto con el error", async () => {
    const { user, dialog } = await open({
      saveBaseline: () => problem(500, "server.error"),
    });

    await user.click(dialog.getByRole("button", { name: save }));

    expect(await dialog.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
});
