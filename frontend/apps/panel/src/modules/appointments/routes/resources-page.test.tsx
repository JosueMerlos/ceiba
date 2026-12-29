import { getDefaultNormalizer, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOG } from "../../../test/catalog-backend";
import {
  API,
  branch,
  ids,
  meFixture,
  problem,
  resource,
  scheduleSlot,
  timeOff,
} from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { newToastAction, toastAction } from "../../../test/toasts";
import { phoneScreen } from "../../../test/screen-size";
import { fillWallClock } from "../../../test/date-time-fields";
import { rangeName } from "../../../test/schedule-blocks";
import { server, signedInBackend } from "../../../test/server";
import {
  STAFF_MANAGER_PERMISSIONS,
  STAFF_READER_PERMISSIONS,
  staffBackend,
} from "../../../test/staff-backend";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const norte = branch(ids.branchA2, ids.companyA, "Sucursal Norte");

const sillon = resource("r1", "Sillón 1", { kind: "chair" });
const sala = resource("r2", "Sala de color", { kind: "room", active: false });

const asManager = (permissions = STAFF_MANAGER_PERMISSIONS) =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions }),
    branches: [centro],
  });

async function openResources() {
  const view = await renderApp({ route: "/resources" });
  await screen.findByRole("heading", { level: 1, name: "Recursos" });
  return view;
}

describe("Recursos", () => {
  it("sin recursos muestra el estado vacío con la acción solo si hay resource.manage", async () => {
    asManager();
    staffBackend();
    const { user } = await openResources();

    expect(await screen.findByRole("heading", { name: "Agregue su primer recurso" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Agregar recurso" }));
    expect(await screen.findByRole("dialog", { name: "Nuevo recurso" })).toBeTruthy();
  });

  it("un lector no ve la acción del estado vacío ni 'Nuevo recurso' (gate)", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend();
    await openResources();

    expect(await screen.findByRole("heading", { name: "Agregue su primer recurso" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agregar recurso" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo recurso" })).toBeNull();
  });

  it("lista solo los recursos de la sucursal de trabajo con nombre, tipo y estado; los pausados, en «Pausados»", async () => {
    asManager();
    staffBackend({
      resources: [
        sillon,
        sala,
        resource("r3", "Sillón de otra sucursal", { branch_id: ids.branchA2 }),
      ],
    });
    const { user } = await openResources();

    const row = (await screen.findByText("Sillón 1")).closest("tr")!;
    expect(within(row).getByText("Sillón")).toBeTruthy();
    expect(within(row).getByText("Activo")).toBeTruthy();
    expect(screen.queryByText("Sala de color")).toBeNull();
    expect(screen.queryByText("Sillón de otra sucursal")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Pausados" }));
    const paused = (await screen.findByText("Sala de color")).closest("tr")!;
    expect(within(paused).getByText("Pausado")).toBeTruthy();
  });

  describe("modal de alta en dos pasos", () => {
    async function fillData(user: Awaited<ReturnType<typeof openResources>>["user"]) {
      await user.click(await screen.findByRole("button", { name: "Nuevo recurso" }));
      const dialog = await screen.findByRole("dialog", { name: "Nuevo recurso" });
      await user.type(within(dialog).getByLabelText("Nombre"), "Camilla 1");
      await user.click(within(dialog).getByRole("combobox", { name: "Tipo" }));
      await user.click(await screen.findByRole("option", { name: "Equipo" }));
      return dialog;
    }

    it("Datos crea el recurso al continuar y Horario lo guarda al terminar", async () => {
      asManager();
      const backend = staffBackend({
        resources: [sillon],
        branchSchedules: { [ids.branchA]: [scheduleSlot("b2", 2, "09:00", "17:00")] },
      });
      const { user } = await openResources();

      const dialog = await fillData(user);
      await user.click(within(dialog).getByRole("button", { name: "Continuar" }));

      await waitFor(() => expect(backend.createdResources).toHaveLength(1));
      expect(backend.createdResources[0]).toEqual({
        branchId: ids.branchA,
        body: { name: "Camilla 1", kind: "equipment", active: true },
      });
      const created = await screen.findByRole("dialog", { name: "Camilla 1" });
      const current = within(created).getByRole("list", { name: "Pasos" });
      expect(within(current).getByText("Horario").closest("li")!.getAttribute("aria-current")).toBe(
        "step",
      );

      const tuesday = await within(created).findByRole("group", { name: "Martes" });
      await user.click(within(tuesday).getByRole("switch", { name: "Atiende el martes" }));
      expect(within(created).queryAllByRole("button", { name: /guardar/i })).toHaveLength(0);
      await user.click(within(created).getByRole("button", { name: "Terminar" }));

      await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
      expect(backend.schedulePuts[0]!.owner).toMatch(/^r-new/);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(await screen.findByRole("button", { name: "Ver Camilla 1" })).toBeTruthy();
    });

    it("el horario se puede omitir: cierra sin más peticiones", async () => {
      asManager();
      const backend = staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await fillData(user);
      await user.click(within(dialog).getByRole("button", { name: "Continuar" }));
      const created = await screen.findByRole("dialog", { name: "Camilla 1" });
      // Hours are the last step: skipping them is finishing without changes.
      await user.click(within(created).getByRole("button", { name: "Terminar" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(backend.createdResources).toHaveLength(1);
      expect(backend.schedulePuts).toHaveLength(0);
    });

    it("Atrás y Continuar no crean un segundo recurso (adversarial)", async () => {
      asManager();
      const backend = staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await fillData(user);
      await user.click(within(dialog).getByRole("button", { name: "Continuar" }));
      const created = await screen.findByRole("dialog", { name: "Camilla 1" });
      await user.click(within(created).getByRole("button", { name: "Atrás" }));
      await user.click(await within(created).findByRole("button", { name: "Continuar" }));

      expect(await within(created).findByRole("group", { name: "Martes" })).toBeTruthy();
      expect(backend.createdResources).toHaveLength(1);
      expect(backend.patchedResources).toHaveLength(0);
    });
  });

  describe("modal de edición en pestañas", () => {
    async function openEdit(user: Awaited<ReturnType<typeof openResources>>["user"]) {
      await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
      const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
      await user.click(within(panel).getByRole("button", { name: "Editar recurso" }));
      return screen.findByRole("dialog", { name: "Sillón 1" });
    }

    it("cada pestaña tiene un solo botón de guardar en el pie", async () => {
      asManager();
      staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
      expect(
        within(tabs)
          .getAllByRole("tab")
          .map((tab) => tab.textContent),
      ).toEqual(["Datos", "Horario", "Ausencias"]);
      expect(within(dialog).getAllByRole("button", { name: /guardar/i })).toHaveLength(1);

      await user.click(within(tabs).getByRole("tab", { name: "Horario" }));
      await within(dialog).findByRole("group", { name: "Martes" });
      expect(within(dialog).getAllByRole("button", { name: /guardar/i })).toHaveLength(1);

      // Absences are added one at a time: the footer's only action adds the one in the form.
      await user.click(within(tabs).getByRole("tab", { name: "Ausencias" }));
      await within(dialog).findByRole("group", { name: "Desde" });
      expect(within(dialog).queryAllByRole("button", { name: /guardar/i })).toHaveLength(0);
      expect(within(dialog).getAllByRole("button", { name: "Agregar ausencia" })).toHaveLength(1);
    });

    it("mientras carga el horario, Horario muestra la carga y no ofrece guardar", async () => {
      asManager();
      staffBackend({ resources: [sillon] });
      server.use(
        http.get(
          `${CATALOG}/appointments/branches/:branchId/resources/:ownerId/schedule`,
          async () => {
            await delay("infinite");
            return HttpResponse.json({});
          },
        ),
      );
      const { user } = await openResources();

      const dialog = await openEdit(user);
      const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
      await user.click(within(tabs).getByRole("tab", { name: "Horario" }));
      expect(await within(dialog).findByRole("status")).toBeTruthy();
      expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
    });

    it("si las ausencias fallan, Ausencias muestra el error con reintentar y no ofrece agregar", async () => {
      asManager();
      staffBackend({ resources: [sillon] });
      server.use(
        http.get(`${CATALOG}/appointments/branches/:branchId/resources/:ownerId/time_offs`, () =>
          HttpResponse.json(problem(500, "internal"), { status: 500 }),
        ),
      );
      const { user } = await openResources();

      const dialog = await openEdit(user);
      const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
      await user.click(within(tabs).getByRole("tab", { name: "Ausencias" }));
      expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();
      expect(within(dialog).queryByRole("button", { name: /agregar ausencia/i })).toBeNull();
    });

    it("Datos guarda por PATCH y el recurso se archiva desde la tabla tras confirmar", async () => {
      asManager();
      const backend = staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      await user.click(within(dialog).getByRole("switch", { name: "Disponible" }));
      await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
      await waitFor(() => expect(backend.patchedResources).toHaveLength(1));
      expect(backend.patchedResources[0]).toEqual({
        id: "r1",
        body: { name: "Sillón 1", kind: "chair", active: false },
      });

      await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
      // Its record comes back over the list, which follows it to «Pausados».
      const record = await screen.findByRole("dialog", { name: "Sillón 1" });
      await user.click(within(record).getByRole("button", { name: "Cerrar" }));
      await user.click(screen.getByRole("button", { name: "Pausados" }));
      await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
      const confirm = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
      await user.click(within(confirm).getByRole("button", { name: "Archivar recurso" }));
      await waitFor(() => expect(backend.archivedResources).toEqual(["r1"]));
    });

    it("cambiar de pestaña con cambios sin guardar pide confirmar", async () => {
      asManager();
      staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      await user.type(within(dialog).getByLabelText("Nombre"), " grande");
      await user.click(within(dialog).getByRole("tab", { name: "Horario" }));

      expect(
        await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" }),
      ).toBeTruthy();
    });

    it("Horario guarda con PUT desde el pie; dejarlo sin franjas pide confirmar", async () => {
      asManager();
      const backend = staffBackend({
        resources: [sillon],
        schedules: { r1: [scheduleSlot("sl1", 2, "09:00", "13:00")] },
        branchSchedules: { [ids.branchA]: [scheduleSlot("b2", 2, "09:00", "13:00")] },
      });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      await user.click(within(dialog).getByRole("tab", { name: "Horario" }));
      const tuesday = await within(dialog).findByRole("group", { name: "Martes" });
      await user.click(within(tuesday).getByRole("switch", { name: "Atiende el martes" }));
      await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));
      const confirm = await screen.findByRole("alertdialog", { name: "¿Dejar sin horario?" });
      await user.click(within(confirm).getByRole("button", { name: "Dejar sin horario" }));

      await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
      expect(backend.schedulePuts[0]).toMatchObject({ owner: "r1", body: { slots: [] } });
    });

    it("Ausencias: agrega desde el pie con la hora local convertida a UTC y quita otra de la lista", async () => {
      asManager();
      const maintenance = timeOff(
        "t1",
        { resourceId: "r1" },
        "2026-11-20T15:00:00.000Z",
        "2026-11-20T18:00:00.000Z",
        "Mantenimiento",
      );
      const backend = staffBackend({
        resources: [sillon],
        timeOffs: { r1: [maintenance] },
        // Without hours of its own the chair follows the branch.
        branchSchedules: { [ids.branchA]: [scheduleSlot("sl1", 3, "08:00", "17:00")] },
      });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      await user.click(within(dialog).getByRole("tab", { name: "Ausencias" }));
      expect(await within(dialog).findByText("Mantenimiento")).toBeTruthy();

      await fillWallClock(user, dialog, "Desde", "2026-12-02T08:00");
      await fillWallClock(user, dialog, "Hasta", "2026-12-02T09:00");
      await user.click(within(dialog).getByRole("button", { name: "Agregar ausencia" }));
      await waitFor(() => expect(backend.createdTimeOffs).toHaveLength(1));
      expect(backend.createdTimeOffs[0]!.body).toEqual({
        starts_at: "2026-12-02T14:00:00.000Z",
        ends_at: "2026-12-02T15:00:00.000Z",
        reason: null,
      });

      await user.click(
        within(dialog).getAllByRole("button", { name: /^Quitar la ausencia: / })[0]!,
      );
      await waitFor(() => expect(backend.deletedTimeOffs).toEqual([{ owner: "r1", id: "t1" }]));
    });

    it("el gerente de sucursal sin resource.manage solo ve las pestañas que puede escribir", async () => {
      asManager(
        STAFF_MANAGER_PERMISSIONS.filter((item) => item !== "appointments.resource.manage"),
      );
      staffBackend({ resources: [sillon] });
      const { user } = await openResources();

      const dialog = await openEdit(user);
      const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
      expect(
        within(tabs)
          .getAllByRole("tab")
          .map((tab) => tab.textContent),
      ).toEqual(["Horario", "Ausencias"]);
    });
  });

  it("con «Todas las sucursales» y varias sucursales pide elegir una en el selector global, sin tabla (adversarial)", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: STAFF_MANAGER_PERMISSIONS,
        branch: null,
      }),
      branches: [centro, norte],
    });
    staffBackend({ resources: [sillon] });
    await openResources();

    expect(await screen.findByRole("heading", { name: "Elija una sucursal" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo recurso" })).toBeNull();
  });

  it("si las sucursales no cargan, muestra el encabezado y el error con reintentar, no una página en blanco", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: STAFF_MANAGER_PERMISSIONS,
        branch: null,
      }),
      branches: [centro, norte],
    });
    staffBackend({ resources: [sillon] });
    server.use(
      http.get(`${API}/api/v1/organizations/:org/companies/:company/branches`, () =>
        HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    await openResources();

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("una empresa sin sucursales ve el encabezado y un estado vacío que lo explica", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: STAFF_MANAGER_PERMISSIONS,
        branch: null,
      }),
      branches: [],
    });
    staffBackend({ resources: [sillon] });
    await openResources();

    expect(await screen.findByRole("heading", { name: "Todavía no hay sucursales" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("recepción (AC8): sin crear ni acciones; la fila abre la ficha de lectura, sin formularios", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({
      resources: [sillon],
      schedules: { r1: [scheduleSlot("sl1", 2, "09:00", "13:00")] },
    });
    const { user } = await openResources();

    // The table renders after its query: wait for the row so the negative checks below see it.
    const row = await screen.findByRole("button", { name: "Ver Sillón 1" });
    expect(await screen.findByText("Solo lectura")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nuevo recurso" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Archivar/ })).toBeNull();

    await user.click(row);
    const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
    expect(within(panel).getByText("Sillón · Activo")).toBeTruthy();
    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });
    // The times carry non-breaking spaces: compare them as they are, not collapsed.
    expect(
      await within(schedule).findByText(rangeName("09:00", "13:00"), {
        normalizer: getDefaultNormalizer({ collapseWhitespace: false }),
      }),
    ).toBeTruthy();
    const absences = await within(panel).findByRole("region", { name: "Próximas ausencias" });
    expect(within(absences).queryByRole("group", { name: "Desde" })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /Editar|Guardar|Agregar/ })).toBeNull();
    expect(within(panel).queryByText(/Todo se guarda en la hora/)).toBeNull();
  });

  it("la ficha muestra las ausencias que no han terminado, por fecha, aunque vengan en otra página", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({ resources: [sillon] });
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const off = (id: string, from: number, to: number, reason: string) =>
      timeOff(id, { resourceId: "r1" }, `${day(from)}T15:00:00Z`, `${day(to)}T16:00:00Z`, reason);
    server.use(
      http.get(
        `${CATALOG}/appointments/branches/:branchId/resources/r1/time_offs`,
        ({ request }) => {
          const second = new URL(request.url).searchParams.get("after") === "p2";
          return HttpResponse.json(
            second
              ? { data: [off("t3", 2, 2, "Próxima")], page: { has_more: false, next_cursor: null } }
              : {
                  data: [off("t1", -9, -8, "Terminada"), off("t2", 20, 21, "Lejana")],
                  page: { has_more: true, next_cursor: "p2" },
                },
          );
        },
      ),
    );
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
    const upcoming = await within(panel).findByRole("region", { name: "Próximas ausencias" });

    expect(await within(upcoming).findByText("Próxima")).toBeTruthy();
    expect(within(upcoming).queryByText("Terminada")).toBeNull();
    expect(
      within(upcoming)
        .getAllByRole("listitem")
        .map((item) => item.lastElementChild!.textContent!.match(/Próxima|Lejana/)![0]),
    ).toEqual(["Próxima", "Lejana"]);
  });

  it.each([
    {
      case: "sin schedule.read ni time_off.read",
      permissions: ["appointments.resource.read", "appointments.resource.manage"],
      requested: [],
    },
    {
      case: "solo con schedule.read",
      permissions: ["appointments.resource.read", "appointments.schedule.read"],
      requested: ["/schedule"],
    },
    {
      case: "solo con time_off.read",
      permissions: ["appointments.resource.read", "appointments.time_off.read"],
      requested: ["/time_offs"],
    },
  ])(
    "$case, el panel pide solo lo que puede leer (sin 403 de ruido)",
    async ({ permissions, requested }) => {
      asManager(permissions);
      staffBackend({ resources: [sillon] });
      const urls: string[] = [];
      server.events.on("request:start", ({ request }) => {
        urls.push(new URL(request.url).pathname);
      });
      const { user } = await openResources();

      await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
      await screen.findByRole("dialog", { name: "Sillón 1" });
      await new Promise((resolve) => setTimeout(resolve, 100));
      server.events.removeAllListeners();

      const ownerRequests = urls.filter((url) => /\/resources\/r1\//.test(url));
      expect(ownerRequests.map((url) => url.slice(url.lastIndexOf("/")))).toEqual(requested);
    },
  );
});

describe("Recursos: detalle compacto", () => {
  it("un recurso sin franjas sigue el horario de la sucursal y lo dice", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({
      resources: [sillon],
      schedules: { r1: [] },
      branchSchedules: {
        [ids.branchA]: [1, 2, 3, 4, 5].flatMap((day) => [
          scheduleSlot(`bm${day}`, day, "09:00", "13:00"),
          scheduleSlot(`bt${day}`, day, "14:00", "18:00"),
        ]),
      },
    });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });

    const terms = await within(schedule).findAllByRole("term");
    expect(terms.map((term) => term.textContent)).toEqual(["Lun a vie", "Sáb y dom"]);
    expect(terms[0]!.nextElementSibling?.textContent).toContain("9:00");
    expect(within(schedule).getByText("Sigue el horario de la sucursal")).toBeTruthy();
    expect(within(schedule).queryByText("Sin horario")).toBeNull();
  });

  it("un recurso sin franjas muestra una sola línea «Sin horario», no siete días cerrados", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({ resources: [sillon], schedules: { r1: [] } });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
    // The kind reads as the card's subtitle.
    expect(
      within(panel).getByText("Sillón · Activo").closest("[data-slot=catalog-record-subtitle]"),
    ).not.toBeNull();
    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });
    expect(await within(schedule).findByText("Sin horario")).toBeTruthy();
    expect(within(schedule).queryByText("Cerrado")).toBeNull();
    expect(within(schedule).queryAllByRole("term")).toHaveLength(0);
    expect(panel.querySelector(".ec")).toBeNull();
  });

  it("la fila queda marcada con aria-current mientras el detalle está abierto y deja de estarlo al cerrar", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({ resources: [sillon, resource("r3", "Sillón 2", { kind: "chair" })] });
    const { user } = await openResources();

    const row = (await screen.findByRole("button", { name: "Ver Sillón 1" })).closest("tr")!;
    const other = screen.getByRole("button", { name: "Ver Sillón 2" }).closest("tr")!;
    expect(row.getAttribute("aria-current")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("dialog", { name: "Sillón 1" });
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(other.getAttribute("aria-current")).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(row.getAttribute("aria-current")).toBeNull();
  });
});

describe("Recursos en el celular (360 px)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("filas con el tipo y el estado, sin tabla; detalle en /resources/:id y «Editar recurso» a pantalla completa", async () => {
    phoneScreen();
    asManager();
    staffBackend({ resources: [sillon, sala] });
    const { user, app } = await openResources();

    const list = await screen.findByRole("list", { name: "Recursos" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(within(list).getByRole("button", { name: "Ver Sillón 1" }).textContent).toContain(
      "Sillón",
    );
    expect(within(list).queryByRole("button", { name: "Ver Sala de color" })).toBeNull();
    const filters = screen.getByRole("group", { name: "Estado de los recursos" });
    expect(filters.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(within(list).getByRole("button", { name: "Ver Sillón 1" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sillón 1" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/resources/r1");
    await user.click(screen.getByRole("button", { name: "Editar recurso" }));
    const form = await screen.findByRole("dialog", { name: "Sillón 1" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
  });

  it("«Nuevo recurso» es el botón flotante", async () => {
    phoneScreen();
    asManager();
    staffBackend({ resources: [sillon] });
    await openResources();

    expect(
      (await screen.findByRole("button", { name: "Nuevo recurso" })).getAttribute("data-slot"),
    ).toBe("catalog-fab");
  });
});

describe("Recursos: activos, pausados y archivados", () => {
  const lavacabezas = resource("r4", "Lavacabezas", {
    kind: "equipment",
    archived_at: "2026-11-01T10:00:00.000Z",
  });

  it("«Archivados» lista los archivados de la sucursal con «Restaurar»; restaurar uno activo lo devuelve a «Activos»", async () => {
    asManager();
    const backend = staffBackend({
      resources: [
        sillon,
        lavacabezas,
        resource("r5", "Lavacabezas de Norte", {
          branch_id: ids.branchA2,
          archived_at: "2026-11-01T10:00:00.000Z",
        }),
      ],
    });
    const { user } = await openResources();

    await screen.findByText("Sillón 1");
    await user.click(screen.getByRole("button", { name: "Archivados" }));
    const row = (await screen.findByText("Lavacabezas")).closest("tr")!;
    expect(within(row).getByText("Archivado")).toBeTruthy();
    expect(screen.queryByText("Lavacabezas de Norte")).toBeNull();
    expect(screen.queryByText("Sillón 1")).toBeNull();
    expect(backend.listQueries).toContain("archived=true&limit=100");

    await user.click(within(row).getByRole("button", { name: "Restaurar Lavacabezas" }));
    await waitFor(() => expect(backend.restoredResources).toEqual(["r4"]));
    expect(await screen.findByText("Lavacabezas volvió a «Activos».")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Activos" }));
    expect(await screen.findByRole("row", { name: /Lavacabezas/ })).toBeTruthy();
  });

  it("sin resource.manage no aparece «Archivados» (gate)", async () => {
    asManager(STAFF_READER_PERMISSIONS);
    staffBackend({ resources: [sillon] });
    await openResources();

    expect(await screen.findByRole("button", { name: "Pausados" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Archivados" })).toBeNull();
  });
});

describe("Recursos: archivar con confirmación", () => {
  it("sin citas por delante: confirmar lo archiva, sale de «Activos» y «Deshacer» lo restaura", async () => {
    asManager();
    const backend = staffBackend({ resources: [sillon] });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    expect(
      within(dialog).getByText("Deja de usarse para citas nuevas en Sucursal Centro."),
    ).toBeTruthy();
    expect(backend.archivedResources).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));

    await waitFor(() => expect(backend.archivedResources).toEqual(["r1"]));
    await waitFor(() => expect(screen.queryByRole("row", { name: /Sillón 1/ })).toBeNull());
    await user.click(await toastAction("Sillón 1 se archivó.", "Deshacer"));
    await waitFor(() => expect(backend.restoredResources).toEqual(["r1"]));
    expect(await screen.findByRole("row", { name: /Sillón 1/ })).toBeTruthy();
  });

  it("con citas por delante no se archiva: el diálogo dice «3 citas» y «Pausar ahora» manda active: false", async () => {
    asManager();
    const backend = staffBackend({
      resources: [sillon],
      upcoming: {
        r1: {
          upcoming_count: 3,
          next_starts_at: "2026-12-22T15:00:00Z",
          next_branch_id: ids.branchA,
        },
      },
    });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar Sillón 1",
    });
    expect(blocked.textContent).toContain("3 citas");
    expect(backend.archivedResources).toEqual([]);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(blocked).getByRole("heading", { name: "Todavía no se puede archivar Sillón 1" }),
      ),
    );

    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));
    await waitFor(() =>
      expect(backend.patchedResources).toEqual([{ id: "r1", body: { active: false } }]),
    );
    expect(await screen.findByText("Sillón 1 quedó pausado.")).toBeTruthy();
  });

  it("«Deshacer» de una pausa reactiva en la sucursal donde se pausó aunque el contexto ya esté en otra", async () => {
    signedInBackend({
      me: (query) =>
        meFixture({
          role: "company_manager",
          permissions: STAFF_MANAGER_PERMISSIONS,
          branch: query.get("branch_id") === ids.branchA2 ? norte : centro,
        }),
      branches: [centro, norte],
    });
    const patchPaths: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "PATCH") patchPaths.push(new URL(request.url).pathname);
    });
    const backend = staffBackend({
      resources: [sillon],
      upcoming: {
        r1: {
          upcoming_count: 3,
          next_starts_at: "2026-12-22T15:00:00Z",
          next_branch_id: ids.branchA,
        },
      },
    });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar Sillón 1",
    });
    const pausedBefore = screen.queryAllByText("Sillón 1 quedó pausado.").length;
    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));
    const undo = await newToastAction("Sillón 1 quedó pausado.", "Deshacer", pausedBefore);

    await user.click(screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Sucursal Norte" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).textContent,
      ).toContain("Sucursal Norte"),
    );
    const resumedBefore = screen.queryAllByText("Sillón 1 volvió a «Activos».").length;
    await user.click(undo);

    const resource = `/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/appointments/branches/${ids.branchA}/resources/r1`;
    await waitFor(() => expect(patchPaths).toEqual([resource, resource]));
    expect(backend.patchedResources).toEqual([
      { id: "r1", body: { active: false } },
      { id: "r1", body: { active: true } },
    ]);
    await waitFor(() =>
      expect(screen.queryAllByText("Sillón 1 volvió a «Activos».")).toHaveLength(resumedBefore + 1),
    );
    server.events.removeAllListeners();
  });

  it("«Deshacer» restaura en la sucursal donde se archivó aunque el contexto ya esté en otra", async () => {
    signedInBackend({
      me: (query) =>
        meFixture({
          role: "company_manager",
          permissions: STAFF_MANAGER_PERMISSIONS,
          branch: query.get("branch_id") === ids.branchA2 ? norte : centro,
        }),
      branches: [centro, norte],
    });
    const restorePaths: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/restore")) {
        restorePaths.push(new URL(request.url).pathname);
      }
    });
    const backend = staffBackend({ resources: [sillon] });
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    const archivedBefore = screen.queryAllByText("Sillón 1 se archivó.").length;
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));
    const undo = await newToastAction("Sillón 1 se archivó.", "Deshacer", archivedBefore);

    await user.click(screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Sucursal Norte" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).textContent,
      ).toContain("Sucursal Norte"),
    );
    // Notices outlive a test (Sonner keeps them in module state): count the ones already on screen.
    const restoredBefore = screen.queryAllByText("Sillón 1 volvió a «Activos».").length;
    await user.click(undo);

    await waitFor(() => expect(backend.restoredResources).toEqual(["r1"]));
    expect(restorePaths).toEqual([
      `/api/v1/organizations/${ids.orgA}/companies/${ids.companyA}/appointments/branches/${ids.branchA}/resources/r1/restore`,
    ]);
    await waitFor(() =>
      expect(screen.queryAllByText("Sillón 1 volvió a «Activos».")).toHaveLength(
        restoredBefore + 1,
      ),
    );
    server.events.removeAllListeners();
  });

  it("mientras archiva, «Cancelar» queda deshabilitado y Escape no cierra; al responder, sigue lo de siempre", async () => {
    asManager();
    const backend = staffBackend({ resources: [sillon] });
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.delete(
        `${CATALOG}/appointments/branches/:branchId/resources/:id`,
        async ({ params }) => {
          await answered;
          backend.archivedResources.push(String(params.id));
          backend.resources = backend.resources.map((item) =>
            item.id === params.id ? { ...item, archived_at: "2026-11-17T10:00:00.000Z" } : item,
          );
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));

    const cancel = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Cancelar" });
    await waitFor(() => expect(cancel.disabled).toBe(true));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog", { name: "¿Archivar Sillón 1?" })).toBeTruthy();

    answer();
    await waitFor(() => expect(backend.archivedResources).toEqual(["r1"]));
    expect(await screen.findByText("Sillón 1 se archivó.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("mientras pausa, «Cancelar» queda deshabilitado y Escape no cierra; al responder, avisa que quedó pausado", async () => {
    asManager();
    const backend = staffBackend({
      resources: [sillon],
      upcoming: {
        r1: {
          upcoming_count: 3,
          next_starts_at: "2026-12-22T15:00:00Z",
          next_branch_id: ids.branchA,
        },
      },
    });
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.patch(`${CATALOG}/appointments/branches/:branchId/resources/:id`, async ({ params }) => {
        await answered;
        backend.patchedResources.push({ id: String(params.id), body: { active: false } });
        backend.resources = backend.resources.map((item) =>
          item.id === params.id ? { ...item, active: false } : item,
        );
        return HttpResponse.json({
          data: backend.resources.find((item) => item.id === params.id),
        });
      }),
    );
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar Sillón 1",
    });
    const pausedBefore = screen.queryAllByText("Sillón 1 quedó pausado.").length;
    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));

    const cancel = within(blocked).getByRole<HTMLButtonElement>("button", { name: "Cancelar" });
    await waitFor(() => expect(cancel.disabled).toBe(true));
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("alertdialog", { name: "Todavía no se puede archivar Sillón 1" }),
    ).toBeTruthy();

    answer();
    await waitFor(() =>
      expect(backend.patchedResources).toEqual([{ id: "r1", body: { active: false } }]),
    );
    await waitFor(() =>
      expect(screen.queryAllByText("Sillón 1 quedó pausado.")).toHaveLength(pausedBefore + 1),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("si una reserva en curso se cruza con el archivado (409), avisa que lo intente de nuevo y no lo archiva", async () => {
    asManager();
    staffBackend({ resources: [sillon] });
    server.use(
      http.delete(`${CATALOG}/appointments/branches/:branchId/resources/:id`, () =>
        HttpResponse.json(problem(409, "appointments.archive_conflict"), { status: 409 }),
      ),
    );
    const { user } = await openResources();

    await user.click(await screen.findByRole("button", { name: "Archivar Sillón 1" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar Sillón 1?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar recurso" }));

    expect(
      await screen.findByText("Justo entraba una reserva y no se pudo archivar. Intente de nuevo."),
    ).toBeTruthy();
    expect(screen.getByRole("row", { name: /Sillón 1/ })).toBeTruthy();
  });
});

describe("Recursos: el detalle sigue al registro entre filtros", () => {
  it("un enlace a un recurso pausado abre su detalle y la lista pasa a «Pausados»", async () => {
    asManager();
    staffBackend({ resources: [sillon, sala] });
    await renderApp({ route: "/resources/r2" });

    expect(await screen.findByRole("dialog", { name: "Sala de color" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Pausados", hidden: true }).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
