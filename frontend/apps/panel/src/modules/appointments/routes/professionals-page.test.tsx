import { formatClock } from "@ceiba/i18n";
import { getDefaultNormalizer, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { delay, http, HttpResponse } from "msw";
import { CATALOG, servicesBackend } from "../../../test/catalog-backend";
import {
  API,
  branch,
  company,
  ids,
  meFixture,
  problem,
  professional,
  scheduleSlot,
  service,
  timeOff,
  validationProblem,
} from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { newToastAction, toastAction } from "../../../test/toasts";
import { phoneScreen } from "../../../test/screen-size";
import { fillWallClock, pickDate } from "../../../test/date-time-fields";
import { rangeName } from "../../../test/schedule-blocks";
import { server, signedInBackend } from "../../../test/server";
import {
  STAFF_MANAGER_PERMISSIONS,
  STAFF_READER_PERMISSIONS,
  staffBackend,
} from "../../../test/staff-backend";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const norte = branch(ids.branchA2, ids.companyA, "Sucursal Norte");

const corte = service("s1", "Corte clásico");
const barba = service("s2", "Barba");

const efrain = professional("p1", "Don Efraín", {
  branch_ids: [ids.branchA],
  service_ids: ["s1"],
});
const sandra = professional("p2", "Sandra Gómez", { branch_ids: [], service_ids: [] });

// A branch manager writes hours, absences and assignments, never the profile, services or contact.
const BRANCH_MANAGER = STAFF_MANAGER_PERMISSIONS.filter(
  (item) => item !== "appointments.professional.manage",
);

/** The company manager works at company level (no branch in the context). */
const asCompanyManager = (permissions = STAFF_MANAGER_PERMISSIONS, branches = [centro]) =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions, branch: null }),
    branches,
  });

/** A branch manager has the branch in the context: company-scope routes are not theirs. */
const asBranchManager = (permissions = BRANCH_MANAGER) =>
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions, branch: centro }),
    branches: [centro],
  });

type User = Awaited<ReturnType<typeof openProfessionals>>["user"];

async function openProfessionals() {
  const view = await renderApp({ route: "/professionals" });
  await screen.findByRole("heading", { level: 1, name: "Profesionales" });
  return view;
}

/** Row -> floating detail -> "Editar profesional": the edit modal. */
async function openEdit(user: User, name: string) {
  await user.click(await screen.findByRole("button", { name: `Ver ${name}` }));
  const panel = await screen.findByRole("dialog", { name });
  await user.click(within(panel).getByRole("button", { name: "Editar profesional" }));
  return screen.findByRole("dialog", { name });
}

async function openTab(user: User, dialog: HTMLElement, name: string) {
  const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
  await user.click(within(tabs).getByRole("tab", { name }));
}

const footerOf = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;

const currentStep = (dialog: HTMLElement) =>
  within(within(dialog).getByRole("list", { name: "Pasos" }))
    .getAllByRole("listitem")
    .find((item) => item.getAttribute("aria-current") === "step")?.textContent;

describe("Profesionales: lista y gates", () => {
  it("sin profesionales muestra 'Agregue su primer profesional' y la acción abre el modal de alta", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend();
    const { user } = await openProfessionals();

    expect(
      await screen.findByRole("heading", { name: "Agregue su primer profesional" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Agregar profesional" }));
    expect(await screen.findByRole("dialog", { name: "Nuevo profesional" })).toBeTruthy();
  });

  it("sin professional.manage el estado vacío no ofrece acción ni 'Nuevo profesional' (gate)", async () => {
    asCompanyManager(STAFF_READER_PERMISSIONS);
    servicesBackend();
    staffBackend();
    await openProfessionals();

    expect(
      await screen.findByRole("heading", { name: "Agregue su primer profesional" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agregar profesional" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo profesional" })).toBeNull();
  });

  it("la tabla muestra nombre, estado, nombres de sucursal y cantidad de servicios; los pausados, en «Pausados»", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte, barba] });
    staffBackend({
      professionals: [efrain, professional("p3", "Julio Pérez", { active: false })],
    });
    const { user } = await openProfessionals();

    const row = (await screen.findByText("Don Efraín")).closest("tr")!;
    expect(within(row).getByText("Sucursal Centro")).toBeTruthy();
    expect(within(row).getByText("1 servicio")).toBeTruthy();
    expect(within(row).getByText("Activo")).toBeTruthy();
    expect(screen.queryByText("Julio Pérez")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Pausados" }));
    const paused = (await screen.findByText("Julio Pérez")).closest("tr")!;
    expect(within(paused).getByText("Pausado")).toBeTruthy();
    expect(within(paused).getByText("Sin sucursal")).toBeTruthy();
    expect(screen.queryByText("Don Efraín")).toBeNull();
  });

  it("archiva desde la tabla, tras confirmar, con DELETE y desaparece de la lista", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    await waitFor(() => expect(backend.archivedProfessionals).toEqual(["p1"]));
    await waitFor(() => expect(screen.queryByText("Don Efraín")).toBeNull());
  });

  it("recepción (AC8): sin crear ni acciones; la fila abre la ficha de lectura, sin editar ni formularios", async () => {
    signedInBackend({
      me: meFixture({
        role: "receptionist",
        permissions: STAFF_READER_PERMISSIONS,
        branch: centro,
      }),
      branches: [centro],
    });
    servicesBackend({ services: [corte, barba] });
    staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("sl1", 1, "08:00", "12:00")] },
    });
    const { user } = await openProfessionals();

    expect(await screen.findByText("Don Efraín")).toBeTruthy();
    expect(screen.getByText("Solo lectura")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nuevo profesional" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Acciones" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Archivar/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    expect(await within(panel).findByText("Corte clásico")).toBeTruthy();
    expect(within(panel).getByText("Sucursal Centro")).toBeTruthy();
    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });
    // The times carry non-breaking spaces: compare them as they are, not collapsed.
    expect(
      await within(schedule).findByText(rangeName("08:00", "12:00"), {
        normalizer: getDefaultNormalizer({ collapseWhitespace: false }),
      }),
    ).toBeTruthy();
    expect(within(panel).queryByRole("textbox")).toBeNull();
    expect(within(panel).queryByRole("checkbox")).toBeNull();
    expect(within(panel).queryByRole("button", { name: /Guardar|Agregar|Editar/ })).toBeNull();
    expect(document.querySelectorAll("[data-slot=form-description]")).toHaveLength(0);
    expect(within(panel).queryByText(/Todo se guarda en la hora/)).toBeNull();
  });
});

describe("Profesionales: alta por pasos", () => {
  async function fillProfile(user: User) {
    await user.click(await screen.findByRole("button", { name: "Nuevo profesional" }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo profesional" });
    await user.type(within(dialog).getByLabelText("Nombre para mostrar"), "Marlon Ruiz");
    await user.type(within(dialog).getByLabelText("Teléfono (opcional)"), "8888 1234");
    await user.type(within(dialog).getByLabelText("Correo (opcional)"), "marlon@ej.com");
    return dialog;
  }

  it("Perfil crea con teléfono y correo; los demás pasos se omiten hasta Terminar sin más peticiones (AC1)", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    const backend = staffBackend();
    const { user } = await openProfessionals();

    const dialog = await fillProfile(user);
    expect(
      within(footerOf(dialog)).getByText("Paso 1 de 4. Al continuar, el profesional queda creado."),
    ).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Crear y continuar" }));

    await waitFor(() => expect(backend.createdProfessionals).toHaveLength(1));
    expect(backend.createdProfessionals[0]).toEqual({
      display_name: "Marlon Ruiz",
      active: true,
      phone: "8888 1234",
      email: "marlon@ej.com",
    });
    const created = await screen.findByRole("dialog", { name: "Marlon Ruiz" });
    expect(currentStep(created)).toContain("Servicios");
    expect(
      within(footerOf(created)).getByText("Paso 2 de 4. Puede completarlo después."),
    ).toBeTruthy();

    await user.click(within(created).getByRole("button", { name: "Omitir por ahora" }));
    expect(currentStep(created)).toContain("Sucursal y horario");
    await user.click(within(created).getByRole("button", { name: "Omitir por ahora" }));
    expect(currentStep(created)).toContain("Ausencias");
    await user.click(within(created).getByRole("button", { name: "Terminar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(backend.createdProfessionals).toHaveLength(1);
    expect(backend.patchedProfessionals).toHaveLength(0);
    expect(backend.servicePuts).toHaveLength(0);
    expect(backend.assignments).toHaveLength(0);
    expect(backend.schedulePuts).toHaveLength(0);
    expect(backend.createdTimeOffs).toHaveLength(0);
    expect(await screen.findByRole("button", { name: "Ver Marlon Ruiz" })).toBeTruthy();
  });

  it("un 422 en el teléfono deja el paso 1 abierto con el error junto al campo (adversarial)", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({ invalidPhone: true });
    const { user } = await openProfessionals();

    const dialog = await fillProfile(user);
    await user.click(within(dialog).getByRole("button", { name: "Crear y continuar" }));

    const phone = within(dialog).getByLabelText("Teléfono (opcional)");
    await waitFor(() => expect(phone.getAttribute("aria-invalid")).toBe("true"));
    expect(
      within(phone.closest("[data-slot=form-item]")!).getByText("no es un teléfono válido"),
    ).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Nuevo profesional" })).toBe(dialog);
    expect(currentStep(dialog)).toContain("Perfil");
  });

  it("Atrás y Continuar no crean un segundo profesional; un cambio se guarda con PATCH (adversarial)", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend();
    const { user } = await openProfessionals();

    const dialog = await fillProfile(user);
    await user.click(within(dialog).getByRole("button", { name: "Crear y continuar" }));
    const created = await screen.findByRole("dialog", { name: "Marlon Ruiz" });

    await user.click(within(created).getByRole("button", { name: "Atrás" }));
    await user.click(await within(created).findByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(currentStep(created)).toContain("Servicios"));
    expect(backend.createdProfessionals).toHaveLength(1);
    expect(backend.patchedProfessionals).toHaveLength(0);

    await user.click(within(created).getByRole("button", { name: "Atrás" }));
    const name = await within(created).findByLabelText("Nombre para mostrar");
    await user.type(name, " B.");
    await user.click(within(created).getByRole("button", { name: "Guardar y continuar" }));

    await waitFor(() => expect(backend.patchedProfessionals).toHaveLength(1));
    expect(backend.createdProfessionals).toHaveLength(1);
    expect(backend.patchedProfessionals[0]).toEqual({
      id: "p-new-1",
      body: {
        display_name: "Marlon Ruiz B.",
        active: true,
        phone: "8888 1234",
        email: "marlon@ej.com",
      },
    });
  });

  it("en el paso 4, Terminar agrega la ausencia del formulario y cierra", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend();
    const { user } = await openProfessionals();

    const dialog = await fillProfile(user);
    await user.click(within(dialog).getByRole("button", { name: "Crear y continuar" }));
    const created = await screen.findByRole("dialog", { name: "Marlon Ruiz" });
    await user.click(within(created).getByRole("button", { name: "Omitir por ahora" }));

    await user.click(await within(created).findByRole("button", { name: "Sucursal Centro" }));
    await waitFor(() => expect(backend.assignments).toHaveLength(1));
    await within(created).findByRole("group", { name: "Lunes" });
    await user.click(within(created).getByRole("button", { name: "Guardar y continuar" }));
    await waitFor(() => expect(currentStep(created)).toContain("Ausencias"));
    expect(backend.schedulePuts).toHaveLength(0);

    await within(created).findByRole("group", { name: "Desde" });
    // Whole days, the form's default: picking the first day takes the last one along.
    await pickDate(
      user,
      within(within(created).getByRole("group", { name: "Desde" })).getByRole("button", {
        name: "Fecha",
      }),
      "2026-12-01",
    );
    await user.click(within(created).getByRole("button", { name: "Terminar" }));

    await waitFor(() => expect(backend.createdTimeOffs).toHaveLength(1));
    expect(backend.createdTimeOffs[0]).toEqual({
      owner: "p-new-1",
      branchId: ids.branchA,
      body: {
        starts_at: "2026-12-01T06:00:00.000Z",
        ends_at: "2026-12-02T06:00:00.000Z",
        reason: null,
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Profesionales: edición en pestañas", () => {
  it("el gerente de empresa ve las cuatro pestañas y en cada una hay un solo botón en el pie (AC4)", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Perfil", "Servicios", "Sucursal y horario", "Ausencias"]);

    const actions = /guardar|agregar ausencia/i;
    const expectOneAction = (name: string) => {
      expect(within(footerOf(dialog)).getAllByRole("button", { name: actions })).toHaveLength(1);
      expect(within(dialog).getAllByRole("button", { name: actions })).toHaveLength(1);
      expect(within(footerOf(dialog)).getByText(`Se guarda solo la pestaña ${name}.`)).toBeTruthy();
    };

    await within(dialog).findByLabelText("Nombre para mostrar");
    expectOneAction("Perfil");

    await openTab(user, dialog, "Servicios");
    await within(dialog).findByRole("checkbox", { name: "Corte clásico" });
    expectOneAction("Servicios");

    await openTab(user, dialog, "Sucursal y horario");
    await within(dialog).findByRole("group", { name: "Lunes" });
    expectOneAction("Sucursal y horario");

    await openTab(user, dialog, "Ausencias");
    await within(dialog).findByRole("group", { name: "Desde" });
    expect(within(footerOf(dialog)).getByRole("button", { name: "Agregar ausencia" })).toBeTruthy();
    expectOneAction("Ausencias");
  });

  it("Perfil precarga el contacto de la ficha y guarda con PATCH", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      contacts: { p1: { phone: "+50588881234", email: null } },
    });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    const phone = within(dialog).getByLabelText("Teléfono (opcional)");
    await waitFor(() => expect(phone).toHaveProperty("value", "+50588881234"));
    await user.type(within(dialog).getByLabelText("Correo (opcional)"), "efrain@ej.com");
    await user.click(within(dialog).getByRole("switch", { name: "Atiende citas" }));
    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(backend.patchedProfessionals).toHaveLength(1));
    expect(backend.patchedProfessionals[0]).toEqual({
      id: "p1",
      body: {
        display_name: "Don Efraín",
        active: false,
        phone: "+50588881234",
        email: "efrain@ej.com",
      },
    });
  });

  it("mientras carga la ficha, Perfil muestra la carga y no ofrece guardar", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(`${CATALOG}/appointments/professionals/:id`, async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    expect(await within(dialog).findByRole("status")).toBeTruthy();
    expect(within(dialog).queryByLabelText("Nombre para mostrar")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("si la ficha falla, Perfil muestra el error con reintentar y no ofrece guardar", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(`${CATALOG}/appointments/professionals/:id`, () =>
        HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(within(dialog).getByRole("alert")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("si los servicios fallan, la pestaña Servicios muestra el error con reintentar y no ofrece guardar", async () => {
    asCompanyManager();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(`${CATALOG}/appointments/services`, () =>
        HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByLabelText("Nombre para mostrar");
    await openTab(user, dialog, "Servicios");
    expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("Perfil, tras guardar, queda con lo que devolvió el servidor (teléfono E.164, correo en minúsculas)", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain], contacts: { p1: { phone: null, email: null } } });
    server.use(
      http.patch(`${CATALOG}/appointments/professionals/:id`, () =>
        HttpResponse.json({
          data: { ...efrain, phone: "+50588881234", email: "efrain@ej.com" },
        }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    const phone = await within(dialog).findByLabelText("Teléfono (opcional)");
    await user.type(phone, "8888 1234");
    await user.type(within(dialog).getByLabelText("Correo (opcional)"), "Efrain@Ej.com");
    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(phone).toHaveProperty("value", "+50588881234"));
    expect(within(dialog).getByLabelText("Correo (opcional)")).toHaveProperty(
      "value",
      "efrain@ej.com",
    );
  });

  it("sin servicios activos, Servicios lo dice y no ofrece un guardar que no cambia nada", async () => {
    asCompanyManager();
    servicesBackend({ services: [] });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByLabelText("Nombre para mostrar");
    await openTab(user, dialog, "Servicios");
    expect(await within(dialog).findByText(/Todavía no hay servicios activos/)).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("«Solo seleccionados» cuenta solo los servicios de la lista, no los pausados que presta", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte, barba] });
    staffBackend({ professionals: [{ ...efrain, service_ids: ["s1", "s9-pausado"] }] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByLabelText("Nombre para mostrar");
    await openTab(user, dialog, "Servicios");
    expect(
      await within(dialog).findByRole("button", { name: "Solo seleccionados · 1" }),
    ).toBeTruthy();
  });

  it("mientras carga el horario, Sucursal y horario muestra la carga y no ofrece guardar", async () => {
    asBranchManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(
        `${CATALOG}/appointments/branches/:branchId/professionals/:ownerId/schedule`,
        async () => {
          await delay("infinite");
          return HttpResponse.json({});
        },
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByRole("button", { name: "Sucursal Centro" });
    expect(await within(dialog).findByRole("status")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("si el horario falla, Sucursal y horario muestra el error con reintentar y no ofrece guardar", async () => {
    asBranchManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(`${CATALOG}/appointments/branches/:branchId/professionals/:ownerId/schedule`, () =>
        HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("con schedule.manage pero sin schedule.read no hay horario a la vista ni un guardar", async () => {
    asBranchManager(BRANCH_MANAGER.filter((item) => item !== "appointments.schedule.read"));
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByRole("button", { name: "Sucursal Centro" });
    expect(within(dialog).queryByRole("group", { name: "Lunes" })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
  });

  it("si las ausencias fallan, Ausencias muestra el error con reintentar y no ofrece agregar", async () => {
    asBranchManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    server.use(
      http.get(`${CATALOG}/appointments/branches/:branchId/professionals/:ownerId/time_offs`, () =>
        HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Ausencias");
    expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /agregar ausencia/i })).toBeNull();
  });

  it("el gerente de sucursal solo ve Sucursal y horario y Ausencias, sin contacto ni lectura de la ficha", async () => {
    asBranchManager();
    servicesBackend({ services: [corte] });
    const backend = staffBackend({
      professionals: [efrain],
      contacts: { p1: { phone: "+50588881234", email: "efrain@ej.com" } },
    });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Sucursal y horario", "Ausencias"]);
    await within(dialog).findByRole("group", { name: "Lunes" });
    expect(within(dialog).queryByLabelText("Teléfono (opcional)")).toBeNull();
    expect(within(dialog).queryByLabelText("Correo (opcional)")).toBeNull();

    await openTab(user, dialog, "Ausencias");
    await within(dialog).findByRole("group", { name: "Desde" });
    expect(within(dialog).queryByLabelText("Teléfono (opcional)")).toBeNull();
    expect(backend.professionalReads).toHaveLength(0);
    expect(screen.queryByText("+50588881234")).toBeNull();
  });

  it("una pestaña sin nada que guardar no muestra un botón de guardar en el pie", async () => {
    // Assigns branches but cannot edit hours: the branch tab only has the chips, which apply at once.
    asBranchManager(BRANCH_MANAGER.filter((item) => item !== "appointments.schedule.manage"));
    servicesBackend();
    staffBackend({ professionals: [efrain, sandra] });
    const { user } = await openProfessionals();

    let dialog = await openEdit(user, "Don Efraín");
    await within(dialog).findByRole("button", { name: "Sucursal Centro" });
    expect(within(dialog).queryByRole("button", { name: /guardar/i })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    const record = await screen.findByRole("dialog", { name: "Don Efraín" });
    await user.click(within(record).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // With no branch there is nowhere to add an absence.
    dialog = await openEdit(user, "Sandra Gómez");
    await openTab(user, dialog, "Ausencias");
    await within(dialog).findByText(/Asígnelo a una sucursal/);
    expect(within(dialog).queryByRole("button", { name: /guardar|agregar ausencia/i })).toBeNull();
  });

  it("recepción no tiene botón de editar en el detalle (sin pestañas que escribir)", async () => {
    signedInBackend({
      me: meFixture({
        role: "receptionist",
        permissions: STAFF_READER_PERMISSIONS,
        branch: centro,
      }),
      branches: [centro],
    });
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    expect(within(panel).queryByRole("button", { name: "Editar profesional" })).toBeNull();
  });
});

describe("Profesionales: servicios agrupados por categoría (AC5)", () => {
  const CATEGORIES = ["Barbería", "Cabello", "Color", "Spa", "Uñas"];
  const sixty = CATEGORIES.flatMap((category, group) =>
    Array.from({ length: 12 }, (_, index) =>
      service(`c${group + 1}-${index + 1}`, `${category} ${String(index + 1).padStart(2, "0")}`, {
        category,
      }),
    ),
  );
  // Paused: not offered, and it must not count in its group.
  const paused = service("paused-1", "Barbería pausado", { category: "Barbería", active: false });

  async function openServices(user: User) {
    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Servicios");
    await within(dialog).findByRole("group", { name: "Uñas" });
    return dialog;
  }

  it("60 servicios en dos páginas de cursor: 5 grupos con «x de N», seleccionar todos, solo seleccionados y PUT", async () => {
    asCompanyManager();
    const services = servicesBackend({ services: [...sixty, paused], pageSize: 50 });
    const backend = staffBackend({
      professionals: [{ ...efrain, service_ids: ["c1-1"] }],
    });
    const { user } = await openProfessionals();

    const dialog = await openServices(user);
    expect(services.listQueries.some((query) => query.includes("after=50"))).toBe(true);
    const groups = within(dialog).getAllByRole("group");
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual(CATEGORIES);
    expect(within(groups[0]!).getByText("1 de 12")).toBeTruthy();
    for (const group of groups.slice(1)) expect(within(group).getByText("0 de 12")).toBeTruthy();
    expect(within(dialog).queryByRole("checkbox", { name: "Barbería pausado" })).toBeNull();
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(60);
    expect(
      within(dialog).queryByRole("button", { name: /siguiente|anterior|cargar más/i }),
    ).toBeNull();

    const cabello = within(dialog).getByRole("group", { name: "Cabello" });
    await user.click(within(cabello).getByRole("button", { name: "Seleccionar todos" }));
    expect(within(cabello).getByText("12 de 12")).toBeTruthy();
    expect(within(cabello).getByRole("button", { name: "Quitar todos" })).toBeTruthy();

    const onlySelected = within(dialog).getByRole("button", { name: "Solo seleccionados · 13" });
    await user.click(onlySelected);
    expect(onlySelected.getAttribute("aria-pressed")).toBe("true");
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(13);
    expect(
      within(dialog)
        .getAllByRole("group")
        .map((group) => group.getAttribute("aria-label")),
    ).toEqual(["Barbería", "Cabello"]);

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(backend.servicePuts).toHaveLength(1));
    const sent = (backend.servicePuts[0]!.body as { service_ids: string[] }).service_ids;
    expect([...sent].sort()).toEqual(
      ["c1-1", ...Array.from({ length: 12 }, (_, index) => `c2-${index + 1}`)].sort(),
    );
  });

  it("un servicio sin categoría va a «Sin categoría», al final; uno que presta y está pausado no se pierde (adversarial)", async () => {
    asCompanyManager();
    servicesBackend({
      services: [
        service("u1", "Manicure", { category: "Uñas" }),
        service("n1", "Corte libre"),
        service("b1", "Afeitado", { category: "Barbería" }),
        paused,
      ],
    });
    const backend = staffBackend({
      professionals: [{ ...efrain, service_ids: ["paused-1"] }],
    });
    const { user } = await openProfessionals();

    const dialog = await openServices(user);
    expect(
      within(dialog)
        .getAllByRole("group")
        .map((group) => group.getAttribute("aria-label")),
    ).toEqual(["Barbería", "Uñas", "Sin categoría"]);
    const none = within(dialog).getByRole("group", { name: "Sin categoría" });
    expect(within(none).getByRole("checkbox", { name: "Corte libre" })).toBeTruthy();

    await user.click(within(none).getByRole("checkbox", { name: "Corte libre" }));
    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(backend.servicePuts).toHaveLength(1));
    expect(backend.servicePuts[0]!.body).toEqual({ service_ids: ["paused-1", "n1"] });
  });

  it("«Contraer todo» pliega los grupos y la búsqueda filtra por nombre", async () => {
    asCompanyManager();
    servicesBackend({ services: sixty.slice(0, 24) });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Servicios");
    await within(dialog).findByRole("group", { name: "Cabello" });

    await user.click(within(dialog).getByRole("button", { name: "Contraer todo" }));
    expect(within(dialog).queryAllByRole("checkbox")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Expandir todo" }));
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(24);

    await user.type(
      within(dialog).getByRole("searchbox", { name: "Buscar servicio" }),
      "cabello 0",
    );
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(9);
    expect(within(dialog).queryByRole("group", { name: "Barbería" })).toBeNull();
  });
});

describe("Profesionales: sucursal y horario", () => {
  const bothBranches = { ...efrain, branch_ids: [ids.branchA, ids.branchA2] };

  it("si las ausencias de una sucursal fallan, el selector sigue ahí y permite pasar a la otra", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: STAFF_MANAGER_PERMISSIONS,
        branch: norte,
      }),
      branches: [centro, norte],
    });
    servicesBackend();
    staffBackend({ professionals: [bothBranches] });
    server.use(
      http.get(
        `${CATALOG}/appointments/branches/${ids.branchA2}/professionals/:ownerId/time_offs`,
        () => HttpResponse.json(problem(500, "internal"), { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Ausencias");
    expect(await within(dialog).findByRole("button", { name: "Reintentar" })).toBeTruthy();

    const other = within(dialog).getByRole("button", { name: "Sucursal Centro" });
    await user.click(other);

    expect(await within(dialog).findByRole("button", { name: "Agregar ausencia" })).toBeTruthy();
    // The chip that was pressed stays on screen, so the keyboard is not sent back to the start.
    expect(document.activeElement).toBe(other);
  });

  it("una sub-pestaña por sucursal asignada; abre en la del contexto y cambiar con cambios pide confirmar", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: STAFF_MANAGER_PERMISSIONS,
        branch: norte,
      }),
      branches: [centro, norte],
    });
    servicesBackend();
    const backend = staffBackend({
      professionals: [bothBranches],
      schedules: { p1: [scheduleSlot("sl1", 1, "08:00", "12:00")] },
      branchSchedules: {
        [ids.branchA]: [scheduleSlot("bc1", 1, "08:00", "18:00")],
        [ids.branchA2]: [scheduleSlot("bn1", 1, "08:00", "18:00")],
      },
    });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Sucursal y horario");
    const picker = await within(dialog).findByRole("group", { name: "Horario semanal" });
    const chips = within(picker).getAllByRole("button");
    expect(chips.map((chip) => [chip.textContent, chip.getAttribute("aria-pressed")])).toEqual([
      ["Sucursal Centro", "false"],
      ["Sucursal Norte", "true"],
    ]);

    const monday = await within(dialog).findByRole("group", { name: "Lunes" });
    await user.click(within(monday).getByRole("button", { name: "Agregar franja" }));
    await user.click(within(picker).getByRole("button", { name: "Sucursal Centro" }));
    const confirm = await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" });
    await user.click(within(confirm).getByRole("button", { name: "Seguir editando" }));
    expect(
      within(picker).getByRole("button", { name: "Sucursal Norte" }).getAttribute("aria-pressed"),
    ).toBe("true");

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]).toEqual({
      owner: "p1",
      branchId: ids.branchA2,
      body: {
        slots: [
          { weekday: 1, starts_at_local: "08:00", ends_at_local: "12:00" },
          { weekday: 1, starts_at_local: "12:00", ends_at_local: "16:00" },
        ],
      },
    });
  });

  it("mientras se guarda el horario, el botón del pie queda ocupado", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      branchSchedules: { [ids.branchA]: [scheduleSlot("b1", 1, "09:00", "17:00")] },
    });
    let release = () => {};
    server.use(
      http.put(
        `${CATALOG}/appointments/branches/:branchId/professionals/:ownerId/schedule`,
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(HttpResponse.json({ data: [] }));
          }),
      ),
    );
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Sucursal y horario");
    const monday = await within(dialog).findByRole("group", { name: "Lunes" });
    await user.click(within(monday).getByRole("switch", { name: "Atiende el lunes" }));
    const save = within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" });
    await user.click(save);

    await waitFor(() => expect(save.getAttribute("aria-busy")).toBe("true"));
    release();
    await waitFor(() => expect(save.getAttribute("aria-busy")).toBeNull());
  });

  it("los chips de sucursal asignan y quitan al instante, sin diálogo", async () => {
    asCompanyManager(STAFF_MANAGER_PERMISSIONS, [centro, norte]);
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Sucursal y horario");
    const chips = await within(dialog).findByRole("group", { name: "Sucursales donde atiende" });
    await user.click(within(chips).getByRole("button", { name: "Sucursal Norte" }));
    await waitFor(() =>
      expect(backend.assignments).toEqual([{ branchId: ids.branchA2, professionalId: "p1" }]),
    );
    await user.click(within(chips).getByRole("button", { name: "Sucursal Centro" }));
    await waitFor(() =>
      expect(backend.unassignments).toEqual([{ branchId: ids.branchA, professionalId: "p1" }]),
    );
    expect(screen.queryByRole("dialog", { name: /Asignar a/ })).toBeNull();
  });

  it("un 422 por cruce con otra sucursal se muestra en el editor", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("sl1", 1, "08:00", "12:00")] },
      branchSchedules: { [ids.branchA]: [scheduleSlot("b1", 1, "08:00", "18:00")] },
      scheduleOverlap: true,
    });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Sucursal y horario");
    const monday = await within(dialog).findByRole("group", { name: "Lunes" });
    await user.click(within(monday).getByRole("button", { name: "Agregar franja" }));
    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));

    expect(
      await within(dialog).findByText(/Se cruza con el horario en otra sucursal/),
    ).toBeTruthy();
  });

  it("sin professional.assign los chips quedan deshabilitados (gate)", async () => {
    asCompanyManager(
      STAFF_MANAGER_PERMISSIONS.filter((item) => item !== "appointments.professional.assign"),
    );
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Sucursal y horario");
    expect(await within(dialog).findByRole("button", { name: "Sucursal Centro" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});

describe("Profesionales: ausencias", () => {
  const vacation = timeOff(
    "t1",
    { professionalId: "p1" },
    "2026-11-20T15:00:00.000Z",
    "2026-11-21T15:00:00.000Z",
    "Vacaciones",
  );

  it("el pie «Agregar ausencia» la crea en la hora de la sucursal; borrar es inmediato; sin inputs nativos (AC10)", async () => {
    asCompanyManager();
    servicesBackend();
    const tuesdays = [scheduleSlot("sl1", 2, "09:00", "17:00")];
    const backend = staffBackend({
      professionals: [efrain],
      timeOffs: { p1: [vacation] },
      schedules: { p1: tuesdays },
      branchSchedules: { [ids.branchA]: tuesdays },
    });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Don Efraín");
    await openTab(user, dialog, "Ausencias");
    expect(await within(dialog).findByText("Vacaciones")).toBeTruthy();
    expect(
      dialog.querySelectorAll(
        'input[type="date"], input[type="time"], input[type="datetime-local"]',
      ),
    ).toHaveLength(0);

    await fillWallClock(user, dialog, "Desde", "2026-12-01T09:00");
    await fillWallClock(user, dialog, "Hasta", "2026-12-01T12:00");
    await user.type(within(dialog).getByLabelText("Motivo (opcional)"), "Capacitación");
    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Agregar ausencia" }));

    await waitFor(() => expect(backend.createdTimeOffs).toHaveLength(1));
    expect(backend.createdTimeOffs[0]).toEqual({
      owner: "p1",
      branchId: ids.branchA,
      body: {
        starts_at: "2026-12-01T15:00:00.000Z",
        ends_at: "2026-12-01T18:00:00.000Z",
        reason: "Capacitación",
      },
    });
    expect(await within(dialog).findByText("Capacitación")).toBeTruthy();

    await user.click(within(dialog).getAllByRole("button", { name: /^Quitar la ausencia: / })[0]!);
    await waitFor(() => expect(backend.deletedTimeOffs).toEqual([{ owner: "p1", id: "t1" }]));
  });
});

describe("Profesionales: sin sucursales (ausencias pendientes y aviso al asignar)", () => {
  const pending = [
    timeOff(
      "c1",
      { professionalId: "p2" },
      "2026-11-20T15:00:00.000Z",
      "2026-11-21T15:00:00.000Z",
      "Cita médica",
    ),
    timeOff(
      "c2",
      { professionalId: "p2" },
      "2026-12-05T15:00:00.000Z",
      "2026-12-05T20:00:00.000Z",
      null,
    ),
  ];

  it("la pestaña Ausencias lista las pendientes por la ruta de empresa y las borra", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [sandra], companyTimeOffs: { p2: pending } });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Sandra Gómez");
    await openTab(user, dialog, "Ausencias");
    const section = await within(dialog).findByRole("region", { name: "Ausencias pendientes" });
    expect(await within(section).findByText("Cita médica")).toBeTruthy();
    expect(within(section).getByText(/America\/Managua/)).toBeTruthy();

    await user.click(within(section).getAllByRole("button", { name: /^Quitar la ausencia: / })[0]!);
    await waitFor(() =>
      expect(backend.deletedCompanyTimeOffs).toEqual([{ owner: "p2", id: "c1" }]),
    );
  });

  it("asignar con ausencias legibles pide confirmar diciendo cuántas hay; cancelar no asigna", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [sandra], companyTimeOffs: { p2: pending } });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Sandra Gómez");
    await openTab(user, dialog, "Sucursal y horario");
    const box = await within(dialog).findByRole("button", { name: "Sucursal Centro" });
    await waitFor(() => expect(box).toHaveProperty("disabled", false));

    await user.click(box);
    let confirm = await screen.findByRole("dialog", { name: "Asignar a Sucursal Centro" });
    expect(within(confirm).getByText(/2 ausencias registradas/)).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Asignar a Sucursal Centro" })).toBeNull(),
    );
    expect(backend.assignments).toHaveLength(0);

    await user.click(box);
    confirm = await screen.findByRole("dialog", { name: "Asignar a Sucursal Centro" });
    await user.click(within(confirm).getByRole("button", { name: "Asignar" }));
    await waitFor(() =>
      expect(backend.assignments).toEqual([{ branchId: ids.branchA, professionalId: "p2" }]),
    );
  });

  it("el gerente de sucursal asigna con el aviso genérico y no consulta la ruta de empresa", async () => {
    asBranchManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [sandra], companyTimeOffs: { p2: pending } });
    const { user } = await openProfessionals();

    const dialog = await openEdit(user, "Sandra Gómez");
    await user.click(await within(dialog).findByRole("button", { name: "Sucursal Centro" }));
    const confirm = await screen.findByRole("dialog", { name: "Asignar a Sucursal Centro" });
    expect(
      within(confirm).getByText(/Si este profesional tiene ausencias registradas/),
    ).toBeTruthy();
    expect(backend.companyTimeOffReads).toBe(0);
  });
});

describe("Profesionales: detalle compacto", () => {
  const week = [
    ...[1, 2, 3, 4, 5].flatMap((day) => [
      scheduleSlot(`m${day}`, day, "08:00", "12:00"),
      scheduleSlot(`t${day}`, day, "13:00", "18:00"),
    ]),
    scheduleSlot("s6", 6, "08:00", "13:00"),
  ];

  const asReception = () =>
    signedInBackend({
      me: meFixture({
        role: "receptionist",
        permissions: STAFF_READER_PERMISSIONS,
        branch: centro,
      }),
      branches: [centro],
    });

  it("muestra el horario efectivo y, debajo, el declarado con el chip de horas fuera", async () => {
    asReception();
    servicesBackend({ services: [corte] });
    staffBackend({
      professionals: [efrain],
      schedules: { p1: week },
      branchSchedules: {
        [ids.branchA]: [1, 2, 3, 4, 5].flatMap((day) => [
          scheduleSlot(`bm${day}`, day, "09:00", "13:00"),
          scheduleSlot(`bt${day}`, day, "14:00", "18:00"),
        ]),
      },
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });

    const terms = await within(schedule).findAllByRole("term");
    expect(terms.map((term) => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
      [
        "Lun a vie",
        `${formatClock("09:00")} a ${formatClock("12:00")}${formatClock("14:00")} a ${formatClock("18:00")}`,
      ],
      ["Sáb y dom", "No atiende"],
    ]);
    expect(screen.getByText(/^Declarado:/).textContent).toContain(
      `${formatClock("08:00")} – ${formatClock("12:00")}`,
    );
    expect(screen.getByText(/^Declarado:/).textContent).toContain(
      `${formatClock("13:00")} – ${formatClock("18:00")}`,
    );
    expect(within(panel).getByText("Horas fuera de la sucursal")).toBeTruthy();
  });

  it("la recepción ve la ficha con el horario resumido en tres líneas, sin grilla ni scroll", async () => {
    asReception();
    servicesBackend({ services: [corte] });
    staffBackend({
      professionals: [efrain],
      schedules: { p1: week },
      branchSchedules: { [ids.branchA]: week },
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    // The status reads as the card's subtitle, not as a labelled pair.
    expect(
      within(panel)
        .getByText("Activo · Sucursal Centro")
        .closest("[data-slot=catalog-record-subtitle]"),
    ).not.toBeNull();

    const schedule = await within(panel).findByRole("region", { name: "Horario semanal" });
    const terms = await within(schedule).findAllByRole("term");
    expect(terms.map((term) => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
      [
        "Lun a vie",
        `${formatClock("08:00")} a ${formatClock("12:00")}${formatClock("13:00")} a ${formatClock("18:00")}`,
      ],
      ["Sáb", `${formatClock("08:00")} a ${formatClock("13:00")}`],
      ["Dom", "No atiende"],
    ]);
    expect(panel.querySelector(".ec")).toBeNull();
    expect(panel.querySelector("[data-slot=schedule-timeline]")).toBeNull();
    expect(within(schedule).queryByRole("button")).toBeNull();
    expect(within(panel).queryByText(/por semana/)).toBeNull();
  });

  it("la fila queda marcada con aria-current mientras el detalle está abierto y deja de estarlo al cerrar", async () => {
    asReception();
    servicesBackend({ services: [corte] });
    staffBackend({
      professionals: [efrain, professional("p2", "Sandra Gómez", { branch_ids: [ids.branchA] })],
    });
    const { user } = await openProfessionals();

    const row = (await screen.findByRole("button", { name: "Ver Don Efraín" })).closest("tr")!;
    const other = screen.getByRole("button", { name: "Ver Sandra Gómez" }).closest("tr")!;
    expect(row.getAttribute("aria-current")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(other.getAttribute("aria-current")).toBeNull();

    await user.click(within(panel).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(row.getAttribute("aria-current")).toBeNull();
  });

  it("el pie «Editar profesional» solo lo ve quien gestiona", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("dialog", { name: "Don Efraín" });
    expect(within(panel).getByRole("button", { name: "Editar profesional" })).toBeTruthy();
  });
});

describe("Profesionales en el celular (360 px)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("filas con sucursales y servicios, sin tabla; la fila abre el detalle en /professionals/:id", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend({ services: [corte, barba] });
    staffBackend({ professionals: [efrain, { ...sandra, active: false }] });
    const { user, app } = await openProfessionals();

    const list = await screen.findByRole("list", { name: "Profesionales" });
    expect(screen.queryByRole("table")).toBeNull();
    const row = within(list).getByRole("button", { name: "Ver Don Efraín" });
    expect(row.textContent).toContain("Sucursal Centro · 1 servicio");
    expect(within(list).queryByRole("button", { name: "Ver Sandra Gómez" })).toBeNull();

    await user.click(row);
    expect(await screen.findByRole("heading", { level: 1, name: "Don Efraín" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/professionals/p1");
  });

  it("«Editar profesional» abre las pestañas a pantalla completa", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    await user.click(await screen.findByRole("button", { name: "Editar profesional" }));
    const form = await screen.findByRole("dialog", { name: "Don Efraín" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    expect(within(form).getByRole("tablist", { name: "Secciones" })).toBeTruthy();
  });

  it("la pestaña «Sucursal y horario» es la lista por día con la hoja de cada franja", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend({ services: [corte] });
    staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("sl1", 1, "08:00", "12:00")] },
      branchSchedules: { [ids.branchA]: [scheduleSlot("bc1", 1, "08:00", "18:00")] },
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    await user.click(await screen.findByRole("button", { name: "Editar profesional" }));
    const form = await screen.findByRole("dialog", { name: "Don Efraín" });
    await openTab(user, form, "Sucursal y horario");
    const monday = await within(form).findByRole("group", { name: "Lunes" });
    expect(within(monday).queryAllByRole("combobox")).toHaveLength(0);
    await user.click(within(monday).getByRole("button", { name: /^Editar la franja del lunes/ }));
    expect(await screen.findByRole("dialog", { name: "Franja del lunes" })).toBeTruthy();
  });

  it("«Nuevo profesional» es el botón flotante y abre los pasos a pantalla completa", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    const fab = await screen.findByRole("button", { name: "Nuevo profesional" });
    expect(fab.getAttribute("data-slot")).toBe("catalog-fab");
    await user.click(fab);
    const form = await screen.findByRole("dialog", { name: "Nuevo profesional" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    expect(within(form).getByText("Paso 1 de 4")).toBeTruthy();
  });

  it("recepción: detalle con el aviso de solo lectura y sin botón flotante", async () => {
    phoneScreen();
    signedInBackend({
      me: meFixture({
        role: "receptionist",
        permissions: STAFF_READER_PERMISSIONS,
        branch: centro,
      }),
      branches: [centro],
    });
    servicesBackend({ services: [corte] });
    staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    await screen.findByRole("heading", { level: 1, name: "Don Efraín" });
    expect(
      screen.getByText("Solo lectura: quien administra la empresa puede cambiarlo."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar profesional" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo profesional" })).toBeNull();
  });
});

describe("Profesionales: activos, pausados y archivados", () => {
  afterEach(() => vi.restoreAllMocks());

  const julio = professional("p3", "Julio Pérez", { active: false });
  // Archived while paused: restoring brings it back paused.
  const lesbia = professional("p4", "Lesbia Martínez", {
    active: false,
    archived_at: "2026-11-01T10:00:00.000Z",
  });

  it("«Archivados» lista solo los archivados con «Restaurar»; restaurar uno pausado lo deja en «Pausados»", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    const backend = staffBackend({ professionals: [efrain, julio, lesbia] });
    const { user } = await openProfessionals();

    await screen.findByText("Don Efraín");
    expect(screen.queryByText("Lesbia Martínez")).toBeNull();
    expect(backend.listQueries).toContain("archived=false&active=true&limit=100");

    await user.click(screen.getByRole("button", { name: "Archivados" }));
    const row = (await screen.findByText("Lesbia Martínez")).closest("tr")!;
    expect(within(row).getByText("Archivado")).toBeTruthy();
    expect(screen.queryByText("Don Efraín")).toBeNull();
    expect(screen.queryByText("Julio Pérez")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Archivar/ })).toBeNull();
    expect(
      screen.getByText(
        "Los archivados no aparecen en la agenda ni en la reserva en línea. Al restaurar, vuelven con el estado que tenían: activos o pausados.",
      ),
    ).toBeTruthy();

    await user.click(within(row).getByRole("button", { name: "Restaurar Lesbia Martínez" }));
    await waitFor(() => expect(backend.restoredProfessionals).toEqual(["p4"]));
    expect(await screen.findByText("Lesbia Martínez volvió a «Pausados».")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("row", { name: /Lesbia Martínez/ })).toBeNull());

    await user.click(screen.getByRole("button", { name: "Pausados" }));
    expect(await screen.findByRole("row", { name: /Lesbia Martínez/ })).toBeTruthy();
    expect(screen.getByRole("row", { name: /Julio Pérez/ })).toBeTruthy();
  });

  it("si su persona ya está en otro profesional vigente, «Restaurar» lo dice y sigue en «Archivados»", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    const backend = staffBackend({
      professionals: [lesbia],
      restoreRefusal: validationProblem("user_id", "taken", "ya ha sido utilizado"),
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivados" }));
    const row = (await screen.findByText("Lesbia Martínez")).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Restaurar Lesbia Martínez" }));

    expect(
      await screen.findAllByText(
        "Lesbia Martínez no se pudo restaurar: la persona vinculada ya tiene otro profesional vigente en la empresa.",
      ),
    ).toHaveLength(1);
    expect(backend.restoredProfessionals).toEqual([]);
    expect(screen.getByRole("row", { name: /Lesbia Martínez/ })).toBeTruthy();
  });

  it("el detalle de un archivado ofrece «Restaurar» y no «Editar»", async () => {
    asCompanyManager();
    servicesBackend({ services: [corte] });
    const backend = staffBackend({ professionals: [lesbia] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivados" }));
    await user.click(await screen.findByRole("button", { name: "Ver Lesbia Martínez" }));
    const panel = await screen.findByRole("dialog", { name: "Lesbia Martínez" });
    expect(within(panel).queryByRole("button", { name: "Editar profesional" })).toBeNull();
    await user.click(within(panel).getByRole("button", { name: "Restaurar" }));
    await waitFor(() => expect(backend.restoredProfessionals).toEqual(["p4"]));
  });

  it("sin professional.manage no aparece «Archivados» (gate)", async () => {
    asCompanyManager(STAFF_READER_PERMISSIONS);
    servicesBackend();
    staffBackend({ professionals: [efrain] });
    await openProfessionals();

    expect(await screen.findByRole("button", { name: "Pausados" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Activos" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Archivados" })).toBeNull();
  });

  it("en el celular los filtros van en la lista", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain, julio] });
    const { user } = await openProfessionals();

    const list = await screen.findByRole("list", { name: "Profesionales" });
    const filters = screen.getByRole("group", { name: "Estado de los profesionales" });
    expect(filters.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(within(filters).getByRole("button", { name: "Pausados" }));
    expect(await screen.findByRole("button", { name: "Ver Julio Pérez" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver Don Efraín" })).toBeNull();
  });
});

describe("Profesionales: archivar con confirmación y citas por delante", () => {
  afterEach(() => vi.restoreAllMocks());

  const ramiro = professional("p2", "Ramiro Salinas", { branch_ids: [ids.branchA2] });
  // 10:30 p. m. of December 23 in Managua (UTC−6), already the 24th in UTC.
  const ahead = {
    upcoming_count: 4,
    next_starts_at: "2026-12-24T04:30:00Z",
    next_branch_id: ids.branchA2,
  };

  it("«Archivar» no llama a la API hasta confirmar y «Cancelar» no archiva", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    expect(dialog.getAttribute("data-slot")).toBe("action-dialog");
    expect(
      within(dialog).getByText("Deja de aparecer en la agenda y en la reserva en línea."),
    ).toBeTruthy();
    expect(within(dialog).getByText("Puede restaurarlo desde «Archivados».")).toBeTruthy();
    expect(backend.archivedProfessionals).toEqual([]);
    expect(backend.blockedArchives).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(backend.archivedProfessionals).toEqual([]);
    expect(screen.getByRole("row", { name: /Don Efraín/ })).toBeTruthy();
  });

  it("confirmar archiva y el aviso trae «Deshacer», que lo restaura y lo devuelve a «Activos»", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));

    await waitFor(() => expect(backend.archivedProfessionals).toEqual(["p1"]));
    const undo = await toastAction("Don Efraín se archivó.", "Deshacer");
    await waitFor(() => expect(screen.queryByRole("row", { name: /Don Efraín/ })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(undo);
    await waitFor(() => expect(backend.restoredProfessionals).toEqual(["p1"]));
    expect(await screen.findByRole("row", { name: /Don Efraín/ })).toBeTruthy();
  });

  it("«Deshacer» restaura en la empresa donde se archivó aunque el contexto ya esté en otra", async () => {
    signedInBackend({
      companies: [
        company(ids.companyA, "Barbería El Güegüense"),
        company(ids.companyA2, "Barbería Altamira"),
      ],
      me: (query) =>
        query.get("company_id") === ids.companyA2
          ? meFixture({
              role: "company_manager",
              permissions: STAFF_MANAGER_PERMISSIONS,
              company: company(ids.companyA2, "Barbería Altamira"),
              branch: null,
            })
          : meFixture({
              role: "company_manager",
              permissions: STAFF_MANAGER_PERMISSIONS,
              branch: null,
            }),
    });
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const otherCompany = `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA2}`;
    const strayRestores: string[] = [];
    server.use(
      http.get(`${otherCompany}/*`, () =>
        HttpResponse.json({ data: [], page: { has_more: false, next_cursor: null } }),
      ),
      http.post(`${otherCompany}/appointments/professionals/:id/restore`, ({ params }) => {
        strayRestores.push(String(params.id));
        return HttpResponse.json(problem(404, "resource.not_found"), { status: 404 });
      }),
    );
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    const archivedBefore = screen.queryAllByText("Don Efraín se archivó.").length;
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    const undo = await newToastAction("Don Efraín se archivó.", "Deshacer", archivedBefore);

    await user.click(screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Barbería Altamira" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).textContent,
      ).toContain("Barbería Altamira"),
    );
    // Notices outlive a test (Sonner keeps them in module state): count the ones already on screen.
    const restoredBefore = screen.queryAllByText("Don Efraín volvió a «Activos».").length;
    await user.click(undo);

    await waitFor(() => expect(backend.restoredProfessionals).toEqual(["p1"]));
    expect(strayRestores).toEqual([]);
    await waitFor(() =>
      expect(screen.queryAllByText("Don Efraín volvió a «Activos».")).toHaveLength(
        restoredBefore + 1,
      ),
    );
  });

  it("si «Deshacer» falla, avisa una vez y el profesional sigue en «Archivados»", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain], restoreFails: true });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    await user.click(await toastAction("Don Efraín se archivó.", "Deshacer"));

    expect(
      await screen.findAllByText("Ocurrió un problema. Intente de nuevo en unos minutos."),
    ).toHaveLength(1);
    expect(backend.restoredProfessionals).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Archivados" }));
    expect(await screen.findByRole("row", { name: /Don Efraín/ })).toBeTruthy();
  });

  it("si «Deshacer» choca con otro profesional vigente de su persona, lo dice y sigue en «Archivados»", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      restoreRefusal: validationProblem("user_id", "taken", "ya ha sido utilizado"),
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    await user.click(await toastAction("Don Efraín se archivó.", "Deshacer"));

    expect(
      await screen.findAllByText(
        "Don Efraín no se pudo restaurar: la persona vinculada ya tiene otro profesional vigente en la empresa.",
      ),
    ).toHaveLength(1);
    expect(backend.restoredProfessionals).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Archivados" }));
    expect(await screen.findByRole("row", { name: /Don Efraín/ })).toBeTruthy();
  });

  it("un archivar rechazado por validación lo dice con el motivo y no cierra en silencio", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      archiveRefusal: validationProblem("phone_e164", "invalid", "no es un número válido"),
    });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Don Efraín" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));

    expect(
      await screen.findAllByText("Don Efraín no se pudo archivar: no es un número válido"),
    ).toHaveLength(1);
    expect(screen.getByRole("row", { name: /Don Efraín/ })).toBeTruthy();
  });

  it("uno ya pausado con citas por delante no ofrece «Pausar ahora»: dice que ya está pausado y ofrece la agenda", async () => {
    asCompanyManager();
    servicesBackend();
    const julio = professional("p3", "Julio Pérez", { active: false });
    const backend = staffBackend({ professionals: [julio], upcoming: { p3: ahead } });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Pausados" }));
    await user.click(await screen.findByRole("button", { name: "Archivar Julio Pérez" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Julio Pérez?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));

    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Julio Pérez",
    });
    expect(within(blocked).queryByRole("button", { name: "Pausar ahora" })).toBeNull();
    expect(
      within(blocked).getByRole("button", { name: "Ver sus citas en la agenda" }),
    ).toBeTruthy();
    expect(blocked.textContent).toContain(
      "Ya está pausado: no recibe citas nuevas y sus citas actuales siguen en pie.",
    );
    expect(blocked.textContent).not.toContain("pausarlo evita citas nuevas");
    expect(backend.patchedProfessionals).toEqual([]);
  });

  it("con 4 citas por delante el diálogo pasa a bloqueado; «Pausar ahora» lo pausa y su «Deshacer» lo reactiva", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain, ramiro], upcoming: { p2: ahead } });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Ramiro Salinas" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Ramiro Salinas?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));

    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Ramiro Salinas",
    });
    expect(blocked.textContent).toContain("4 citas");
    expect(backend.blockedArchives).toEqual(["p2"]);
    expect(backend.archivedProfessionals).toEqual([]);
    expect(within(blocked).queryByRole("button", { name: "Archivar profesional" })).toBeNull();

    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));
    await waitFor(() =>
      expect(backend.patchedProfessionals).toEqual([{ id: "p2", body: { active: false } }]),
    );
    const undo = await toastAction("Ramiro Salinas quedó pausado.", "Deshacer");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(screen.queryByRole("row", { name: /Ramiro Salinas/ })).toBeNull());
    await user.click(screen.getByRole("button", { name: "Pausados" }));
    expect(await screen.findByRole("row", { name: /Ramiro Salinas/ })).toBeTruthy();

    await user.click(undo);
    await waitFor(() =>
      expect(backend.patchedProfessionals).toEqual([
        { id: "p2", body: { active: false } },
        { id: "p2", body: { active: true } },
      ]),
    );
  });

  it("«Deshacer» de una pausa reactiva en la empresa donde se pausó aunque el contexto ya esté en otra", async () => {
    signedInBackend({
      companies: [
        company(ids.companyA, "Barbería El Güegüense"),
        company(ids.companyA2, "Barbería Altamira"),
      ],
      me: (query) =>
        query.get("company_id") === ids.companyA2
          ? meFixture({
              role: "company_manager",
              permissions: STAFF_MANAGER_PERMISSIONS,
              company: company(ids.companyA2, "Barbería Altamira"),
              branch: null,
            })
          : meFixture({
              role: "company_manager",
              permissions: STAFF_MANAGER_PERMISSIONS,
              branch: null,
            }),
    });
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain, ramiro], upcoming: { p2: ahead } });
    const otherCompany = `${API}/api/v1/organizations/${ids.orgA}/companies/${ids.companyA2}`;
    const strayPatches: string[] = [];
    server.use(
      http.get(`${otherCompany}/*`, () =>
        HttpResponse.json({ data: [], page: { has_more: false, next_cursor: null } }),
      ),
      http.patch(`${otherCompany}/appointments/professionals/:id`, ({ params }) => {
        strayPatches.push(String(params.id));
        return HttpResponse.json(problem(404, "resource.not_found"), { status: 404 });
      }),
    );
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Ramiro Salinas" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Ramiro Salinas?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Ramiro Salinas",
    });
    const pausedBefore = screen.queryAllByText("Ramiro Salinas quedó pausado.").length;
    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));
    const undo = await newToastAction("Ramiro Salinas quedó pausado.", "Deshacer", pausedBefore);

    await user.click(screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Barbería Altamira" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Cambiar el contexto de trabajo/ }).textContent,
      ).toContain("Barbería Altamira"),
    );
    const resumedBefore = screen.queryAllByText("Ramiro Salinas volvió a «Activos».").length;
    await user.click(undo);

    await waitFor(() =>
      expect(backend.patchedProfessionals).toEqual([
        { id: "p2", body: { active: false } },
        { id: "p2", body: { active: true } },
      ]),
    );
    expect(strayPatches).toEqual([]);
    await waitFor(() =>
      expect(screen.queryAllByText("Ramiro Salinas volvió a «Activos».")).toHaveLength(
        resumedBefore + 1,
      ),
    );
  });

  it("«Ver sus citas en la agenda» cambia a la sucursal de la próxima cita y abre su día en la hora de esa sucursal", async () => {
    const meBranches: (string | null)[] = [];
    signedInBackend({
      me: (query) => {
        meBranches.push(query.get("branch_id"));
        return meFixture({
          role: "company_manager",
          permissions: STAFF_MANAGER_PERMISSIONS,
          branch: query.get("branch_id") === ids.branchA2 ? norte : null,
        });
      },
      branches: [centro, norte],
    });
    servicesBackend();
    staffBackend({ professionals: [ramiro], upcoming: { p2: ahead } });
    const { user, app } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Ramiro Salinas" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Ramiro Salinas?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Ramiro Salinas",
    });
    await user.click(within(blocked).getByRole("button", { name: "Ver sus citas en la agenda" }));

    await waitFor(() => expect(app.router.state.location.pathname).toBe("/agenda"));
    expect(app.router.state.location.search).toBe("?date=2026-12-23");
    await waitFor(() => expect(meBranches).toContain(ids.branchA2));
  });

  it("si la sucursal de la próxima cita no está a la vista, abre la agenda en el contexto actual", async () => {
    const meBranches: (string | null)[] = [];
    signedInBackend({
      me: (query) => {
        meBranches.push(query.get("branch_id"));
        return meFixture({
          role: "company_manager",
          permissions: STAFF_MANAGER_PERMISSIONS,
          branch: centro,
        });
      },
      branches: [centro],
    });
    servicesBackend();
    staffBackend({ professionals: [ramiro], upcoming: { p2: ahead } });
    const { user, app } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Archivar Ramiro Salinas" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Archivar a Ramiro Salinas?" });
    await user.click(within(dialog).getByRole("button", { name: "Archivar profesional" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Ramiro Salinas",
    });
    await user.click(within(blocked).getByRole("button", { name: "Ver sus citas en la agenda" }));

    await waitFor(() => expect(app.router.state.location.pathname).toBe("/agenda"));
    expect(app.router.state.location.search).toBe("?date=2026-12-23");
    expect(meBranches).not.toContain(ids.branchA2);
  });

  it("en el celular «Archivar» está en el pie del detalle y abre la hoja inferior, no el diálogo", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ professionals: [efrain] });
    const { user, app } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    await screen.findByRole("heading", { level: 1, name: "Don Efraín" });
    expect(screen.getByRole("button", { name: "Editar profesional" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Archivar" }));

    const sheet = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    expect(sheet.getAttribute("data-slot")).toBe("action-sheet");
    await user.click(within(sheet).getByRole("button", { name: "Archivar profesional" }));
    await waitFor(() => expect(backend.archivedProfessionals).toEqual(["p1"]));
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/professionals"));
  });
});

describe("Profesionales: el detalle sigue al registro entre filtros", () => {
  afterEach(() => vi.restoreAllMocks());

  it("un enlace a un profesional pausado abre su detalle y la lista pasa a «Pausados»", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({ professionals: [efrain, professional("p3", "Julio Pérez", { active: false })] });
    await renderApp({ route: "/professionals/p3" });

    expect(await screen.findByRole("dialog", { name: "Julio Pérez" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Pausados", hidden: true }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("en el celular, «Pausar ahora» desde el detalle deja el detalle abierto, ya pausado", async () => {
    phoneScreen();
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      upcoming: {
        p1: {
          upcoming_count: 2,
          next_starts_at: "2026-12-24T04:30:00Z",
          next_branch_id: ids.branchA,
        },
      },
    });
    const { user, app } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    await user.click(await screen.findByRole("button", { name: "Archivar" }));
    const sheet = await screen.findByRole("alertdialog", { name: "¿Archivar a Don Efraín?" });
    await user.click(within(sheet).getByRole("button", { name: "Archivar profesional" }));
    const blocked = await screen.findByRole("alertdialog", {
      name: "Todavía no se puede archivar a Don Efraín",
    });
    expect(blocked.getAttribute("data-slot")).toBe("action-sheet");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(blocked).getByRole("heading", { name: "Todavía no se puede archivar a Don Efraín" }),
      ),
    );
    await user.click(within(blocked).getByRole("button", { name: "Pausar ahora" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await screen.findByRole("heading", { level: 1, name: "Don Efraín" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/professionals/p1");
    await waitFor(() => expect(screen.getByText(/^Pausado/)).toBeTruthy());
  });
});
