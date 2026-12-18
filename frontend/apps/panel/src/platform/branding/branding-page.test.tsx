import { act, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API, brandingFixture, company, ids, meFixture, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { phoneScreen, rotatingScreen } from "../../test/screen-size";
import { server, signedInBackend } from "../../test/server";

const PERMISSION = "platform.branding.update";
const ROUTE = "/settings/branding";
const salon = company(ids.companyA, "Salon Estilo");
const brandingUrl = `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/branding`;

const manager = () =>
  signedInBackend({
    me: meFixture({ role: "company_manager", company: salon, extraPermissions: [PERMISSION] }),
    companies: [salon],
  });

const stubBranding = (body = brandingFixture()) =>
  server.use(
    http.get(brandingUrl, () => HttpResponse.json(body)),
    http.get(`${API}/api/public/v1/c/salon-estilo/branding`, () => HttpResponse.json(body)),
  );

const preview = () => screen.getByRole("region", { name: "Vista previa de la reserva" });
const scope = () => preview().querySelector<HTMLElement>("[data-brand-scope]")!;

let created = 0;
beforeEach(() => {
  created = 0;
  URL.createObjectURL = vi.fn(() => `blob:preview-${++created}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

// Tests that read the multipart body avoid files: jsdom's File cannot cross into undici (the fetch behind MSW), so the
// real file payload is covered by the api-client test, which runs without jsdom.

const png = (name = "logo.png", type = "image/png") =>
  new File([new Uint8Array([137, 80])], name, { type });

describe("pantalla de marca", () => {
  it("un company_manager ve la pantalla y el ítem de menú, y la vista previa cambia al escribir #FFFF00", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });

    expect(await screen.findByRole("heading", { name: "Marca" })).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Navegación principal" });
    expect(within(nav).getByRole("link", { name: "Marca" })).toBeTruthy();

    await user.type(screen.getByLabelText("Color principal"), "#FFFF00");

    expect(scope().style.getPropertyValue("--brand-primary")).toBe("#FFFF00");
    expect(scope().style.getPropertyValue("--brand-primary-foreground")).toBe(
      "var(--palette-kapok-900)",
    );
    expect(scope().style.getPropertyValue("--ring")).toBe("var(--palette-canopy-500)");
    expect(screen.getByText(/el texto se mostrará oscuro para que se lea/i)).toBeTruthy();
    expect(screen.getByText(/borde de foco usará el verde de Ceiba/i)).toBeTruthy();
    expect(within(preview()).getByText("Continuar")).toBeTruthy();
  });

  it("avisa cuando un tono medio no admite texto legible y la vista previa usa el color de la plataforma", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });

    await screen.findByRole("heading", { name: "Marca" });
    await user.type(screen.getByLabelText("Color principal"), "#777777");

    expect(scope().style.getPropertyValue("--brand-primary")).toBe("");
    expect(screen.getByText(/no permite un texto legible/i)).toBeTruthy();
  });

  it("sin permiso: muestra 'sin acceso', no hay ítem de menú y no se pide la marca", async () => {
    signedInBackend({
      me: meFixture({ role: "receptionist", company: salon }),
      companies: [salon],
    });
    await renderApp({ route: ROUTE });

    expect(
      await screen.findByRole("heading", { name: "No tiene permiso para ver esto" }),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Marca" })).toBeNull();
  });

  it("precarga lo guardado: nombre, lema, colores y fuente", async () => {
    manager();
    stubBranding(
      brandingFixture({
        brand_name: "Salón Estilo",
        tagline: "Su estilo, su momento",
        primary_color: "#8B2F5C",
        font_choice: "nunito",
      }),
    );
    await renderApp({ route: ROUTE });

    expect(await screen.findByDisplayValue("Salón Estilo")).toBeTruthy();
    expect(screen.getByDisplayValue("#8B2F5C")).toBeTruthy();
    expect((screen.getByRole("radio", { name: /Nunito/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("guarda con multipart y token CSRF, con los textos que el usuario escribió", async () => {
    manager();
    stubBranding();
    let received: { form: FormData; csrf: string | null; contentType: string | null } | undefined;
    server.use(
      http.patch(brandingUrl, async ({ request }) => {
        received = {
          form: await request.formData(),
          csrf: request.headers.get("x-csrf-token"),
          contentType: request.headers.get("content-type"),
        };
        return HttpResponse.json(brandingFixture({ brand_name: "Salón Estilo" }));
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), "Salón Estilo");
    await user.type(screen.getByLabelText("Color principal"), "#8B2F5C");

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.csrf).toBe("csrf-de-prueba");
    expect(received!.form.get("brand_name")).toBe("Salón Estilo");
    expect(received!.form.get("primary_color")).toBe("#8B2F5C");
    expect(received!.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(received!.form.has("logo")).toBe(false);
    expect(await screen.findByText("Marca guardada")).toBeTruthy();
  });

  it("un 422 por un archivo inválido se muestra bajo el campo del logo y se anuncia", async () => {
    manager();
    stubBranding();
    server.use(
      http.patch(brandingUrl, () =>
        HttpResponse.json(
          {
            ...problem(422, "request.invalid"),
            errors: [{ field: "logo", code: "invalid_file_type", message: "tipo inválido" }],
          },
          { status: 422 },
        ),
      ),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.upload(await screen.findByLabelText("Logo"), png("svg-as.png"));

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("El archivo no es una imagen PNG, JPG o WebP.");
    const input = screen.getByLabelText("Logo");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(alert.id);
    expect(document.activeElement).toBe(input);
  });

  it("un 413 problem+json se muestra como alerta en el formulario", async () => {
    manager();
    stubBranding();
    server.use(
      http.patch(brandingUrl, () =>
        HttpResponse.json(problem(413, "request.too_large"), { status: 413 }),
      ),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.upload(await screen.findByLabelText("Logo"), png());

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Los archivos pesan demasiado en total. Elija unos más livianos.",
    );
    expect(document.activeElement).toBe(alert);
  });

  it("un 413 del proxy que no es problem+json también se muestra como alerta", async () => {
    manager();
    stubBranding();
    server.use(
      http.patch(brandingUrl, () => new HttpResponse("Request Entity Too Large", { status: 413 })),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), "Salón");

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Los archivos pesan demasiado en total. Elija unos más livianos.",
    );
  });

  it("un archivo que supera el límite de su tipo se bloquea antes de enviar nada", async () => {
    manager();
    stubBranding();
    let requests = 0;
    server.use(
      http.patch(brandingUrl, () => {
        requests += 1;
        return HttpResponse.json(brandingFixture());
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    const big = new File([new Uint8Array(200 * 1024 + 1)], "favicon.png", { type: "image/png" });
    await user.upload(await screen.findByLabelText("Ícono de pestaña"), big);

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("El archivo pesa demasiado. Elija uno más liviano.");
    expect(screen.getByLabelText("Ícono de pestaña").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Ícono de pestaña"));
    expect(requests).toBe(0);
  });

  it("adversarial: un color mal escrito se señala bajo su campo y no se envía nada", async () => {
    manager();
    stubBranding();
    const patch = vi.fn();
    server.use(http.patch(brandingUrl, () => (patch(), HttpResponse.json(brandingFixture()))));
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Color de acento"), "#12");

    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Use el formato #RRGGBB, por ejemplo #1D6C4E.",
    );
    expect(patch).not.toHaveBeenCalled();
  });

  it("quitar un archivo guardado envía remove[]; la vista previa local se libera al reemplazar y al quitar", async () => {
    manager();
    stubBranding(
      brandingFixture({
        assets: {
          logo: { x1: "/api/storage/logo1.webp", x2: "/api/storage/logo2.webp" },
          banner: null,
          favicon: null,
        },
      }),
    );
    let form: FormData | undefined;
    server.use(
      http.patch(brandingUrl, async ({ request }) => {
        form = await request.formData();
        return HttpResponse.json(brandingFixture());
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.click(await screen.findByRole("button", { name: "Quitar logo" }));
    await user.upload(screen.getByLabelText("Banner"), png("a.png"));
    await user.upload(screen.getByLabelText("Banner"), png("b.png"));
    await user.click(screen.getByRole("button", { name: "Quitar banner" }));

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    await waitFor(() => expect(form).toBeDefined());
    expect(form!.getAll("remove[]")).toEqual(["logo"]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-2");
    expect(form!.has("banner")).toBe(false);
  });

  it("pulsar Enter en un campo guarda la marca", async () => {
    manager();
    stubBranding();
    let received: FormData | undefined;
    server.use(
      http.patch(brandingUrl, async ({ request }) => {
        received = await request.formData();
        return HttpResponse.json(brandingFixture({ brand_name: "Salón" }));
      }),
    );
    const { user } = await renderApp({ route: ROUTE });

    await user.type(await screen.findByLabelText("Nombre comercial"), "Salón{Enter}");

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.get("brand_name")).toBe("Salón");
  });
});

describe("disposición del tablero", () => {
  const notice = /El texto blanco se lee bien sobre el color principal/;
  const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
  const saved = () =>
    brandingFixture({
      brand_name: "Barbería El Güegüense",
      tagline: "Tradición y oficio desde 1968",
      primary_color: "#1D4F7A",
    });

  it("las secciones van en orden, con la vista previa de la reserva al final", async () => {
    manager();
    stubBranding();
    await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { level: 1, name: "Marca" });

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      "Empresa",
      "Estilo",
      "Colores",
      "Fuente",
      "Logo",
      "Banner",
      "Ícono de pestaña",
      "Vista previa de la reserva",
    ]);
    expect(screen.getByText("Configuración")).toBeTruthy();
  });

  it("la vista previa es la primera pantalla de la reserva, con iniciales de la primera y la última palabra", async () => {
    manager();
    stubBranding(saved());
    await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { level: 1, name: "Marca" });

    const sample = within(preview());
    expect(sample.getByText("BG")).toBeTruthy();
    expect(sample.getByText("Barbería El Güegüense")).toBeTruthy();
    expect(sample.getByText("Tradición y oficio desde 1968")).toBeTruthy();
    expect(sample.getByText("¿Qué se quiere hacer?")).toBeTruthy();
    expect(sample.getByText(/^40\smin · C\$250\.00$/)).toBeTruthy();
    expect(sample.getByText(/^45\smin · C\$300\.00$/)).toBeTruthy();
    expect(sample.getByText("Ver aviso de privacidad")).toBeTruthy();
  });

  it("las iniciales de la fila Logo usan los colores que se están editando, con texto oscuro si hace falta", async () => {
    manager();
    stubBranding(saved());
    const { user } = await renderApp({ route: ROUTE });
    const primary = await screen.findByLabelText("Color principal");
    await user.clear(primary);
    await user.type(primary, "#FFFF00");

    const mark = document.querySelector<HTMLElement>(
      "[data-slot=file-drop] [data-slot=brand-mark]",
    )!;
    expect(mark.textContent).toBe("BG");
    expect(mark.style.backgroundColor).toBe("rgb(255, 255, 0)");
    expect(mark.style.color).toBe("var(--palette-kapok-900)");
  });

  it("avisa que el texto blanco se lee bien solo cuando el principal lleva texto blanco", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    const primary = await screen.findByLabelText("Color principal");
    expect(within(preview()).getByRole("status").textContent).toMatch(notice);

    await user.type(primary, "#FFFF00");
    expect(within(preview()).getByRole("status").textContent).not.toMatch(notice);

    await user.clear(primary);
    await user.type(primary, "#777777");
    expect(within(preview()).getByRole("status").textContent).not.toMatch(notice);

    await user.clear(primary);
    await user.type(primary, "#6B2D5C");
    expect(within(preview()).getByRole("status").textContent).toMatch(notice);
  });

  it("«Descartar cambios» vuelve a lo guardado (textos, estilo, archivos y errores) sin enviar nada ni perder el foco", async () => {
    manager();
    stubBranding(
      brandingFixture({
        brand_name: "Salón",
        assets: {
          logo: { x1: "/api/storage/logo1.webp", x2: "/api/storage/logo2.webp" },
          banner: null,
          favicon: null,
        },
      }),
    );
    const patch = vi.fn();
    server.use(http.patch(brandingUrl, () => (patch(), HttpResponse.json(brandingFixture()))));
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), " Nuevo");
    await user.click(screen.getByRole("radio", { name: "Ciruela" }));
    await user.click(screen.getByRole("button", { name: "Quitar logo" }));
    await user.upload(screen.getByLabelText("Banner"), png());
    await user.type(screen.getByLabelText("Color de acento"), "{Backspace}");
    await user.click(screen.getByRole("button", { name: "Guardar marca" }));
    expect(await screen.findByRole("alert")).toBeTruthy();

    const discard = screen.getByRole("button", { name: "Descartar cambios" });
    await user.click(discard);

    expect(value("Nombre comercial")).toBe("Salón");
    expect(value("Color principal")).toBe("");
    expect((screen.getByRole("radio", { name: /^Figtree/ }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "Quitar logo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar banner" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(patch).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(discard);
    expect(discard.getAttribute("aria-disabled")).toBe("true");
  });

  it("adversarial: tras guardar, descartar vuelve a lo recién guardado y no a lo anterior", async () => {
    manager();
    stubBranding(brandingFixture({ brand_name: "Salón" }));
    server.use(
      http.patch(brandingUrl, () =>
        HttpResponse.json(brandingFixture({ brand_name: "Salón Nuevo" })),
      ),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), " Nuevo");
    await user.click(screen.getByRole("button", { name: "Guardar marca" }));
    expect(await screen.findByText("Marca guardada")).toBeTruthy();

    await user.type(screen.getByLabelText("Nombre comercial"), " Otro");
    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));

    expect(value("Nombre comercial")).toBe("Salón Nuevo");
  });

  it("adversarial: elegir un archivo y quitarlo no deja cambios que descartar", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    const discard = await screen.findByRole("button", { name: "Descartar cambios" });
    await user.upload(screen.getByLabelText("Logo"), png());
    expect(discard.getAttribute("aria-disabled")).toBe("false");

    await user.click(screen.getByRole("button", { name: "Quitar logo" }));

    expect(discard.getAttribute("aria-disabled")).toBe("true");
  });

  it("adversarial: mientras guarda, «Descartar cambios» no hace nada", async () => {
    manager();
    stubBranding();
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    server.use(
      http.patch(brandingUrl, async () => {
        await held;
        return HttpResponse.json(brandingFixture({ brand_name: "Salón" }));
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), "Salón");
    await user.click(screen.getByRole("button", { name: "Guardar marca" }));
    await screen.findByRole("button", { name: "Guardando…" });

    await user.click(screen.getByRole("button", { name: "Descartar cambios" }));

    expect(value("Nombre comercial")).toBe("Salón");
    finish();
    expect(await screen.findByText("Marca guardada")).toBeTruthy();
  });

  it("adversarial: estrechar la pantalla con cambios los conserva al abrir la edición", async () => {
    const tablet = rotatingScreen();
    tablet.toComputer();
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await user.type(await screen.findByLabelText("Nombre comercial"), "Salón Express");

    act(() => tablet.toPhone());
    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));

    expect(value("Nombre comercial")).toBe("Salón Express");
  });

  it("adversarial: abrir ?form=edit en la computadora no impide la pantalla completa al estrechar", async () => {
    const tablet = rotatingScreen();
    tablet.toComputer();
    manager();
    stubBranding();
    const { user, app } = await renderApp({ route: `${ROUTE}?form=edit` });
    await screen.findByLabelText("Nombre comercial");
    await waitFor(() => expect(app.router.state.location.search).toBe(""));

    act(() => tablet.toPhone());
    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));

    expect(await screen.findByRole("dialog", { name: "Editar la marca" })).toBeTruthy();
  });

  it("en el celular la pantalla completa lleva las secciones y, debajo, la única vista previa", async () => {
    phoneScreen();
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));
    const form = await screen.findByRole("dialog", { name: "Editar la marca" });

    const titles = within(form)
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(titles.slice(-8, -3)).toEqual(["Empresa", "Estilo", "Colores", "Fuente", "Logo"]);
    expect(titles.at(-1)).toBe("Vista previa de la reserva");
    expect(document.querySelectorAll("[data-brand-scope]")).toHaveLength(1);
  });

  it("adversarial: girar la tableta con la edición abierta no borra lo escrito ni el archivo elegido", async () => {
    const tablet = rotatingScreen();
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));
    await user.type(screen.getByLabelText("Nombre comercial"), "Salón Express");
    await user.upload(screen.getByLabelText("Logo"), png());

    act(() => tablet.toComputer());

    expect(value("Nombre comercial")).toBe("Salón Express");
    expect(screen.getByRole("button", { name: "Quitar logo" })).toBeTruthy();
  });
});

describe("marca en el celular (360 px)", () => {
  it("la edición va a pantalla completa; salir con cambios pide confirmar y descarta lo escrito", async () => {
    phoneScreen();
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });

    expect(await screen.findByRole("region", { name: "Vista previa de la reserva" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Editar la marca" }));

    const form = await screen.findByRole("dialog", { name: "Editar la marca" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    const field = within(form).getByRole("textbox", { name: "Nombre comercial" });
    const before = (field as HTMLInputElement).value;
    await user.type(field, " Express");
    expect(within(form).getByText("Sin guardar")).toBeTruthy();

    await user.click(within(form).getByRole("button", { name: "Cerrar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" });
    await user.click(within(confirm).getByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar la marca" })).toBeNull(),
    );

    await user.click(screen.getByRole("button", { name: "Editar la marca" }));
    expect(
      (
        within(await screen.findByRole("dialog", { name: "Editar la marca" })).getByRole(
          "textbox",
          {
            name: "Nombre comercial",
          },
        ) as HTMLInputElement
      ).value,
    ).toBe(before);
  });

  it("el «Atrás» del navegador cierra la edición sin salir de Marca", async () => {
    phoneScreen();
    manager();
    stubBranding();
    const { user, app } = await renderApp({ route: ROUTE });

    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));
    await screen.findByRole("dialog", { name: "Editar la marca" });
    await app.router.navigate(-1);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar la marca" })).toBeNull(),
    );
    expect(app.router.state.location.pathname).toBe(ROUTE);
    expect(screen.getByRole("region", { name: "Vista previa de la reserva" })).toBeTruthy();
  });

  it("con cambios sin guardar, el «Atrás» pide confirmar y al salir descarta y se queda en Marca", async () => {
    phoneScreen();
    manager();
    stubBranding();
    const { user, app } = await renderApp({ route: ROUTE });

    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));
    const form = await screen.findByRole("dialog", { name: "Editar la marca" });
    const field = within(form).getByRole("textbox", { name: "Nombre comercial" });
    const before = (field as HTMLInputElement).value;
    await user.type(field, " Express");
    await app.router.navigate(-1);

    const confirm = await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" });
    await user.click(within(confirm).getByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar la marca" })).toBeNull(),
    );
    expect(app.router.state.location.pathname).toBe(ROUTE);

    await user.click(screen.getByRole("button", { name: "Editar la marca" }));
    expect(
      (
        within(await screen.findByRole("dialog", { name: "Editar la marca" })).getByRole(
          "textbox",
          {
            name: "Nombre comercial",
          },
        ) as HTMLInputElement
      ).value,
    ).toBe(before);
  });
});

describe("estilos sugeridos", () => {
  const styles = () => screen.getByRole("group", { name: "Estilo" });
  const style = (name: RegExp) => within(styles()).getByRole("radio", { name }) as HTMLInputElement;
  const checkedStyle = () =>
    within(styles())
      .getAllByRole("radio")
      .filter((radio) => (radio as HTMLInputElement).checked)
      .map((radio) => (radio as HTMLInputElement).value);
  const color = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
  const font = (name: RegExp) => (screen.getByRole("radio", { name }) as HTMLInputElement).checked;

  it("criterio 1: sin marca, elegir Ciruela llena colores y fuente y la vista previa los aplica sin guardar", async () => {
    manager();
    stubBranding();
    let patched = false;
    server.use(
      http.patch(brandingUrl, () => {
        patched = true;
        return HttpResponse.json(brandingFixture());
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });

    await user.click(style(/^Ciruela/));

    expect(color("Color principal")).toBe("#6B2D5C");
    expect(color("Color secundario")).toBe("#F3E8EF");
    expect(color("Color de acento")).toBe("#EBD9B0");
    expect(font(/^Lora/)).toBe(true);
    expect(checkedStyle()).toEqual(["ciruela"]);
    expect(scope().style.getPropertyValue("--brand-primary")).toBe("#6B2D5C");
    expect(scope().style.getPropertyValue("--brand-secondary")).toBe("#F3E8EF");
    expect(scope().style.getPropertyValue("--brand-font")).toContain("Lora Variable");
    expect(
      screen.queryByText(/se mostrará oscuro|no permite un texto legible|borde de foco/i),
    ).toBeNull();
    expect(patched).toBe(false);
  });

  it("criterio 2: con Ciruela elegido, cambiar el color principal marca Personalizado", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    await user.click(style(/^Ciruela/));

    const primary = screen.getByLabelText("Color principal");
    await user.clear(primary);
    await user.type(primary, "#6B2D5D");

    expect(checkedStyle()).toEqual(["custom"]);
    expect(style(/^Ciruela/).checked).toBe(false);
  });

  it("criterio 2: con Ciruela elegido, cambiar la fuente marca Personalizado", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    await user.click(style(/^Ciruela/));

    await user.click(screen.getByRole("radio", { name: /^Nunito/ }));

    expect(checkedStyle()).toEqual(["custom"]);
    expect(color("Color principal")).toBe("#6B2D5C");
  });

  it("criterio 3: una marca guardada con los valores de Marino, aunque en minúsculas, abre con Marino marcado", async () => {
    manager();
    stubBranding(
      brandingFixture({
        primary_color: "#1d4f7a",
        secondary_color: "#E4EEF6",
        accent_color: "#fadbd2",
        font_choice: "nunito",
      }),
    );
    await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });

    await waitFor(() => expect(checkedStyle()).toEqual(["marino"]));
  });

  it("adversarial: sin marca abre en Personalizado; elegir Bosque guarda Figtree y los colores, sin ningún campo de estilo", async () => {
    manager();
    stubBranding();
    let received: FormData | undefined;
    server.use(
      http.patch(brandingUrl, async ({ request }) => {
        received = await request.formData();
        return HttpResponse.json(brandingFixture());
      }),
    );
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    expect(checkedStyle()).toEqual(["custom"]);

    await user.click(style(/^Bosque/));
    expect(font(/^Figtree/)).toBe(true);
    await user.click(screen.getByRole("button", { name: "Guardar marca" }));

    await waitFor(() => expect(received).toBeDefined());
    expect(received!.get("primary_color")).toBe("#1D6C4E");
    expect(received!.get("secondary_color")).toBe("#E3EFE7");
    expect(received!.get("accent_color")).toBe("#F3E3B8");
    expect(received!.get("font_choice")).toBe("");
    expect([...received!.keys()].filter((key) => /preset|style/i.test(key))).toEqual([]);
  });

  it("adversarial: elegir Personalizado no cambia ningún valor", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    await user.click(style(/^Marino/));

    await user.click(style(/^Personalizado/));

    expect(color("Color principal")).toBe("#1D4F7A");
    expect(checkedStyle()).toEqual(["marino"]);
  });

  it("con el teclado, la flecha pasa de Ciruela a Marino y aplica sus valores sin sacar el foco del grupo", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    await user.click(style(/^Ciruela/));

    await user.keyboard("{ArrowDown}");

    expect(checkedStyle()).toEqual(["marino"]);
    expect(color("Color principal")).toBe("#1D4F7A");
    expect(document.activeElement).toBe(style(/^Marino/));
  });

  it("adversarial: con una marca guardada, vaciar el principal muestra en Personalizado el color de la plataforma, como la vista previa", async () => {
    manager();
    stubBranding(brandingFixture({ primary_color: "#8B2F5C" }));
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });

    await user.clear(screen.getByLabelText("Color principal"));

    const swatches = style(/^Personalizado/)
      .closest("label")!
      .querySelectorAll<HTMLElement>("[data-swatch]");
    expect([...swatches].map((swatch) => swatch.style.backgroundColor)).toEqual([
      "var(--palette-canopy-600)",
      "var(--palette-kapok-100)",
      "var(--palette-sacuanjoche-400)",
    ]);
    expect(scope().style.getPropertyValue("--brand-primary")).toBe("");
  });

  it("Personalizado solo se puede marcar deduciéndolo: deshabilitado mientras un estilo coincide", async () => {
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });
    expect(style(/^Personalizado/).disabled).toBe(false);

    await user.click(style(/^Bosque/));

    expect(style(/^Personalizado/).disabled).toBe(true);
  });

  it("cada estilo se nombra solo con su nombre y su descripción va como descripción accesible", async () => {
    manager();
    stubBranding();
    await renderApp({ route: ROUTE });
    await screen.findByRole("heading", { name: "Marca" });

    const ciruela = within(styles()).getByRole("radio", { name: "Ciruela" });
    expect(ciruela).toHaveProperty("value", "ciruela");
    expect(
      document.getElementById(ciruela.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Elegante y cálido. Salones, uñas, estética.");
  });

  it("en el celular la sección está en la pantalla completa y elegir un estilo pide confirmar al salir", async () => {
    phoneScreen();
    manager();
    stubBranding();
    const { user } = await renderApp({ route: ROUTE });
    await user.click(await screen.findByRole("button", { name: "Editar la marca" }));
    const form = await screen.findByRole("dialog", { name: "Editar la marca" });

    await user.click(
      within(within(form).getByRole("group", { name: "Estilo" })).getByRole("radio", {
        name: /^Bosque/,
      }),
    );
    expect(within(form).getByText("Sin guardar")).toBeTruthy();
    await user.click(within(form).getByRole("button", { name: "Cerrar" }));

    expect(await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" })).toBeTruthy();
  });
});
