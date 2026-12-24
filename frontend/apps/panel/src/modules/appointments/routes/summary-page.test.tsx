import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agendaBackend } from "../../../test/agenda-backend";
import { branch, ids, meFixture, problem } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { signedInBackend } from "../../../test/server";
import {
  summaryBackend,
  summaryFigures,
  summaryFixture,
  type Summary,
} from "../../../test/summary-backend";

const COUNT = "appointments.appointment.count";
const CENTRO = { id: ids.branchA, name: "Sucursal Centro", active: true };
const ALTAMIRA = { id: ids.branchA2, name: "Sucursal Altamira", active: true };

const oneBranch = (overrides: Partial<Summary> = {}) =>
  summaryFixture({
    scope: { branch: { id: CENTRO.id, name: CENTRO.name }, branches: [CENTRO, ALTAMIRA] },
    branch_ranking: null,
    today: { appointments: 18, to_confirm: 4, free_gaps: 7 },
    ...overrides,
  });

/** A signed-in owner of the company who can switch branches; `asked` records every summary query. */
function backend(
  answer: (
    query: URLSearchParams,
    branchId: string | null,
  ) => Summary | Response | Promise<Summary> = (_, id) => (id ? oneBranch() : summaryFixture()),
  { permissions = [COUNT] } = {},
) {
  const asked: { query: string; branchId: string | null }[] = [];
  signedInBackend({
    me: (query) =>
      meFixture({
        permissions,
        branch: query.get("branch_id")
          ? branch(query.get("branch_id")!, ids.companyA, "Sucursal Centro")
          : null,
      }),
  });
  summaryBackend((query, branchId) => {
    asked.push({ query: query.toString(), branchId });
    return answer(query, branchId);
  });
  return asked;
}

const open = async (route = "/agenda/summary") => renderApp({ route });
const figures = () => screen.findByRole("list", { name: "Cifras del periodo" });
const section = (name: string) => screen.findByRole("region", { name });
const text = (element: HTMLElement) => element.textContent!.replace(/\s+/g, " ");
const pill = (name: string) =>
  within(screen.getByRole("group", { name: "Sucursal" })).getByRole("button", { name });

beforeEach(() => {
  agendaBackend();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T16:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("cifras y gráficos", () => {
  it("pinta las cuatro cifras con sus variaciones, la serie con su tabla y el pie", async () => {
    backend();
    await open();

    const list = text(await figures());
    expect(list).toContain("Citas atendidas366+9 % que noviembre a la fecha");
    expect(list).toContain("Ausencias4.1 %−1.2 puntos que el periodo anterior");
    expect(list).toContain("Reservas en línea38 %+6 puntos que el periodo anterior");
    expect(list).toContain("Ingresos por citas atendidasC$112,450+11 % que el periodo anterior");
    expect(
      screen.getByRole("img", {
        name: "Citas atendidas por día, del 1 al 15 de diciembre. Máximo: 34.",
      }),
    ).toBeTruthy();
    const table = screen.getByRole("table", { name: "Citas atendidas por día" });
    expect(within(table).getAllByRole("row")).toHaveLength(16);
    expect(text(await section("Servicios más pedidos"))).toContain("Corte clásico148");
    expect(text(await section("Profesionales con más citas"))).toContain("DBDon Efraín Blandón121");
    expect(text(await section("De dónde llegan las citas"))).toContain(
      "Reserva en línea 38 %Desde el panel 62 %",
    );
    expect(screen.getByText(/Periodos en hora de Managua\./)).toBeTruthy();
  });

  it("separa los miles también en las cifras de cuatro dígitos", async () => {
    backend(() => summaryFixture({ figures: summaryFigures({ attended: 1863 }) }));
    await open();

    expect(text(await figures())).toContain("Citas atendidas1,863");
  });

  it("con todas las sucursales compara sucursales y no muestra «Hoy en»", async () => {
    backend();
    await open();

    expect(text(await section("Citas por sucursal"))).toContain("Sucursal Altamira161");
    expect(screen.queryByRole("region", { name: /^Hoy en/ })).toBeNull();
    expect(screen.getByText("Barbería El Güegüense · todas las sucursales")).toBeTruthy();
  });

  it("con una sucursal muestra su día y no la comparación entre sucursales", async () => {
    backend(() => oneBranch());
    await open();

    const today = text(await section("Hoy en Sucursal Centro"));
    expect(today).toContain("Citas de hoy18");
    expect(today).toContain("Por confirmar4");
    expect(today).toContain("Huecos libres esta tarde7");
    expect(screen.queryByRole("region", { name: "Citas por sucursal" })).toBeNull();
  });
});

describe("alcance", () => {
  it("una píldora cambia el contexto, conserva el periodo y no deja cifras de antes", async () => {
    const asked = backend((_, branchId) =>
      branchId ? oneBranch({ figures: summaryFigures({ attended: 205 }) }) : summaryFixture(),
    );
    const { user } = await open("/agenda/summary?period=quarter");
    await figures();

    await user.click(pill("Sucursal Centro"));

    await section("Hoy en Sucursal Centro");
    expect(text(await figures())).toContain("Citas atendidas205");
    expect(asked.at(-1)).toEqual({ query: "period=quarter", branchId: ids.branchA });
    expect(pill("Sucursal Centro").getAttribute("aria-pressed")).toBe("true");
  });

  it("las flechas del teclado no cambian de sucursal", async () => {
    const asked = backend();
    const { user } = await open();
    await figures();
    pill("Todas las sucursales").focus();

    await user.keyboard("{ArrowRight}{ArrowRight}");

    expect(asked).toHaveLength(1);
  });

  it("con una sola sucursal no hay píldoras", async () => {
    backend(() => summaryFixture({ scope: { branch: CENTRO, branches: [CENTRO] } }));
    await open();
    await figures();

    expect(screen.queryByRole("group", { name: "Sucursal" })).toBeNull();
  });

  it("una sucursal inactiva no tiene píldora", async () => {
    backend(() =>
      summaryFixture({
        scope: { branch: null, branches: [CENTRO, { ...ALTAMIRA, active: false }] },
      }),
    );
    await open();
    await figures();

    const names = within(screen.getByRole("group", { name: "Sucursal" }))
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual(["Todas las sucursales", "Sucursal Centro"]);
  });

  it("«Ir a la agenda» aparece solo para quien puede abrirla", async () => {
    backend(undefined, { permissions: [COUNT, "appointments.appointment.read"] });
    await open();

    expect(await screen.findByRole("link", { name: "Ir a la agenda" })).toBeTruthy();
  });

  it("sin permiso de agenda no hay enlace", async () => {
    backend();
    await open();
    await figures();

    expect(screen.queryByRole("link", { name: "Ir a la agenda" })).toBeNull();
  });
});

describe("periodo", () => {
  it("en el periodo en curso no avanza, y «anterior» pide el mes anterior", async () => {
    const asked = backend();
    const { user } = await open();
    await figures();
    const next = screen.getByRole("button", { name: "Periodo siguiente" });

    await user.click(next);
    expect(next.getAttribute("aria-disabled")).toBe("true");
    expect(asked).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Periodo anterior" }));
    await waitFor(() => expect(asked.at(-1)?.query).toBe("period=month&date=2026-11-01"));
  });

  it("pulsar dos veces «siguiente» mientras carga no pide un periodo futuro", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const month = (from: string) =>
      summaryFixture({
        period: { ...summaryFixture().period, from, in_progress: from === "2026-12-01" },
      });
    const asked = backend((query) => {
      const date = query.get("date");
      return date === "2026-12-01" ? gate.then(() => month(date)) : month(date ?? "2026-12-01");
    });
    const { user } = await open();
    await figures();
    await user.click(screen.getByRole("button", { name: "Periodo anterior" }));
    await screen.findByText("Noviembre 2026");

    const next = screen.getByRole("button", { name: "Periodo siguiente" });
    await user.click(next);
    await user.click(next);
    release();

    await screen.findByText("Diciembre 2026");
    expect(asked.map((each) => each.query)).not.toContain("period=month&date=2027-01-01");
  });

  it("volver al periodo actual con las flechas y cambiar de tipo sigue en el actual", async () => {
    const asked = backend((query) => {
      const unit = query.get("period") as Summary["period"]["unit"];
      const current = unit === "year" ? "2026-01-01" : "2026-12-01";
      const from = query.get("date") ?? current;
      return summaryFixture({
        period: { ...summaryFixture().period, unit, from, in_progress: from === current },
      });
    });
    const { user } = await open("/agenda/summary?period=year");
    await figures();
    await user.click(screen.getByRole("button", { name: "Periodo anterior" }));
    await screen.findByText("2025");
    await user.click(screen.getByRole("button", { name: "Periodo siguiente" }));
    await screen.findByText("2026");

    await user.click(screen.getByRole("radio", { name: "Mes" }));

    await waitFor(() => expect(asked.at(-1)?.query).toBe("period=month"));
  });

  /** A backend whose answer for one query waits until released, painting each period by what was asked. */
  function gatedBackend(held: (query: URLSearchParams) => boolean) {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const asked = backend((query) => {
      const unit = query.get("period") as Summary["period"]["unit"];
      const current = unit === "year" ? "2026-01-01" : "2026-12-01";
      const from = query.get("date") ?? current;
      const data = summaryFixture({
        period: { ...summaryFixture().period, unit, from, in_progress: from === current },
      });
      return held(query) ? gate.then(() => data) : data;
    });
    return { asked, release: () => release() };
  }

  it("cambiar de tipo mientras carga un periodo pasado conserva ese periodo", async () => {
    const { asked, release } = gatedBackend((query) => query.get("date") === "2025-01-01");
    const { user } = await open("/agenda/summary?period=year");
    await figures();
    await user.click(screen.getByRole("button", { name: "Periodo anterior" }));

    await user.click(screen.getByRole("radio", { name: "Mes" }));

    await waitFor(() => expect(asked.at(-1)?.query).toBe("period=month&date=2025-01-01"));
    release();
  });

  it("las flechas esperan a que llegue el tipo de periodo elegido", async () => {
    const { asked, release } = gatedBackend((query) => query.get("period") === "month");
    const { user } = await open("/agenda/summary?period=year");
    await figures();
    await user.click(screen.getByRole("radio", { name: "Mes" }));
    const previous = screen.getByRole("button", { name: "Periodo anterior" });

    await user.click(previous);

    expect(previous.getAttribute("aria-disabled")).toBe("true");
    expect(asked.map((each) => each.query)).toEqual(["period=year", "period=month"]);
    release();
  });

  it("de un periodo que el servidor rechaza, «Reintentar» vuelve al actual", async () => {
    backend((query) =>
      query.get("date")
        ? HttpResponse.json(problem(400, "request.bad_request"), { status: 400 })
        : summaryFixture(),
    );
    const { user } = await open("/agenda/summary?period_date=2030-01-01");

    await user.click(await screen.findByRole("button", { name: "Reintentar" }));

    expect(await figures()).toBeTruthy();
  });

  it("elegir «Trimestre» lo pide y lo deja en la dirección", async () => {
    const asked = backend();
    const { user, app } = await open();
    await figures();

    await user.click(screen.getByRole("radio", { name: "Trimestre" }));

    await waitFor(() => expect(asked.at(-1)?.query).toBe("period=quarter"));
    expect(app.router.state.location.search).toBe("?period=quarter");
  });

  it("ignora un periodo o una fecha inválidos en la dirección", async () => {
    const asked = backend();
    await open("/agenda/summary?period=week&period_date=ayer");
    await figures();

    expect(asked[0]?.query).toBe("period=month");
  });

  it("saluda según la hora de la empresa, no la del navegador", async () => {
    vi.setSystemTime(new Date("2026-12-16T02:00:00Z"));
    backend();
    await open();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Buenas noches, Julia" }),
    ).toBeTruthy();
  });
});

describe("estados", () => {
  it("al cargar lo anuncia, y al cambiar de periodo deja las cifras marcadas como ocupadas", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    backend((query) =>
      query.get("period") === "year" ? gate.then(() => summaryFixture()) : summaryFixture(),
    );
    const { user } = await open();
    await figures();

    await user.click(screen.getByRole("radio", { name: "Año" }));

    const busy = await waitFor(() => {
      const element = document.querySelector("[aria-busy='true']");
      expect(element).toBeTruthy();
      return element!;
    });
    expect(busy.textContent).toContain("366");
    release();
    await waitFor(() => expect(document.querySelector("[aria-busy='true']")).toBeNull());
  });

  it.each([
    [500, "internal.error"],
    [429, "rate_limit.exceeded"],
  ])("con un %i ofrece reintentar y se recupera", async (status, code) => {
    let failing = true;
    backend(() =>
      failing ? HttpResponse.json(problem(status, code), { status }) : summaryFixture(),
    );
    const { user } = await open();

    const retry = await screen.findByRole("button", { name: "Reintentar" });
    expect(screen.getByRole("heading", { level: 1, name: "Hola, Julia" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Cifras del periodo" })).toBeNull();
    failing = false;
    await user.click(retry);

    expect(await figures()).toBeTruthy();
  });

  it("sin datos en el periodo no inventa porcentajes", async () => {
    const empty = summaryFigures({
      attended: 0,
      no_shows: 0,
      no_show_rate: null,
      bookings: 0,
      online_bookings: 0,
      online_rate: null,
      revenue: { amount_minor: 0, currency: "NIO" },
    });
    backend(() =>
      summaryFixture({
        figures: empty,
        comparison: {
          from: "2026-11-01",
          through: "2026-11-15",
          first_period: true,
          figures: null,
        },
        series: { unit: "day", buckets: [{ from: "2026-12-01", attended: 0 }] },
        top_services: [],
        top_professionals: [],
        branch_ranking: [],
      }),
    );
    await open();

    const list = text(await figures());
    expect(list).toBe(
      "Citas atendidas0Ausencias—Sin datosReservas en línea—Sin datosIngresos por citas atendidasC$0",
    );
    expect(screen.getAllByText("Todavía no hay citas atendidas en este periodo.")).toHaveLength(4);
    expect(screen.getByText("Sin citas en este periodo.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NaN|null|(^|[^\d.])0\s%/);
  });
});
