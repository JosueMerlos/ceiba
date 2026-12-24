import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  organizationsBackend,
  ownerInvitation,
  problem,
  summary,
} from "../test/organizations-backend";
import { renderApp } from "../test/render-app";

const row = (name: string) => screen.findByRole("row", { name: new RegExp(name) });

const pageOf = (data: object[]) => () =>
  HttpResponse.json({ data, page: { next_cursor: null, has_more: false } });

const waiting = (name: string, status: "pending" | "expired", expires_at: string) =>
  summary(name, {
    id: `0198f0a0-0000-7000-8000-${name.length.toString().padStart(12, "0")}`,
    owner: null,
    owner_invitation: { ...ownerInvitation(status), full_name: `Dueño de ${name}`, expires_at },
  });

describe("organizaciones", () => {
  afterEach(() => vi.useRealTimers());

  test("la columna «Dueño» da el nombre y el estado de la invitación", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T15:00:00Z"));
    organizationsBackend({
      list: pageOf([
        summary("Aceptada"),
        waiting("Pendiente", "pending", "2026-12-25T15:00:00Z"),
        waiting("Vence hoy mismo", "pending", "2026-12-20T23:00:00Z"),
        waiting("Vencida ya", "expired", "2026-12-01T15:00:00Z"),
      ]),
    });

    await renderApp({ route: "/organizaciones" });

    const owner = async (name: string) => (await row(name)).textContent;
    expect(await owner("Aceptada")).toContain("Marta LópezInvitación aceptada");
    expect(await owner("Pendiente")).toContain(
      "Dueño de PendienteInvitación pendiente, vence en 5 días",
    );
    expect(await owner("Vence hoy mismo")).toContain("Invitación pendiente, vence hoy");
    expect(await owner("Vencida ya")).toContain("Dueño de Vencida yaInvitación vencida");
  });

  test("la portada es la lista, con sus datos", async () => {
    organizationsBackend();

    const { app } = await renderApp();

    const cells = await row("Clínica Sonrisas");
    expect(app.router.state.location.pathname).toBe("/organizaciones");
    for (const text of ["/c/sonrisas", "Marta López", "Activa", "2 dic 2026"]) {
      expect(cells.textContent).toContain(text);
    }
  });

  test("buscar y filtrar piden al servidor y quedan en la URL", async () => {
    const backend = organizationsBackend();
    const { user, app } = await renderApp({ route: "/organizaciones" });
    await row("Clínica Sonrisas");

    await user.type(screen.getByRole("searchbox", { name: "Buscar organizaciones" }), "sonri");
    await user.click(screen.getByRole("button", { name: "Suspendidas" }));

    await waitFor(() => {
      const last = backend.of("GET", "/organizations").at(-1)!.url.searchParams;
      expect([last.get("q"), last.get("status")]).toEqual(["sonri", "suspended"]);
    });
    const search = new URLSearchParams(app.router.state.location.search);
    expect([search.get("q"), search.get("estado")]).toEqual(["sonri", "suspendidas"]);
  });

  test("sin resultados lo dice", async () => {
    organizationsBackend({
      list: () => HttpResponse.json({ data: [], page: { next_cursor: null, has_more: false } }),
    });

    await renderApp({ route: "/organizaciones" });

    expect(await screen.findByText("Ninguna organización con ese filtro.")).toBeTruthy();
  });

  test("con error ofrece reintentar", async () => {
    let fail = true;
    organizationsBackend({
      list: () =>
        fail
          ? problem(500, "http.500")
          : HttpResponse.json({
              data: [summary("Tras el error")],
              page: { next_cursor: null, has_more: false },
            }),
    });
    const { user } = await renderApp({ route: "/organizaciones" });

    const retry = await screen.findByRole("button", { name: "Reintentar" });
    fail = false;
    await user.click(retry);

    expect(await row("Tras el error")).toBeTruthy();
  });

  test("cargar más agrega la página siguiente sin repetir filas", async () => {
    const second = { ...summary("Barbería Norte"), id: "0198f0a0-0000-7000-8000-00000000a002" };
    organizationsBackend({
      list: (request) =>
        new URL(request.url).searchParams.get("after")
          ? HttpResponse.json({ data: [second], page: { next_cursor: null, has_more: false } })
          : HttpResponse.json({
              data: [summary("Clínica Sonrisas")],
              page: { next_cursor: "c2", has_more: true },
            }),
    });
    const { user } = await renderApp({ route: "/organizaciones" });
    await row("Clínica Sonrisas");

    await user.click(screen.getByRole("button", { name: "Cargar más" }));

    expect(await row("Barbería Norte")).toBeTruthy();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
  });

  test("con la sesión vencida va al ingreso y no repite peticiones", async () => {
    const backend = organizationsBackend({ list: () => problem(404, "route.not_found") });

    const { app } = await renderApp({ route: "/organizaciones" });

    await waitFor(() => expect(app.router.state.location.pathname).toBe("/login"));
    expect(backend.of("GET", "/organizations")).toHaveLength(1);
  });

  test("«Organizaciones» en la barra lateral limpia la búsqueda", async () => {
    organizationsBackend();
    const { user, app } = await renderApp({ route: "/organizaciones?q=sonrisa" });
    const search = (await screen.findByRole("searchbox")) as HTMLInputElement;
    expect(search.value).toBe("sonrisa");

    await user.click(screen.getByRole("link", { name: "Organizaciones" }));
    await waitFor(() => expect(search.value).toBe(""));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(app.router.state.location.search).toBe("");
  });

  test.each([
    ["enseguida", 0],
    ["después de que venza la espera de la caja", 400],
  ])("«Atrás» %s tras limpiar desde la barra lateral recupera la búsqueda", async (_, wait) => {
    const backend = organizationsBackend();
    const { user, app } = await renderApp({ route: "/organizaciones" });
    const search = (await screen.findByRole("searchbox")) as HTMLInputElement;
    await user.type(search, "sonrisa");
    // The address changes before the screen does, and until it repaints the sidebar link still believes it points to
    // the current page: it would replace the search in the history. The request is only made once it has repainted.
    await waitFor(() => expect(backend.calls.at(-1)?.url.searchParams.get("q")).toBe("sonrisa"));
    await user.click(screen.getByRole("link", { name: "Organizaciones" }));
    await waitFor(() => expect(search.value).toBe(""));
    expect(app.router.state.historyAction).toBe("PUSH");

    await new Promise((resolve) => setTimeout(resolve, wait));
    await app.router.navigate(-1);
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(app.router.state.location.search).toBe("?q=sonrisa");
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("sonrisa");
  });

  test("seguir escribiendo mientras la búsqueda llega a la dirección no pierde letras", async () => {
    organizationsBackend();
    const { user, app } = await renderApp({ route: "/organizaciones" });
    const search = (await screen.findByRole("searchbox")) as HTMLInputElement;
    // The next letter arrives exactly as the box's own search reaches the address.
    const stop = app.router.subscribe((state) => {
      if (state.location.search !== "?q=son") return;
      stop();
      fireEvent.change(search, { target: { value: "sonr" } });
    });
    await user.type(search, "son");

    await waitFor(() => expect(app.router.state.location.search).toBe("?q=sonr"));
    expect(search.value).toBe("sonr");
  });

  test("filtra las que no aceptaron la invitación al dueño", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones" });
    await screen.findByRole("searchbox");

    await user.click(screen.getByRole("button", { name: "Invitación sin aceptar" }));

    await waitFor(() =>
      expect(backend.calls.at(-1)?.url.searchParams.get("owner_invitation")).toBe("unaccepted"),
    );
  });
});
