import { I18nextProvider } from "@ceiba/i18n";
import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../App";
import { createBookingI18n } from "../i18n";
import { page } from "../test/fixtures";
import { server } from "../test/server";

const root = document.documentElement;
const cssVar = (name: string) => root.style.getPropertyValue(name);
afterEach(() => root.removeAttribute("style"));

const serve = (slug: string, branding: Partial<typeof page.branding> = {}) =>
  server.use(
    http.get(`*/api/public/v1/c/${slug}`, () =>
      HttpResponse.json({ data: { ...page, branding: { ...page.branding, ...branding } } }),
    ),
  );

async function renderAt(path: string) {
  window.history.pushState({}, "", path);
  const i18n = await createBookingI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>,
  );
}

describe("marca de la empresa en la página de reserva", () => {
  it("aplica los colores en :root, el favicon y el logo con x1/x2 junto al nombre de marca", async () => {
    serve("salon-estilo", {
      brand_name: "Salón Estilo",
      primary_color: "#8B2F5C",
      assets: {
        logo: { x1: "/api/storage/logo-x1.webp", x2: "/api/storage/logo-x2.webp" },
        banner: null,
        favicon: { icon32: "/api/storage/favicon-32.png", icon180: "/api/storage/favicon-180.png" },
      },
    });

    const { container } = await renderAt("/c/salon-estilo");

    expect(await screen.findByText("Salón Estilo")).toBeTruthy();
    await waitFor(() => expect(cssVar("--brand-primary")).toBe("#8B2F5C"));
    expect(container.querySelector("img")?.getAttribute("srcset")).toBe(
      "/api/storage/logo-x1.webp 1x, /api/storage/logo-x2.webp 2x",
    );
    await waitFor(() =>
      expect(document.head.querySelector("link[rel~='icon']")?.getAttribute("href")).toBe(
        "/api/storage/favicon-32.png",
      ),
    );
  });

  it("sin marca: no emite variables, usa el nombre de la empresa y sus iniciales", async () => {
    serve("estetica-rosa");

    await renderAt("/c/estetica-rosa");

    expect(await screen.findByText("Estética Rosa")).toBeTruthy();
    expect(root.getAttribute("style") ?? "").not.toContain("--brand");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("Figtree es la tipografía de la plataforma: no escribe --brand-font", async () => {
    serve("figtree-co", { font_choice: "figtree", primary_color: "#8B2F5C" });

    await renderAt("/c/figtree-co");

    await waitFor(() => expect(cssVar("--brand-primary")).toBe("#8B2F5C"));
    expect(cssVar("--brand-font")).toBe("");
  });
});

describe("empresa que no se encuentra", () => {
  it("404: pantalla de no encontrada con la paleta base", async () => {
    server.use(
      http.get("*/api/public/v1/c/no-existe", () =>
        HttpResponse.json({ code: "resource.not_found" }, { status: 404 }),
      ),
    );

    await renderAt("/c/no-existe");

    expect(
      await screen.findByRole("heading", { name: "No encontramos este negocio" }),
    ).toBeTruthy();
    expect(root.getAttribute("style") ?? "").not.toContain("--brand");
  });

  it("un slug malformado se trata como empresa no encontrada, sin romper la página", async () => {
    server.use(http.get("*/api/public/v1/c/:slug", () => new HttpResponse(null, { status: 404 })));

    await renderAt("/c/%E0%A4");

    expect(
      await screen.findByRole("heading", { name: "No encontramos este negocio" }),
    ).toBeTruthy();
  });

  it("un fallo de red ofrece reintentar y al reintentar carga la página", async () => {
    let calls = 0;
    server.use(
      http.get("*/api/public/v1/c/estetica-rosa", () =>
        ++calls === 1 ? HttpResponse.error() : HttpResponse.json({ data: page }),
      ),
    );

    await renderAt("/c/estetica-rosa");
    (await screen.findByRole("button", { name: "Intentar de nuevo" })).click();

    expect(await screen.findByRole("heading", { name: "¿Qué se quiere hacer?" })).toBeTruthy();
  });

  it("sin slug: conserva la pantalla de reserva de siempre", async () => {
    await renderAt("/c/");

    expect(screen.getByRole("heading", { name: "Reserve su cita" })).toBeTruthy();
  });
});
