import { formatCurrency } from "@ceiba/i18n";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BRANCH_MANAGER_PERMISSIONS,
  CATALOG,
  MANAGER_PERMISSIONS,
  READER_PERMISSIONS,
  servicesBackend,
} from "../../../test/catalog-backend";
import {
  branch,
  ids,
  meFixture,
  professional,
  service,
  serviceOverride,
} from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { toastAction } from "../../../test/toasts";
import { phoneScreen } from "../../../test/screen-size";
import { server, signedInBackend } from "../../../test/server";
import { staffBackend, upcomingProblem } from "../../../test/staff-backend";

const corte = service("s1", "Corte clásico", { duration_minutes: 30, price_minor: 20000 });
const tinte = service("s2", "Tinte", { active: false });
const viejo = service("s3", "Peinado antiguo", { archived_at: "2026-11-01T10:00:00.000Z" });

// A third branch of the same company: the fixture ids only carry two.
const SUR = "0198f0a0-0000-7000-8000-00000000a003";
const COMPANY_BRANCHES = [
  branch(ids.branchA, ids.companyA, "Sucursal Centro"),
  branch(ids.branchA2, ids.companyA, "Sucursal Norte"),
  branch(SUR, ids.companyA, "Sucursal Sur"),
];
const money = (amount: number) => formatCurrency(amount, "NIO");

const asManager = () =>
  signedInBackend({ me: meFixture({ role: "company_manager", permissions: MANAGER_PERMISSIONS }) });

const tile = (panel: HTMLElement, label: string) =>
  within(panel).getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

async function openServices() {
  const view = await renderApp({ route: "/services" });
  await screen.findByRole("heading", { level: 1, name: "Servicios" });
  return view;
}

describe("Servicios", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sin servicios muestra 'Agregue su primer servicio' y la acción abre el modal de alta", async () => {
    asManager();
    servicesBackend();
    const { user } = await openServices();

    expect(await screen.findByRole("heading", { name: "Agregue su primer servicio" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Agregar servicio" }));

    expect(await screen.findByRole("dialog", { name: "Nuevo servicio" })).toBeTruthy();
  });

  it("sin service.manage el estado vacío no ofrece la acción ni 'Nuevo servicio' (gate)", async () => {
    signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });
    servicesBackend();
    await openServices();

    expect(await screen.findByRole("heading", { name: "Agregue su primer servicio" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agregar servicio" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo servicio" })).toBeNull();
  });

  it("AC4: un archivado no aparece en Activos; en Archivados se restaura con POST restore", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte, viejo] });
    const { user } = await openServices();

    expect(await screen.findByText("Corte clásico")).toBeTruthy();
    expect(screen.queryByText("Peinado antiguo")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Archivados" }));
    expect(await screen.findByText("Peinado antiguo")).toBeTruthy();
    expect(screen.queryByText("Corte clásico")).toBeNull();
    expect(backend.listQueries.some((query) => query.includes("archived=true"))).toBe(true);

    await user.click(screen.getByRole("button", { name: "Restaurar Peinado antiguo" }));

    await waitFor(() => expect(backend.restored).toEqual(["s3"]));
    await waitFor(() => expect(screen.queryByText("Peinado antiguo")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Activos" }));
    expect(await screen.findByText("Peinado antiguo")).toBeTruthy();
  });

  it("el chip Archivados solo aparece con service.manage (gate)", async () => {
    signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });
    servicesBackend({ services: [corte] });
    await openServices();

    expect(await screen.findByRole("button", { name: "Pausados" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Archivados" })).toBeNull();
  });

  it("un servicio archivado abre el panel de solo lectura, sin override, y solo ofrece Restaurar", async () => {
    asManager();
    const backend = servicesBackend({
      services: [viejo],
      overrides: [serviceOverride("o3", "s3", ids.branchA, { duration_minutes: 10 })],
    });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivados" }));
    await user.click(await screen.findByRole("button", { name: "Ver Peinado antiguo" }));
    const panel = await screen.findByRole("dialog", { name: "Peinado antiguo" });

    expect(within(panel).queryByRole("textbox")).toBeNull();
    expect(within(panel).queryByRole("button", { name: "Editar servicio" })).toBeNull();
    expect(within(panel).queryByRole("region", { name: "En Sucursal Centro" })).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Restaurar" }));
    await waitFor(() => expect(backend.restored).toEqual(["s3"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("el Restaurar del panel se deshabilita mientras la restauración está en curso", async () => {
    asManager();
    servicesBackend({ services: [viejo] });
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    server.use(
      http.post(`${CATALOG}/appointments/services/:id/restore`, async () => {
        calls += 1;
        await gate;
        return HttpResponse.json({ data: { ...viejo, archived_at: null } });
      }),
    );
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivados" }));
    await user.click(await screen.findByRole("button", { name: "Ver Peinado antiguo" }));
    const panel = await screen.findByRole("dialog", { name: "Peinado antiguo" });
    await user.click(within(panel).getByRole("button", { name: "Restaurar" }));

    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: "Restaurar" })).toHaveProperty(
        "disabled",
        true,
      ),
    );
    await user.click(within(panel).getByRole("button", { name: "Restaurar" }));
    release();
    await waitFor(() =>
      expect(within(panel).getByRole("button", { name: "Restaurar" })).toHaveProperty(
        "disabled",
        false,
      ),
    );
    expect(calls).toBe(1);
  });

  it("Pausados lista solo los no activos y Archivar saca el servicio de Activos", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte, tinte] });
    const { user } = await openServices();

    await screen.findByText("Corte clásico");
    expect(screen.queryByText("Tinte")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Pausados" }));
    expect(await screen.findByText("Tinte")).toBeTruthy();
    expect(screen.queryByText("Corte clásico")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Activos" }));
    await user.click(await screen.findByRole("button", { name: "Archivar Corte clásico" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar servicio" }));

    await waitFor(() => expect(backend.archived).toEqual(["s1"]));
    await waitFor(() => expect(screen.queryByText("Corte clásico")).toBeNull());
  });

  it("«Archivar» no llama a la API hasta confirmar y «Cancelar» no archiva", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivar Corte clásico" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    expect(backend.archived).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(backend.archived).toEqual([]);
    expect(screen.getByRole("row", { name: /Corte clásico/ })).toBeTruthy();
  });

  it("un servicio no tiene paso bloqueado: si la API rechazara el archivado por citas, avisa y no ofrece pausarlo", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    server.use(
      http.delete(`${CATALOG}/appointments/services/:id`, () =>
        HttpResponse.json(
          upcomingProblem({
            upcoming_count: 2,
            next_starts_at: "2026-11-20T15:00:00.000Z",
            next_branch_id: ids.branchA,
          }),
          { status: 422 },
        ),
      ),
    );
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivar Corte clásico" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar servicio" }));

    expect(
      await screen.findByText("Ocurrió un problema. Intente de nuevo en unos minutos."),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.queryByRole("button", { name: "Pausar ahora" })).toBeNull();
  });

  it("confirmar archiva y «Deshacer» del aviso lo restaura", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivar Corte clásico" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar servicio" }));
    await waitFor(() => expect(backend.archived).toEqual(["s1"]));
    await user.click(await toastAction("Corte clásico se archivó.", "Deshacer"));
    await waitFor(() => expect(backend.restored).toEqual(["s1"]));
    expect(await screen.findByRole("row", { name: /Corte clásico/ })).toBeTruthy();
  });

  it("si «Deshacer» falla, avisa una vez y el servicio sigue en «Archivados»", async () => {
    asManager();
    servicesBackend({ services: [corte], restoreFails: true });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Archivar Corte clásico" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar servicio" }));
    await user.click(await toastAction("Corte clásico se archivó.", "Deshacer"));

    expect(
      await screen.findAllByText("Ocurrió un problema. Intente de nuevo en unos minutos."),
    ).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Archivados" }));
    expect(await screen.findByRole("row", { name: /Corte clásico/ })).toBeTruthy();
  });

  it("en el celular «Archivar» está en el pie del detalle y abre la hoja inferior", async () => {
    phoneScreen();
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await screen.findByRole("heading", { level: 1, name: "Corte clásico" });
    await user.click(screen.getByRole("button", { name: "Archivar" }));
    const sheet = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    expect(sheet.getAttribute("data-slot")).toBe("action-sheet");
    await user.click(within(sheet).getByRole("button", { name: "Archivar servicio" }));
    await waitFor(() => expect(backend.archived).toEqual(["s1"]));
  });

  it("una fila abre su detalle; 'Editar servicio' abre el modal precargado y guarda por PATCH", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
    await user.click(within(panel).getByRole("button", { name: "Editar servicio" }));

    const dialog = await screen.findByRole("dialog", { name: "Editar servicio" });
    expect(within(dialog).getByLabelText("Precio (C$)")).toHaveProperty("value", "200.00");
    const name = within(dialog).getByLabelText("Nombre");
    await user.clear(name);
    await user.type(name, "Corte premium");
    expect(within(dialog).getAllByRole("button", { name: /guardar/i })).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(backend.patched).toHaveLength(1));
    expect(backend.patched[0]).toEqual({
      id: "s1",
      body: {
        name: "Corte premium",
        category: null,
        duration_minutes: 30,
        buffer_before_minutes: 0,
        buffer_after_minutes: 0,
        price_minor: 20000,
        active: true,
      },
    });
    // The form gives way to the record again.
    await waitFor(() =>
      expect(screen.getByRole("dialog").getAttribute("data-slot")).toBe("catalog-record"),
    );
  });

  it("crea un servicio en el modal con su categoría y la duración elegida con los botones", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo servicio" });
    await user.type(within(dialog).getByLabelText("Nombre"), "Barba");
    await user.type(
      within(dialog).getByRole("combobox", { name: "Categoría (opcional)" }),
      "Barbería",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Restar 5 minutos a la duración" }),
    );
    await user.type(within(dialog).getByLabelText("Precio (C$)"), "120.5");
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));

    await waitFor(() => expect(backend.created).toHaveLength(1));
    expect(backend.created[0]).toEqual({
      name: "Barba",
      category: "Barbería",
      duration_minutes: 25,
      buffer_before_minutes: 0,
      buffer_after_minutes: 0,
      price_minor: 12050,
      active: true,
      position: 0,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByRole("button", { name: "Ver Barba" })).toBeTruthy();
  });

  it("el modal sugiere las categorías de los servicios cargados, sin repetirlas", async () => {
    asManager();
    servicesBackend({
      services: [
        corte,
        service("s4", "Corte niño", { category: "Cortes" }),
        service("s5", "Afeitado", { category: "Barba" }),
      ],
    });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo servicio" });
    await user.click(within(dialog).getByRole("combobox", { name: "Categoría (opcional)" }));

    const list = within(dialog).getByRole("listbox", { name: "Categorías usadas" });
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Barba", "Cortes"]);
  });

  describe("recepción en lectura (AC8)", () => {
    const asReception = () =>
      signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });

    it("sin crear, sin acciones por fila, con aviso de solo lectura; la fila abre la ficha de lectura", async () => {
      asReception();
      servicesBackend({ services: [{ ...corte, category: "Cortes" }] });
      const { user } = await openServices();

      // The table renders after its query: wait for the row so the negative checks below see it.
      const row = await screen.findByRole("button", { name: "Ver Corte clásico" });
      expect(await screen.findByText("Solo lectura")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Nuevo servicio" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Acciones" })).toBeNull();
      expect(screen.queryByRole("button", { name: /Archivar/ })).toBeNull();

      await user.click(row);
      const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

      expect(within(panel).getByText("Cortes · Activo")).toBeTruthy();
      expect(within(panel).getAllByText("30 min").length).toBeGreaterThan(0);
      expect(within(panel).queryByRole("textbox")).toBeNull();
      expect(
        within(panel).queryByText(
          "Duración y precio propios de esta sucursal. Si los deja vacíos, se usa lo del servicio.",
        ),
      ).toBeNull();
      expect(within(panel).queryByRole("button", { name: /Editar|Guardar/ })).toBeNull();
      expect(document.querySelectorAll("[data-slot=form-description]")).toHaveLength(0);
    });
  });

  describe("override por sucursal (AC2)", () => {
    const asBranchManager = () =>
      signedInBackend({
        me: meFixture({ role: "receptionist", permissions: BRANCH_MANAGER_PERMISSIONS }),
      });

    it("el gerente de sucursal edita la duración y ve el precio como texto; el PUT lleva solo duration_minutes", async () => {
      asBranchManager();
      const backend = servicesBackend({
        services: [corte],
        overrides: [serviceOverride("o1", "s1", ids.branchA, { price_minor: 25000 })],
      });
      const { user } = await openServices();

      await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
      const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
      const override = await within(panel).findByRole("region", { name: "En Sucursal Centro" });

      expect(within(override).queryByRole("textbox", { name: /Precio/ })).toBeNull();
      expect(within(override).getByText(/250\.00/)).toBeTruthy();
      // The service itself is read-only for this role.
      expect(within(panel).queryByRole("button", { name: "Editar servicio" })).toBeNull();

      await user.clear(within(override).getByLabelText("Duración (min)"));

      await user.type(within(override).getByLabelText("Duración (min)"), "45");
      await user.click(
        within(override).getByRole("button", { name: "Guardar para esta sucursal" }),
      );

      await waitFor(() => expect(backend.overridePuts).toHaveLength(1));
      expect(backend.overridePuts[0]).toEqual({ serviceId: "s1", body: { duration_minutes: 45 } });
    });

    it("service.manage sin claves de override NO edita el override (el gate espeja la política): duración y precio quedan como texto", async () => {
      signedInBackend({
        me: meFixture({
          role: "company_manager",
          permissions: [
            "appointments.service.read",
            "appointments.service.manage",
            "appointments.schedule.read",
          ],
        }),
      });
      servicesBackend({
        services: [corte],
        overrides: [
          serviceOverride("o1", "s1", ids.branchA, { duration_minutes: 40, price_minor: 25000 }),
        ],
      });
      const { user } = await openServices();

      await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
      const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
      const override = await within(panel).findByRole("region", { name: "En Sucursal Centro" });

      expect(within(override).queryByLabelText(/Duración \(min\)/)).toBeNull();
      expect(within(override).queryByLabelText(/Precio \(C\$\)/)).toBeNull();
      expect(within(override).queryByRole("button", { name: /Quitar personalización/ })).toBeNull();
    });

    it("tras guardar el valor de la sucursal, cerrar la ficha no pide descartar cambios", async () => {
      asManager();
      const backend = servicesBackend({ services: [corte] });
      const { user } = await openServices();

      await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
      const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
      const override = await within(panel).findByRole("region", { name: "En Sucursal Centro" });
      await user.clear(within(override).getByLabelText("Precio (C$)"));
      await user.type(within(override).getByLabelText("Precio (C$)"), "55");
      await user.click(
        within(override).getByRole("button", { name: "Guardar para esta sucursal" }),
      );
      await waitFor(() => expect(backend.overridePuts).toHaveLength(1));
      await within(panel).findByText("Aquí dura y cuesta distinto que en el resto de la empresa.");

      await user.click(within(panel).getByRole("button", { name: "Cerrar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("si la API responde 403 al guardar el override, el error se muestra", async () => {
      asBranchManager();
      servicesBackend({ services: [corte], overrideForbidden: true });
      const { user } = await openServices();

      await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
      const override = await screen.findByRole("region", { name: "En Sucursal Centro" });
      await user.clear(within(override).getByLabelText("Duración (min)"));
      await user.type(within(override).getByLabelText("Duración (min)"), "45");
      await user.click(
        within(override).getByRole("button", { name: "Guardar para esta sucursal" }),
      );

      expect((await within(override).findByRole("alert")).textContent).toContain(
        "Su rol no incluye esta sección",
      );
    });

    it("el gerente de empresa edita duración y precio (los dos inputs) y quita la personalización", async () => {
      asManager();
      const backend = servicesBackend({
        services: [corte],
        overrides: [serviceOverride("o1", "s1", ids.branchA, { duration_minutes: 40 })],
      });
      const { user } = await openServices();

      await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
      const override = await screen.findByRole("region", { name: "En Sucursal Centro" });

      expect(within(override).getByLabelText("Precio (C$)")).toBeTruthy();
      await user.click(within(override).getByRole("button", { name: "Quitar personalización" }));

      await waitFor(() => expect(backend.overrideDeletes).toEqual(["s1"]));
    });

    it("con «Todas las sucursales» muestra los valores base de la empresa, sin sección de override ni selector propio", async () => {
      signedInBackend({
        me: meFixture({ role: "company_manager", permissions: MANAGER_PERMISSIONS, branch: null }),
        branches: [
          branch(ids.branchA, ids.companyA, "Sucursal Centro"),
          branch(ids.branchA2, ids.companyA, "Sucursal Norte"),
        ],
      });
      servicesBackend({
        services: [corte],
        overrides: [serviceOverride("o1", "s1", ids.branchA, { duration_minutes: 50 })],
      });
      const { user } = await openServices();

      const row = (await screen.findByText("Corte clásico")).closest("tr")!;
      expect(within(row).getByText("30 min")).toBeTruthy();
      expect(screen.queryByRole("combobox")).toBeNull();

      await user.click(screen.getByRole("button", { name: "Ver Corte clásico" }));
      await screen.findByRole("dialog", { name: "Corte clásico" });
      expect(screen.queryByRole("region", { name: /^En / })).toBeNull();
    });
  });

  describe("variación por sucursal (AC8/AC9)", () => {
    const asCompanyManager = () =>
      signedInBackend({
        me: meFixture({ role: "company_manager", permissions: MANAGER_PERMISSIONS, branch: null }),
        branches: COMPANY_BRANCHES,
      });

    it("AC8: con «Todas» muestra el precio base y «varía en 2 sucursales»; el modal resalta lo propio y tacha el base", async () => {
      asCompanyManager();
      servicesBackend({
        services: [corte],
        overrides: [
          serviceOverride("o1", "s1", ids.branchA, { price_minor: 25000 }),
          serviceOverride("o2", "s1", ids.branchA2, { price_minor: 22000 }),
        ],
      });
      const { user } = await openServices();

      const row = (await screen.findByText("Corte clásico")).closest("tr")!;
      expect(within(row).getByText(money(200))).toBeTruthy();
      // The duration has no override anywhere, so only the price carries the tag.
      expect(within(row).queryAllByRole("button", { name: /^varía en/ })).toHaveLength(1);
      const tag = within(row).getByRole("button", { name: "varía en 2 sucursales" });
      expect(tag.dataset.variant).toBe("override");
      await user.click(tag);

      const dialog = await screen.findByRole("dialog", { name: "Corte clásico por sucursal" });
      expect(
        within(dialog).getByText(`Valor base de la empresa: 30 min · ${money(200)}`),
      ).toBeTruthy();

      // The branch's own value is read first and the company's base follows, struck through (<del>).
      const priceCell = (name: RegExp) =>
        within(dialog).getByRole("row", { name }).querySelectorAll("td")[2]!;
      const centro = priceCell(/Sucursal Centro/);
      expect(within(centro).getByText(money(250)).dataset.variant).toBe("override");
      expect(centro.querySelector("del")?.textContent).toBe(money(200));
      expect(centro.textContent).toBe(`${money(250)}${money(200)}`);

      const norte = priceCell(/Sucursal Norte/);
      expect(within(norte).getByText(money(220)).dataset.variant).toBe("override");
      expect(norte.querySelector("del")?.textContent).toBe(money(200));

      // The branch without an override keeps the company's value, untouched.
      const sur = priceCell(/Sucursal Sur/);
      expect(sur.textContent).toBe(money(200));
      expect(sur.querySelector("del")).toBeNull();

      await user.click(within(dialog).getByRole("button", { name: "Listo" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("AC9: la recepción abre el modal en solo lectura, sin acciones de edición", async () => {
      signedInBackend({
        me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS, branch: null }),
        branches: COMPANY_BRANCHES,
      });
      servicesBackend({
        services: [corte],
        overrides: [serviceOverride("o1", "s1", ids.branchA, { price_minor: 25000 })],
      });
      const { user } = await openServices();

      const row = (await screen.findByText("Corte clásico")).closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "varía en 1 sucursal" }));

      const dialog = await screen.findByRole("dialog", { name: "Corte clásico por sucursal" });
      expect(within(dialog).queryByRole("button", { name: /Editar|Guardar|Quitar/ })).toBeNull();
      expect(within(dialog).getByRole("button", { name: "Listo" })).toBeTruthy();
    });

    it("con una sucursal elegida no pide los overrides de la empresa ni muestra la etiqueta", async () => {
      asManager();
      const backend = servicesBackend({
        services: [corte],
        overrides: [serviceOverride("o1", "s1", ids.branchA, { price_minor: 25000 })],
      });
      await openServices();

      const row = (await screen.findByText("Corte clásico")).closest("tr")!;
      expect(within(row).queryByRole("button", { name: /^varía en/ })).toBeNull();
      expect(backend.companyOverrideQueries).toHaveLength(0);
    });
  });
});

describe("Servicios: enlaces a un servicio", () => {
  it("un enlace a un servicio pausado abre su detalle y la lista pasa a «Pausados»", async () => {
    asManager();
    servicesBackend({ services: [corte, tinte, viejo] });
    await renderApp({ route: "/services/s2" });

    expect(await screen.findByRole("dialog", { name: "Tinte" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Pausados", hidden: true }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("un servicio archivado no se edita por enlace: ?form=edit solo abre su detalle", async () => {
    asManager();
    servicesBackend({ services: [corte, tinte, viejo] });
    await renderApp({ route: "/services/s3?form=edit" });

    expect(await screen.findByRole("dialog", { name: "Peinado antiguo" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Editar servicio" })).toBeNull();
  });
});

describe("Servicios: detalle compacto", () => {
  const PROFESSIONAL_READ = [...MANAGER_PERMISSIONS, "appointments.professional.read"];
  const efrain = professional("p1", "Don Efraín", {
    branch_ids: [ids.branchA],
    service_ids: ["s1"],
  });
  const ana = professional("p2", "Ana García", {
    branch_ids: [ids.branchA],
    service_ids: ["s1", "s2"],
  });
  const lejos = professional("p3", "Rosa Molina", {
    branch_ids: [ids.branchA2],
    service_ids: ["s1"],
  });
  const otro = professional("p4", "Luis Pérez", { branch_ids: [ids.branchA], service_ids: ["s2"] });

  it("pinta la categoría como subtítulo, Duración y Precio en baldosas y el pie «Editar servicio» de ancho completo", async () => {
    asManager();
    servicesBackend({ services: [{ ...corte, category: "Cortes" }] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

    expect(
      within(panel).getByText("Cortes · Activo").closest("[data-slot=catalog-record-subtitle]"),
    ).not.toBeNull();
    expect(
      within(panel)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Duración", "Precio"]);
    expect(tile(panel, "Duración")).toBe("30 min");
    expect(tile(panel, "Precio")).toBe(money(200));
    expect(
      within(panel).getByText("Duración", { selector: "dt" }).parentElement!.className,
    ).toMatch(/\bbg-sidebar\b/);
    // Zero buffers and the active status say nothing: they are left out.
    expect(within(panel).queryByText("Preparación antes")).toBeNull();
    expect(within(panel).queryByText("Tiempo libre después")).toBeNull();
    expect(within(panel).queryByText("Estado")).toBeNull();
  });

  it("sin categoría el subtítulo dice «Sin categoría»; la preparación y el tiempo libre sí se muestran", async () => {
    asManager();
    const paused = service("s5", "Tinte largo", {
      active: false,
      buffer_before_minutes: 10,
      buffer_after_minutes: 15,
    });
    servicesBackend({ services: [paused] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Pausados" }));
    await user.click(await screen.findByRole("button", { name: "Ver Tinte largo" }));
    const panel = await screen.findByRole("dialog", { name: "Tinte largo" });

    expect(
      within(panel)
        .getByText("Sin categoría · Pausado")
        .closest("[data-slot=catalog-record-subtitle]"),
    ).not.toBeNull();
    expect(tile(panel, "Preparación antes")).toBe("10 min");
    expect(tile(panel, "Tiempo libre después")).toBe("15 min");
    // The status is already in the subtitle.
    expect(within(panel).queryByText("Estado")).toBeNull();
  });

  it("«Lo prestan» nombra solo a los profesionales de la sucursal del contexto que prestan el servicio", async () => {
    signedInBackend({ me: meFixture({ role: "company_manager", permissions: PROFESSIONAL_READ }) });
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain, ana, lejos, otro] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

    await waitFor(() => expect(tile(panel, "Lo prestan")).toBe("Don Efraín y Ana García"));
    expect(within(panel).queryByText(/Rosa Molina|Luis Pérez/)).toBeNull();
  });

  it("«Lo prestan» lee todas las páginas de profesionales y solo al abrir un servicio", async () => {
    signedInBackend({ me: meFixture({ role: "company_manager", permissions: PROFESSIONAL_READ }) });
    servicesBackend({ services: [corte] });
    staffBackend();
    const lists: (string | null)[] = [];
    server.use(
      http.get(`${CATALOG}/appointments/professionals`, ({ request }) => {
        const after = new URL(request.url).searchParams.get("after");
        lists.push(after);
        return HttpResponse.json(
          after === "p2"
            ? { data: [ana], page: { has_more: false, next_cursor: null } }
            : { data: [efrain], page: { has_more: true, next_cursor: "p2" } },
        );
      }),
    );
    const { user } = await openServices();

    await screen.findByRole("button", { name: "Ver Corte clásico" });
    expect(lists).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

    await waitFor(() => expect(tile(panel, "Lo prestan")).toBe("Don Efraín y Ana García"));
    expect(lists).toEqual([null, "p2"]);
  });

  it("«Lo prestan» no nombra a un profesional en pausa", async () => {
    signedInBackend({ me: meFixture({ role: "company_manager", permissions: PROFESSIONAL_READ }) });
    servicesBackend({ services: [corte] });
    const pausado = professional("p5", "Marta Ruiz", {
      active: false,
      branch_ids: [ids.branchA],
      service_ids: ["s1"],
    });
    staffBackend({ professionals: [efrain, pausado] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

    await waitFor(() => expect(tile(panel, "Lo prestan")).toBe("Don Efraín"));
    expect(within(panel).queryByText(/Marta Ruiz/)).toBeNull();
  });

  it("sin professional.read no pide profesionales ni pinta «Lo prestan»", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain] });
    const urls: string[] = [];
    server.events.on("request:start", ({ request }) => {
      urls.push(new URL(request.url).pathname);
    });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    server.events.removeAllListeners();

    expect(within(panel).queryByText(/Lo prestan/)).toBeNull();
    expect(urls.filter((url) => url.endsWith("/professionals"))).toEqual([]);
  });

  it("sin profesionales que lo presten en la sucursal, la línea «Lo prestan» no se pinta", async () => {
    signedInBackend({ me: meFixture({ role: "company_manager", permissions: PROFESSIONAL_READ }) });
    servicesBackend({ services: [corte] });
    const backend = staffBackend({ professionals: [lejos, otro] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
    await waitFor(() => expect(backend.professionalLists).toBeGreaterThan(0));

    expect(within(panel).queryByText(/Lo prestan/)).toBeNull();
  });

  it("la recepción no tiene pie en la tarjeta: nada de «Editar servicio»", async () => {
    signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });
    servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });

    expect(within(panel).queryByRole("button", { name: "Editar servicio" })).toBeNull();
    expect(panel.querySelector("[data-slot=catalog-record-footer]")).toBeNull();
  });

  it("la fila queda marcada con aria-current mientras el detalle está abierto y deja de estarlo al cerrar", async () => {
    asManager();
    servicesBackend({ services: [corte, service("s4", "Barba")] });
    const { user } = await openServices();

    const row = (await screen.findByRole("button", { name: "Ver Corte clásico" })).closest("tr")!;
    const other = screen.getByRole("button", { name: "Ver Barba" }).closest("tr")!;
    expect(row.getAttribute("aria-current")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver Corte clásico" }));
    const panel = await screen.findByRole("dialog", { name: "Corte clásico" });
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(other.getAttribute("aria-current")).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(row.getAttribute("aria-current")).toBeNull();
  });
  it("la ficha se abre en un modal con «Archivar» y «Editar servicio», con el foco en su nombre", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    const record = await screen.findByRole("dialog", { name: "Corte clásico" });

    expect(record.getAttribute("data-slot")).toBe("catalog-record");
    expect(within(record).getByRole("button", { name: "Archivar" })).toBeTruthy();
    expect(within(record).getByRole("button", { name: "Editar servicio" })).toBeTruthy();
    expect(screen.queryByRole("complementary")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(record).getByRole("heading", { name: "Corte clásico" }),
      ),
    );
  });

  it("«Editar servicio» reemplaza la ficha, sin dos modales, y al cerrar vuelve a ella", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const form = await screen.findByRole("dialog", { name: "Editar servicio" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await user.type(within(form).getByLabelText("Nombre"), " nuevo");
    expect(within(form).getByLabelText("Nombre")).toHaveProperty("value", "Corte clásico nuevo");

    await user.click(within(form).getByRole("button", { name: "Cerrar" }));

    expect(await screen.findByRole("dialog", { name: "Corte clásico" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/services/s1");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("al editar dice qué pasa con las sucursales y «Cancelar» vuelve a la ficha; al crear no hay esa nota", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    const { user } = await openServices();
    const note = "Si una sucursal tiene su propia duración o precio, los conserva.";

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const edit = await screen.findByRole("dialog", { name: "Editar servicio" });
    expect(within(edit).getByText(note)).toBeTruthy();
    await user.click(within(edit).getByRole("button", { name: "Cancelar" }));
    const record = await screen.findByRole("dialog", { name: "Corte clásico" });
    await user.click(within(record).getByRole("button", { name: "Cerrar" }));

    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    const create = await screen.findByRole("dialog", { name: "Nuevo servicio" });
    expect(within(create).queryByText(note)).toBeNull();
    expect(within(create).getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("Escape cierra la ficha, vuelve a la lista y deja el foco en la fila, también después de editar", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    const { user, app } = await openServices();
    const row = await screen.findByRole("button", { name: "Ver Corte clásico" });

    await user.click(row);
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const form = await screen.findByRole("dialog", { name: "Editar servicio" });
    await user.click(within(form).getByRole("button", { name: "Cerrar" }));
    await screen.findByRole("dialog", { name: "Corte clásico" });
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(app.router.state.location.pathname).toBe("/services");
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("«Archivar» confirma encima de la ficha: cancelar la deja abierta y confirmar cierra las dos", async () => {
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Archivar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Archivar Corte clásico?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByRole("dialog", { name: "Corte clásico" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Archivar" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Archivar servicio",
      }),
    );
    await waitFor(() => expect(backend.archived).toEqual(["s1"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("un enlace ?form=edit de quien no puede editar muestra la ficha sin acciones", async () => {
    signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });
    servicesBackend({ services: [corte] });
    renderApp({ route: "/services/s1?form=edit" });

    const record = await screen.findByRole("dialog", { name: "Corte clásico" });
    expect(within(record).queryByRole("button", { name: "Editar servicio" })).toBeNull();
    expect(within(record).queryByRole("button", { name: "Archivar" })).toBeNull();
    expect(record.querySelector("[data-slot=catalog-record-footer]")).toBeNull();
  });
});

describe("Servicios en el celular (360 px)", () => {
  afterEach(() => vi.restoreAllMocks());

  const asReception = () =>
    signedInBackend({ me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }) });

  it("AC1: lista en filas con nombre, duración y precio y el estado de los pausados; sin tabla", async () => {
    phoneScreen();
    asManager();
    servicesBackend({
      services: [corte, tinte, service("s4", "Afeitado clásico", { category: "Barba" })],
    });
    await openServices();

    const list = await screen.findByRole("list", { name: "Servicios" });
    expect(screen.queryByRole("table")).toBeNull();
    const row = within(list).getByRole("button", { name: "Ver Corte clásico" });
    expect(row.textContent).toContain(`30 min · ${money(200)}`);
    expect(
      within(list).getByRole("button", { name: "Ver Afeitado clásico" }).textContent,
    ).toContain("Barba ·");
    await userEvent.setup().click(screen.getByRole("button", { name: "Pausados" }));
    const paused = await screen.findByRole("button", { name: "Ver Tinte" });
    expect(within(paused).getByText("Pausado")).toBeTruthy();
  });

  it("la búsqueda filtra por nombre sin importar acentos ni mayúsculas", async () => {
    phoneScreen();
    asManager();
    servicesBackend({ services: [corte, service("s4", "Afeitado clásico")] });
    const { user } = await openServices();

    await user.type(
      await screen.findByRole("searchbox", { name: "Buscar un servicio" }),
      "CLASICO afe",
    );
    expect(screen.queryByRole("button", { name: "Ver Corte clásico" })).toBeNull();
    await user.clear(screen.getByRole("searchbox", { name: "Buscar un servicio" }));
    await user.type(screen.getByRole("searchbox", { name: "Buscar un servicio" }), "afei");
    expect(screen.getByRole("button", { name: "Ver Afeitado clásico" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver Corte clásico" })).toBeNull();
    await user.type(screen.getByRole("searchbox", { name: "Buscar un servicio" }), "zzz");
    expect(await screen.findByText("Ningún servicio coincide con la búsqueda.")).toBeTruthy();
  });

  it("AC2: tocar una fila abre el detalle a pantalla completa en /services/:id y «Atrás» vuelve a la lista con su filtro", async () => {
    phoneScreen();
    asManager();
    servicesBackend({ services: [corte, tinte] });
    const { user, app } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Pausados" }));
    await user.click(await screen.findByRole("button", { name: "Ver Tinte" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Tinte" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/services/s2");
    expect(screen.queryByRole("list", { name: "Servicios" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Tinte" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Volver a la lista" }));
    expect(await screen.findByRole("list", { name: "Servicios" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/services");
    expect(screen.getByRole("button", { name: "Pausados" }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Ver Tinte" }));
    await screen.findByRole("heading", { level: 1, name: "Tinte" });
    await app.router.navigate(-1);
    expect(await screen.findByRole("list", { name: "Servicios" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/services");
  });

  it("un enlace compartido /services/:id abre el detalle; un id que no está muestra la lista", async () => {
    phoneScreen();
    asManager();
    servicesBackend({ services: [corte] });
    renderApp({ route: "/services/s1" });
    expect(await screen.findByRole("heading", { level: 1, name: "Corte clásico" })).toBeTruthy();
    cleanup();

    phoneScreen();
    renderApp({ route: "/services/no-existe" });
    expect(await screen.findByRole("list", { name: "Servicios" })).toBeTruthy();
  });

  it("AC3: editar a pantalla completa no lleva insignia ni «Cancelar»; «Cerrar» pide confirmar y «Seguir editando» conserva el cambio", async () => {
    phoneScreen();
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const form = await screen.findByRole("dialog", { name: "Editar servicio" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    expect(app.router.state.location.search).toBe("?form=edit");
    expect(within(form).queryByText("Sin guardar")).toBeNull();

    const price = within(form).getByLabelText("Precio (C$)");
    await user.clear(price);
    await user.type(price, "250");
    expect(within(form).queryByText("Sin guardar")).toBeNull();
    expect(within(form).queryByRole("button", { name: "Cancelar" })).toBeNull();

    await user.click(within(form).getByRole("button", { name: "Cerrar" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" });
    await user.click(within(confirm).getByRole("button", { name: "Seguir editando" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      within(screen.getByRole("dialog", { name: "Editar servicio" })).getByLabelText("Precio (C$)"),
    ).toHaveProperty("value", "250");

    await user.click(
      within(screen.getByRole("dialog", { name: "Editar servicio" })).getByRole("button", {
        name: "Cerrar",
      }),
    );
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Salir sin guardar",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar servicio" })).toBeNull(),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Corte clásico" })).toBeTruthy();
    expect(backend.patched).toEqual([]);
  });

  it("guardar desde la barra fija envía el PATCH y vuelve al detalle", async () => {
    phoneScreen();
    asManager();
    const backend = servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const form = await screen.findByRole("dialog", { name: "Editar servicio" });
    const price = within(form).getByLabelText("Precio (C$)");
    await user.clear(price);
    await user.type(price, "250");
    await user.click(within(form).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(backend.patched).toHaveLength(1));
    expect(backend.patched[0]?.body).toMatchObject({ price_minor: 25000 });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Editar servicio" })).toBeNull(),
    );
    expect(app.router.state.location.pathname).toBe("/services/s1");
    expect(app.router.state.location.search).toBe("");
  });

  it("con cambios sin guardar, el «Atrás» del navegador pide confirmar en vez de salir", async () => {
    phoneScreen();
    asManager();
    servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    await user.click(await screen.findByRole("button", { name: "Ver Corte clásico" }));
    await user.click(await screen.findByRole("button", { name: "Editar servicio" }));
    const form = await screen.findByRole("dialog", { name: "Editar servicio" });
    await user.type(within(form).getByLabelText("Nombre"), " premium");

    await app.router.navigate(-1);
    expect(await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" })).toBeTruthy();
    expect(app.router.state.location.search).toBe("?form=edit");
    await user.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    await waitFor(() => expect(app.router.state.location.search).toBe(""));
  });

  it("«Nuevo servicio» es un botón flotante que abre el alta a pantalla completa", async () => {
    phoneScreen();
    asManager();
    servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    const fab = await screen.findByRole("button", { name: "Nuevo servicio" });
    expect(fab.getAttribute("data-slot")).toBe("catalog-fab");
    await user.click(fab);
    const form = await screen.findByRole("dialog", { name: "Nuevo servicio" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    expect(app.router.state.location.search).toBe("?form=new");
  });

  it("AC5: recepción ve el detalle con el aviso de solo lectura, sin acciones ni botón flotante", async () => {
    phoneScreen();
    asReception();
    servicesBackend({ services: [corte] });
    const { user } = await openServices();

    expect(await screen.findByRole("list", { name: "Servicios" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nuevo servicio" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ver Corte clásico" }));

    await screen.findByRole("heading", { level: 1, name: "Corte clásico" });
    expect(
      screen.getByText("Solo lectura: quien administra la empresa puede cambiarlo."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar servicio" })).toBeNull();
  });

  it("recepción con un enlace ?form=edit ve el detalle de solo lectura, sin formulario", async () => {
    phoneScreen();
    asReception();
    servicesBackend({ services: [corte] });
    renderApp({ route: "/services/s1?form=edit" });

    expect(await screen.findByRole("heading", { level: 1, name: "Corte clásico" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Editar servicio" })).toBeNull();
  });

  it("a 1280 px sigue la tabla, sin botón flotante, y el detalle es la tarjeta flotante en /services/:id", async () => {
    asManager();
    servicesBackend({ services: [corte] });
    const { user, app } = await openServices();

    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Servicios" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Nuevo servicio" }).getAttribute("data-slot"),
    ).not.toBe("catalog-fab");
    await user.click(screen.getByRole("button", { name: "Ver Corte clásico" }));
    expect(await screen.findByRole("dialog", { name: "Corte clásico" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/services/s1");
  });
});
