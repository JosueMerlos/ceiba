import { phoneScreen } from "../../test/screen-size";
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API, ids, meFixture, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend } from "../../test/server";

const KEYS = `${API}/api/v1/organizations/${ids.orgA}/api_keys`;
const TOKEN = `cb_live_${"9xD4tRw8Lz".repeat(3)}P1`;
const DAY = 86_400_000;

const apiKey = (overrides: object = {}) => ({
  id: "k1",
  name: "Sitio web de la clínica",
  prefix: "cb_live_7Kq2M9xD",
  scopes: ["read:appointments", "write:appointments"],
  created_at: "2025-11-03T18:00:00Z",
  created_by_name: "Marcela Rivas",
  last_used_at: new Date().toISOString(),
  expires_at: null,
  rotatable: true,
  ...overrides,
});

const current = apiKey({ rotatable: false });
const previous = apiKey({
  id: "k2",
  prefix: "cb_live_P4tA8rJw",
  scopes: ["read:appointments"],
  last_used_at: null,
  expires_at: new Date(Date.now() + 5 * DAY - 1000).toISOString(),
  rotatable: false,
});

function backend(keys: object[] = [], permissions = ["platform.api_key.manage"]) {
  const state = { keys, requests: 0 };
  signedInBackend({ me: meFixture({ role: "org_owner", extraPermissions: permissions }) });
  server.use(
    http.get(KEYS, () => {
      state.requests += 1;
      return HttpResponse.json({ data: state.keys });
    }),
  );
  return state;
}

afterEach(() => vi.restoreAllMocks());

const open = () => renderApp({ route: "/claves-de-api" });
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const dialog = (name: string, role = "dialog") => screen.findByRole(role, { name });

describe("claves de API: acceso", () => {
  it("quien la administra la ve en el menú y la abre", async () => {
    backend();
    await open();

    expect(await screen.findByRole("heading", { name: "Todavía no hay claves" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Claves de API" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Claves de API" })).toBeTruthy();
    expect(screen.getByText(/se conecte con la agenda de Barbería El Güegüense/)).toBeTruthy();
  });

  it("sin el permiso no hay menú, ni pantalla, ni petición", async () => {
    const state = backend([], []);
    await open();

    expect(await screen.findByText("No tiene permiso para ver esto")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Claves de API" })).toBeNull();
    expect(state.requests).toBe(0);
  });
});

describe("claves de API: lista", () => {
  it("columnas en orden y los textos de cada clave", async () => {
    backend([current, previous]);
    await open();

    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Clave", "Permisos", "Creada", "Último uso", "Estado", "Acciones"]);
    const [, first, second] = within(table).getAllByRole("row");
    expect(first!.textContent).toContain("cb_live_7Kq2M9xD…");
    expect(within(first!).getByText("Ver y crear citas")).toBeTruthy();
    expect(within(first!).getByText("3 de noviembre de 2025, Marcela Rivas")).toBeTruthy();
    expect(within(first!).getByText(/^hoy, /)).toBeTruthy();
    expect(within(first!).getByText("Activa")).toBeTruthy();
    expect(within(second!).getByText("Sitio web de la clínica (anterior)")).toBeTruthy();
    expect(within(second!).getByText("Ver citas")).toBeTruthy();
    expect(within(second!).getByText("Nunca")).toBeTruthy();
    expect(within(second!).getByText("Se apaga en 5 días")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rotar la clave/ })).toBeNull();
  });

  it("con dos claves no se puede crear y se dice por qué", async () => {
    backend([current, previous]);
    const { user } = await open();

    const create = await button("Crear una clave");
    expect(create.getAttribute("aria-disabled")).toBe("true");
    const note = document.getElementById(create.getAttribute("aria-describedby")!);
    expect(note!.textContent).toBe(
      "Puede tener 2 claves activas a la vez. Para crear otra, espere a que la anterior se apague o revóquela.",
    );
    await user.click(create);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sin claves invita a crear la primera, sin botón en la cabecera", async () => {
    backend();
    await open();

    expect(await screen.findByRole("heading", { name: "Todavía no hay claves" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Crear una clave" })).toHaveLength(1);
  });

  it("en el celular, tarjetas en vez de tabla", async () => {
    phoneScreen();
    backend([apiKey({ last_used_at: null })]);
    await open();

    const card = await screen.findByRole("listitem", { name: "Sitio web de la clínica" });
    expect(card.textContent).toContain("Ver y crear citas. Último uso: nunca.");
    expect(within(card).getByRole("button", { name: /^Rotar la clave/ })).toBeTruthy();
    expect(within(card).getByRole("button", { name: /^Revocar la clave/ })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("claves de API: tope sin rotación", () => {
  it("con dos claves que no vencen pide revocar una, sin mandar a esperar", async () => {
    backend([current, apiKey({ id: "k2", name: "Facturación", rotatable: false })]);
    await open();

    expect(await screen.findByText(/Para crear o rotar una, revoque otra/)).toBeTruthy();
    expect(screen.queryByText(/se apague/)).toBeNull();
  });
});

describe("claves de API: diálogos", () => {
  it("crear envía nombre y permisos, muestra la clave una vez y la olvida al cerrar", async () => {
    const state = backend();
    let body: unknown;
    server.use(
      http.post(KEYS, async ({ request }) => {
        body = await request.json();
        state.keys = [apiKey()];
        return HttpResponse.json({ data: { ...apiKey(), token: TOKEN } }, { status: 201 });
      }),
    );
    const { user, app } = await open();

    await user.click(await button("Crear una clave"));
    const form = await dialog("Crear una clave");
    expect(within(form).queryByRole("button", { name: "Cerrar" })).toBeNull();
    await user.type(within(form).getByRole("textbox", { name: "Nombre" }), "Sitio web");
    await user.click(within(form).getByRole("checkbox", { name: /Crear y cambiar citas/ }));
    await user.click(within(form).getByRole("button", { name: "Crear la clave" }));

    const created = await dialog("Copie su clave ahora");
    expect(body).toEqual({
      name: "Sitio web",
      scopes: ["read:appointments", "write:appointments"],
    });
    expect(within(created).getByText(TOKEN)).toBeTruthy();
    expect(within(created).queryByRole("button", { name: "Cancelar" })).toBeNull();
    await user.click(within(created).getByRole("button", { name: "Copiar" }));
    expect(await within(created).findByRole("button", { name: "Copiada" })).toBeTruthy();

    const done = within(created).getByRole("button", { name: "Listo" });
    expect(done.getAttribute("aria-disabled")).toBe("true");
    await user.click(done);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Copie su clave ahora" })).toBeTruthy();

    await user.click(within(created).getByRole("checkbox", { name: /Ya guardé la clave/ }));
    await user.click(done);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.textContent).not.toContain(TOKEN);
    await waitFor(() => {
      const caches = [
        app.queryClient
          .getMutationCache()
          .getAll()
          .map((mutation) => mutation.state.data),
        app.queryClient
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ];
      expect(JSON.stringify(caches)).not.toContain(TOKEN);
    });
  });

  it("si no se puede copiar, avisa y la clave queda a la vista", async () => {
    backend();
    server.use(
      http.post(KEYS, () =>
        HttpResponse.json({ data: { ...apiKey(), token: TOKEN } }, { status: 201 }),
      ),
    );
    const { user } = await open();
    await user.click(await button("Crear una clave"));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Sitio web");
    await user.click(screen.getByRole("button", { name: "Crear la clave" }));
    const created = await dialog("Copie su clave ahora");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));

    await user.click(within(created).getByRole("button", { name: "Copiar" }));

    expect((await within(created).findByRole("alert")).textContent).toContain("cópiela a mano");
    expect(within(created).getByText(TOKEN)).toBeTruthy();
  });

  it("sin nombre o sin permisos no envía, y ver y cambiar van encadenados", async () => {
    backend();
    const { user } = await open();
    await user.click(await button("Crear una clave"));
    const form = await dialog("Crear una clave");
    const read = within(form).getByRole("checkbox", { name: /Ver citas y servicios/ });
    const write = within(form).getByRole("checkbox", { name: /Crear y cambiar citas/ });
    expect([read.getAttribute("aria-checked"), write.getAttribute("aria-checked")]).toEqual([
      "true",
      "false",
    ]);

    await user.click(write);
    await user.click(read);
    expect(write.getAttribute("aria-checked")).toBe("false");
    await user.click(within(form).getByRole("button", { name: "Crear la clave" }));

    expect(within(form).getByText("Elija qué puede hacer la clave.")).toBeTruthy();
    expect(within(form).getByText("Escriba un nombre.")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("el tope del servidor se lee dentro del diálogo", async () => {
    backend();
    server.use(
      http.post(KEYS, () =>
        HttpResponse.json(problem(409, "api_key.limit_reached", "x"), { status: 409 }),
      ),
    );
    const { user } = await open();
    await user.click(await button("Crear una clave"));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Sitio web");
    await user.click(screen.getByRole("button", { name: "Crear la clave" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Ya tiene 2 claves activas.");
    expect(screen.getByRole("dialog", { name: "Crear una clave" })).toBeTruthy();
  });

  it("rotar dice cuándo se apaga la anterior y muestra la nueva", async () => {
    const state = backend([apiKey()]);
    server.use(
      http.post(`${KEYS}/k1/rotation`, () => {
        state.keys = [current, previous];
        return HttpResponse.json(
          { data: { ...apiKey({ id: "k3" }), token: TOKEN } },
          { status: 201 },
        );
      }),
    );
    const { user } = await open();

    await user.click(await button("Rotar la clave Sitio web de la clínica"));
    const rotate = await dialog("Rotar «Sitio web de la clínica»");
    const off = new Intl.DateTimeFormat("es-NI", { day: "numeric", month: "long" }).format(
      new Date(Date.now() + 7 * DAY),
    );
    expect(within(rotate).getAllByRole("listitem")[1]!.textContent).toContain(off);
    await user.click(within(rotate).getByRole("button", { name: "Rotar la clave" }));

    expect(within(await dialog("Copie su clave ahora")).getByText(TOKEN)).toBeTruthy();
  });

  it("al revocar dice cuál de las dos es", async () => {
    backend([current, previous]);
    const { user } = await open();

    await user.click(await button("Revocar la clave Sitio web de la clínica (anterior)"));

    expect(
      await dialog("¿Revocar «Sitio web de la clínica (anterior)»?", "alertdialog"),
    ).toBeTruthy();
  });

  it("mientras emite la clave, Cancelar espera", async () => {
    backend();
    server.use(http.post(KEYS, () => new Promise<never>(() => {})));
    const { user } = await open();

    await user.click(await button("Crear una clave"));
    const box = within(await dialog("Crear una clave"));
    await user.type(box.getByLabelText("Nombre"), "Sitio web");
    await user.click(box.getByRole("button", { name: "Crear la clave" }));

    await waitFor(() =>
      expect(box.getByRole<HTMLButtonElement>("button", { name: "Cancelar" }).disabled).toBe(true),
    );
  });

  it("revocar pregunta antes, quita la clave y lo dice", async () => {
    const state = backend([apiKey({ last_used_at: null })]);
    server.use(
      http.delete(`${KEYS}/k1`, () => {
        state.keys = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await open();

    await user.click(await button("Revocar la clave Sitio web de la clínica"));
    const confirm = await dialog("¿Revocar «Sitio web de la clínica»?", "alertdialog");
    expect(within(confirm).getByText("Último uso: nunca")).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Revocar la clave" }));

    expect(await screen.findByRole("heading", { name: "Todavía no hay claves" })).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await screen.findByText("Clave revocada")).toBeTruthy();
  });
});
