import { act, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import { business, figures, metricsBackend, metricsList } from "../test/metrics-backend";
import { problem } from "../test/platform-backend";
import { ORG_ID, organizationDetail } from "../test/organizations-backend";
import { renderApp } from "../test/render-app";

const route = "/metricas";
const row = (name: RegExp) => screen.findByRole("row", { name });
const answer = (organizations: object[]) => ({
  metrics: () => HttpResponse.json({ data: metricsList(organizations) }),
});

describe("las métricas de todos los negocios", () => {
  test("pinta las tres tarjetas y una fila por negocio", async () => {
    metricsBackend();

    await renderApp({ route });
    const sonrisas = await row(/Clínica Sonrisas/);

    expect(screen.getByRole("heading", { level: 1, name: "Métricas" })).toBeTruthy();
    expect(screen.getByText(/del 18 de enero al 14 de febrero/)).toBeTruthy();
    expect(screen.getByText("1 de 2")).toBeTruthy();
    expect(screen.getByText("115 de 230 citas creadas, entre todos")).toBeTruthy();
    expect(screen.getByText("90 de 150 enviados, entre todos")).toBeTruthy();
    const cells = within(sonrisas);
    expect(cells.getByText("10 semanas completas")).toBeTruthy();
    expect(
      cells.getByRole("img", { name: "Antes 18 por ciento, ahora 9 por ciento" }),
    ).toBeTruthy();
    expect(cells.getByText("18 % a 9 %")).toBeTruthy();
    expect(cells.getByText("115 de 230 citas")).toBeTruthy();
    expect(cells.getByText("8.2")).toBeTruthy();
    expect(cells.getByText("230 en total")).toBeTruthy();
    expect(cells.getByText("90 de 150 enviados")).toBeTruthy();
    expect(cells.getByText("4.5")).toBeTruthy();
    expect(cells.getByRole("link", { name: /Clínica Sonrisas/ }).getAttribute("href")).toContain(
      "/metricas/",
    );
  });

  test("dice en cada negocio cómo se comparan sus ausencias", async () => {
    const named = (name: string, over: object) =>
      business({ id: `0198f0a0-0000-7000-8000-${name.padEnd(12, "0")}`, name, ...over });
    metricsBackend(
      answer([
        named("Aaa", {
          comparison: { result: "few", points: null },
          totals: figures({ finished: 14, no_shows: 2, no_show_percent: 14 }),
          weeks_count: 1,
        }),
        named("Bbb", {
          baseline_no_show_percent: null,
          comparison: { result: "no_baseline", points: null },
        }),
        named("Ccc", { comparison: { result: "lower", points: 1 } }),
        named("Ddd", { comparison: { result: "higher", points: 3 } }),
        named("Eee", { comparison: { result: "same", points: 0 } }),
      ]),
    );

    await renderApp({ route });
    const few = within(await row(/Aaa/));

    expect(few.getByText("Pocas citas todavía")).toBeTruthy();
    expect(few.getByText("2 de 14")).toBeTruthy();
    expect(few.getByText("1 semana completa")).toBeTruthy();
    expect(
      few.getByRole("img", { name: "Antes 18 por ciento, pocas citas para comparar" }),
    ).toBeTruthy();
    const unknown = within(await row(/Bbb/));
    expect(unknown.getByText("Falta el dato de antes")).toBeTruthy();
    expect(
      unknown.getByRole("img", { name: "Sin dato de antes, ahora 9 por ciento" }),
    ).toBeTruthy();
    expect(within(await row(/Ccc/)).getByText("Bajó 1 punto")).toBeTruthy();
    expect(within(await row(/Ddd/)).getByText("Subió 3 puntos")).toBeTruthy();
    expect(within(await row(/Eee/)).getByText("Igual que antes")).toBeTruthy();
  });

  test("un dato que no existe se muestra con raya, nunca como cero", async () => {
    metricsBackend(
      answer([
        business({
          totals: figures({
            online: 0,
            created: 0,
            online_percent: null,
            reminded: 0,
            confirmed: 0,
            confirmed_percent: null,
            team_per_day: null,
          }),
        }),
      ]),
    );

    await renderApp({ route });
    const cells = within(await row(/Clínica Sonrisas/));

    expect(cells.getAllByText("—")).toHaveLength(3);
    expect(cells.getByText("Sin dato")).toBeTruthy();
    expect(cells.queryByText("0 %")).toBeNull();
  });

  test("mientras llega otro periodo, las cifras de antes no toman su nombre", async () => {
    let calls = 0;
    metricsBackend({
      metrics: async () => {
        calls += 1;
        if (calls > 1) await new Promise(() => {});
        return HttpResponse.json({ data: metricsList([business()]) });
      },
    });

    const { user } = await renderApp({ route });
    await row(/Clínica Sonrisas/);
    await user.click(screen.getByRole("radio", { name: "Desde el alta" }));

    await waitFor(() => expect(calls).toBe(2));
    expect(screen.getByText(/del 18 de enero al 14 de febrero/)).toBeTruthy();
    expect(screen.getByRole("table").closest("[aria-busy]")?.getAttribute("aria-busy")).toBe(
      "true",
    );
  });

  test.each([
    ["suspender", "active"],
    ["reactivar", "suspended"],
  ])("%s una organización vuelve a pedir las métricas", async (action, status) => {
    const backend = metricsBackend({
      detail: () => HttpResponse.json({ data: organizationDetail({ status }) }),
    });
    const listCalls = () =>
      backend.calls.filter((call) => call.url.pathname.endsWith("/platform/metrics"));
    const { user, app } = await renderApp({ route });
    await row(/Clínica Sonrisas/);

    await act(() => app.router.navigate(`/organizaciones/${ORG_ID}`));
    if (action === "suspender") {
      await user.click(await screen.findByRole("button", { name: "Suspender" }));
      const dialog = await screen.findByRole("alertdialog");
      await user.type(within(dialog).getByLabelText("Motivo"), "Fin del piloto");
      await user.click(within(dialog).getByRole("button", { name: "Suspender organización" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    } else {
      await user.click(await screen.findByRole("button", { name: "Reactivar" }));
      await waitFor(() => expect(backend.calls.map((call) => call.method)).toContain("DELETE"));
    }
    await act(() => app.router.navigate(route));

    await waitFor(() => expect(listCalls()).toHaveLength(2));
  });

  test("sin semanas completas lo dice y lleva a las organizaciones", async () => {
    const empty = { ...metricsList([]), period: { key: "4_weeks", from: null, to: null } };
    metricsBackend({ metrics: () => HttpResponse.json({ data: empty }) });

    await renderApp({ route });

    expect(await screen.findByText("Todavía no hay una semana completa que mostrar")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver organizaciones" }).getAttribute("href")).toBe(
      "/organizaciones",
    );
    expect(screen.queryByRole("table")).toBeNull();
    // With no stretch to name, the introduction names none.
    expect(
      screen.getByText(
        "Cómo les va a los negocios con Ceiba. Solo conteos: aquí no hay datos de clientes.",
      ),
    ).toBeTruthy();
  });

  test("cambiar el periodo lo pide y lo deja en la dirección", async () => {
    const { calls } = metricsBackend();

    const { user, app } = await renderApp({ route });
    await row(/Clínica Sonrisas/);
    await user.click(screen.getByRole("radio", { name: "8 semanas" }));

    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get("period")).toBe("8_weeks"));
    expect(app.router.state.location.search).toBe("?periodo=8");
    expect(screen.getByRole("radio", { name: "8 semanas" })).toHaveProperty("checked", true);
  });

  test("abre el periodo de la dirección y uno desconocido usa el de siempre", async () => {
    const { calls } = metricsBackend();

    await renderApp({ route: "/metricas?periodo=alta" });
    await row(/Clínica Sonrisas/);
    expect(calls.at(-1)!.url.searchParams.get("period")).toBe("since_signup");
  });

  test("un periodo desconocido en la dirección pide cuatro semanas", async () => {
    const { calls } = metricsBackend();

    await renderApp({ route: "/metricas?periodo=xyz" });
    await row(/Clínica Sonrisas/);

    expect(calls.at(-1)!.url.searchParams.get("period")).toBe("4_weeks");
  });

  test("el límite de consultas se explica y deja reintentar", async () => {
    let limited = true;
    metricsBackend({
      metrics: () =>
        limited ? problem(429, "rate_limit.exceeded") : HttpResponse.json({ data: metricsList() }),
    });

    const { user } = await renderApp({ route });
    expect(await screen.findByText(/Demasiados intentos seguidos/)).toBeTruthy();
    limited = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await row(/Clínica Sonrisas/)).toBeTruthy();
  });

  test("el menú lleva a las métricas y marca dónde está", async () => {
    metricsBackend();

    await renderApp({ route });
    await row(/Clínica Sonrisas/);

    expect(screen.getByRole("link", { name: "Métricas" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });
});
