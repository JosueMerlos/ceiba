import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { servicesBackend } from "../../../test/catalog-backend";
import { branch, ids, meFixture, professional, scheduleSlot } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { server, signedInBackend } from "../../../test/server";
import { STAFF_MANAGER_PERMISSIONS, staffBackend } from "../../../test/staff-backend";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");

// The branch's own hours: Monday to Friday mornings and afternoons, Saturday morning.
const BRANCH_WEEK = [
  ...[1, 2, 3, 4, 5].flatMap((weekday) => [
    scheduleSlot(`m${weekday}`, weekday, "08:00", "12:00"),
    scheduleSlot(`t${weekday}`, weekday, "13:00", "18:00"),
  ]),
  scheduleSlot("s6", 6, "08:00", "13:00"),
];
const BRANCH_PAYLOAD = {
  slots: BRANCH_WEEK.map(({ weekday, starts_at_local, ends_at_local }) => ({
    weekday,
    starts_at_local,
    ends_at_local,
  })),
};

const efrain = professional("p1", "Don Efraín", { branch_ids: [ids.branchA] });

const asCompanyManager = (permissions = STAFF_MANAGER_PERMISSIONS) =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions, branch: null }),
    branches: [centro],
  });

const footerOf = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;

async function openProfessionals() {
  const view = await renderApp({ route: "/professionals" });
  await screen.findByRole("heading", { level: 1, name: "Profesionales" });
  return view;
}

type User = Awaited<ReturnType<typeof openProfessionals>>["user"];

async function openEditSchedule(user: User) {
  await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
  const panel = await screen.findByRole("complementary", { name: "Don Efraín" });
  await user.click(within(panel).getByRole("button", { name: "Editar profesional" }));
  const dialog = await screen.findByRole("dialog", { name: "Don Efraín" });
  const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
  await user.click(within(tabs).getByRole("tab", { name: "Sucursal y horario" }));
  await within(dialog).findByRole("group", { name: "Lunes" });
  return dialog;
}

describe("Sucursal y horario: «Usar horario de la sucursal»", () => {
  it("en el alta, sin franjas propias, copia el horario de la sucursal y «Guardar y continuar» lo envía tal cual (AC13)", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({ branchSchedules: { [ids.branchA]: BRANCH_WEEK } });
    const { user } = await openProfessionals();

    await user.click(await screen.findByRole("button", { name: "Nuevo profesional" }));
    const first = await screen.findByRole("dialog", { name: "Nuevo profesional" });
    await user.type(within(first).getByLabelText("Nombre para mostrar"), "Marlon Ruiz");
    await user.click(within(first).getByRole("button", { name: "Crear y continuar" }));
    const dialog = await screen.findByRole("dialog", { name: "Marlon Ruiz" });
    await user.click(within(dialog).getByRole("button", { name: "Omitir por ahora" }));

    await user.click(await within(dialog).findByRole("button", { name: "Sucursal Centro" }));
    await waitFor(() => expect(backend.assignments).toHaveLength(1));
    await within(dialog).findByRole("group", { name: "Lunes" });
    await user.click(within(dialog).getByRole("button", { name: "Usar horario de la sucursal" }));

    await within(within(dialog).getByRole("group", { name: "Sábado" })).findByRole("combobox", {
      name: "Sábado: desde",
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(backend.schedulePuts).toHaveLength(0);

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar y continuar" }));

    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]).toEqual({
      owner: "p-new-1",
      branchId: ids.branchA,
      body: BRANCH_PAYLOAD,
    });
    expect(backend.branchScheduleReads).toEqual([ids.branchA]);
  });

  it("con franjas propias pide confirmar el reemplazo antes de copiar; el pie guarda lo copiado", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("own", 0, "10:00", "12:00")] },
      branchSchedules: { [ids.branchA]: BRANCH_WEEK },
    });
    const { user } = await openProfessionals();

    const dialog = await openEditSchedule(user);
    await user.click(within(dialog).getByRole("button", { name: "Usar horario de la sucursal" }));
    const confirm = await screen.findByRole("alertdialog", {
      name: "¿Usar el horario de la sucursal?",
    });
    await user.click(within(confirm).getByRole("button", { name: "Reemplazar" }));
    await within(within(dialog).getByRole("group", { name: "Domingo" })).findByText("No atiende");

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]).toEqual({
      owner: "p1",
      branchId: ids.branchA,
      body: BRANCH_PAYLOAD,
    });
  });

  it("al abrir la pestaña lee el horario de la sucursal una sola vez y limita las horas a él", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("own", 1, "07:00", "12:00")] },
      branchSchedules: { [ids.branchA]: BRANCH_WEEK },
    });
    const { user } = await openProfessionals();

    const dialog = await openEditSchedule(user);
    const monday = await within(dialog).findByRole("group", { name: "Lunes" });
    expect(backend.branchScheduleReads).toEqual([ids.branchA]);
    expect(
      within(monday).getByText(/^Fuera del horario de la sucursal \(abre 8:00 a\. m\.\)$/),
    ).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Usar horario de la sucursal" }));
    const confirm = await screen.findByRole("alertdialog", {
      name: "¿Usar el horario de la sucursal?",
    });
    await user.click(within(confirm).getByRole("button", { name: "Reemplazar" }));
    expect(backend.branchScheduleReads).toEqual([ids.branchA]);
  });

  it("sin permiso de editar el horario del profesional no se ofrece copiar ni se lee el de la sucursal", async () => {
    asCompanyManager(
      STAFF_MANAGER_PERMISSIONS.filter((item) => item !== "appointments.schedule.manage"),
    );
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("own", 1, "09:00", "13:00")] },
      branchSchedules: { [ids.branchA]: BRANCH_WEEK },
    });
    const { app, user } = await openProfessionals();

    // The read-only detail card reads the branch's week to show the effective hours. With that answer marked stale
    // (the card, already mounted, does not ask again), any use of it by the dialog would be a new read.
    await user.click(await screen.findByRole("button", { name: "Ver Don Efraín" }));
    const panel = await screen.findByRole("complementary", { name: "Don Efraín" });
    await within(panel).findByRole("region", { name: "Horario semanal" });
    await waitFor(() => expect(backend.branchScheduleReads).toEqual([ids.branchA]));
    await app.queryClient.invalidateQueries({
      queryKey: ["catalog", "branch-schedule"],
      refetchType: "none",
    });
    backend.branchScheduleReads.length = 0;

    await user.click(within(panel).getByRole("button", { name: "Editar profesional" }));
    const dialog = await screen.findByRole("dialog", { name: "Don Efraín" });
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    await user.click(within(tabs).getByRole("tab", { name: "Sucursal y horario" }));
    await within(dialog).findByRole("group", { name: "Lunes" });

    expect(
      within(dialog).queryByRole("button", { name: "Usar horario de la sucursal" }),
    ).toBeNull();
    expect(within(dialog).queryByRole("switch")).toBeNull();
    expect(backend.branchScheduleReads).toEqual([]);
  });
});

describe("Sucursal y horario: horario efectivo", () => {
  // The branch opens 9–1 and 2–6 on weekdays; Don Efraín declares 8–12 and 1–5 on Monday and Saturday morning.
  const branchWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
    scheduleSlot(`b${weekday}m`, weekday, "09:00", "13:00"),
    scheduleSlot(`b${weekday}t`, weekday, "14:00", "18:00"),
  ]);
  const efrainWeek = [
    scheduleSlot("em", 1, "08:00", "12:00"),
    scheduleSlot("et", 1, "13:00", "17:00"),
    scheduleSlot("es", 6, "08:00", "12:00"),
  ];
  const times = (group: HTMLElement) =>
    within(group)
      .queryAllByRole("combobox")
      .map((field) => (field as HTMLInputElement).value);

  it("«Ajustar el lunes» recorta solo el lunes, no envía nada y marca «Cambios sin guardar»; «Deshacer» lo devuelve", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      schedules: { p1: efrainWeek },
      branchSchedules: { [ids.branchA]: branchWeek },
    });
    const { user } = await openProfessionals();
    const dialog = await openEditSchedule(user);
    const monday = () => within(dialog).getByRole("group", { name: "Lunes" });
    await within(monday()).findAllByText(/^Fuera del horario de la sucursal/);
    const saturday = times(within(dialog).getByRole("group", { name: "Sábado" }));
    expect(within(footerOf(dialog)).queryByText("Cambios sin guardar")).toBeNull();

    await user.click(
      within(monday()).getByRole("button", { name: "Ajustar el lunes al horario de la sucursal" }),
    );

    expect(times(monday())).toHaveLength(4);
    expect(within(monday()).queryByText(/^Fuera del horario de la sucursal/)).toBeNull();
    expect(times(within(dialog).getByRole("group", { name: "Sábado" }))).toEqual(saturday);
    expect(within(footerOf(dialog)).getByText("Cambios sin guardar")).toBeTruthy();
    expect(backend.schedulePuts).toEqual([]);

    await user.click(within(monday()).getByRole("button", { name: "Deshacer el lunes" }));
    expect(within(monday()).getAllByText(/^Fuera del horario de la sucursal/)).not.toHaveLength(0);
    expect(
      within(monday())
        .getAllByRole("combobox", { name: "Lunes: desde" })[0]!
        .getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("si la sucursal responde 500, lo dice, las horas no se limitan y guardar funciona", async () => {
    asCompanyManager();
    servicesBackend();
    const backend = staffBackend({
      professionals: [efrain],
      schedules: { p1: [scheduleSlot("own", 1, "07:30", "12:00")] },
      branchSchedules: { [ids.branchA]: branchWeek },
    });
    server.use(
      http.get("*/branches/:branchId/schedule", () =>
        HttpResponse.json({ status: 500, title: "Error" }, { status: 500 }),
      ),
    );
    const { user } = await openProfessionals();
    const dialog = await openEditSchedule(user);

    expect(
      await within(dialog).findByText(
        "No se pudo leer el horario de la sucursal; las horas no se limitan.",
      ),
    ).toBeTruthy();
    const start = within(dialog).getAllByRole("combobox", { name: "Lunes: desde" })[0]!;
    fireEvent.keyDown(start, { key: "ArrowDown" });
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options[0]?.replace(/\s+/g, " ")).toBe("12:00 a. m.");
    expect(options.at(-1)?.replace(/\s+/g, " ")).toBe("11:45 p. m.");
    fireEvent.keyDown(start, { key: "Escape" });
    expect(within(dialog).queryByText(/^Fuera del horario de la sucursal/)).toBeNull();

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
  });

  it("un 422 del servidor por una franja fuera de la sucursal se muestra en el día de esa franja", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      schedules: {
        p1: [scheduleSlot("mon", 1, "09:00", "12:00"), scheduleSlot("tue", 2, "07:30", "12:00")],
      },
      branchSchedules: { [ids.branchA]: branchWeek },
    });
    server.use(
      http.get("*/branches/:branchId/schedule", () =>
        HttpResponse.json({ status: 500, title: "Error" }, { status: 500 }),
      ),
      http.put("*/branches/:branchId/professionals/:id/schedule", async ({ request }) => {
        const { slots } = (await request.json()) as { slots: { weekday: number }[] };
        const index = slots.findIndex((slot) => slot.weekday === 2);
        return HttpResponse.json(
          {
            type: "urn:ceiba:error:appointments.schedule_outside_branch_hours",
            title: "El horario no cabe en el de la sucursal",
            status: 422,
            code: "appointments.schedule_outside_branch_hours",
            errors: [
              {
                field: `slots[${index}]`,
                code: "outside_branch_hours",
                message: "el martes de 07:30 a 12:00 queda fuera del horario de la sucursal",
              },
            ],
          },
          { status: 422, headers: { "Content-Type": "application/problem+json" } },
        );
      }),
    );
    const { user } = await openProfessionals();
    const dialog = await openEditSchedule(user);

    await user.click(within(footerOf(dialog)).getByRole("button", { name: "Guardar cambios" }));

    const tuesday = within(dialog).getByRole("group", { name: "Martes" });
    expect(
      await within(tuesday).findByText(
        /el martes de 07:30 a 12:00 queda fuera del horario de la sucursal/,
      ),
    ).toBeTruthy();
    expect(
      within(within(dialog).getByRole("group", { name: "Lunes" })).queryByText(/queda fuera/),
    ).toBeNull();
    expect(within(dialog).getAllByText(/queda fuera del horario de la sucursal/)).toHaveLength(1);
  });

  it("si una nueva lectura de la sucursal falla con el modal abierto, conserva los límites que ya tenía", async () => {
    asCompanyManager();
    servicesBackend();
    staffBackend({
      professionals: [efrain],
      schedules: { p1: efrainWeek },
      branchSchedules: { [ids.branchA]: branchWeek },
    });
    const { app, user } = await openProfessionals();
    const dialog = await openEditSchedule(user);
    const monday = within(dialog).getByRole("group", { name: "Lunes" });
    await within(monday).findAllByText(/^Fuera del horario de la sucursal/);

    server.use(
      http.get("*/branches/:branchId/schedule", () =>
        HttpResponse.json({ status: 500, title: "Error" }, { status: 500 }),
      ),
    );
    await act(() => app.queryClient.refetchQueries({ queryKey: ["catalog", "branch-schedule"] }));
    await waitFor(() =>
      expect(
        app.queryClient.getQueryCache().findAll({ queryKey: ["catalog", "branch-schedule"] })[0]
          ?.state.status,
      ).toBe("error"),
    );
    await act(() => new Promise<void>((resolve) => setTimeout(resolve)));

    expect(
      within(dialog).queryByText(
        "No se pudo leer el horario de la sucursal; las horas no se limitan.",
      ),
    ).toBeNull();
    expect(within(monday).getAllByText(/^Fuera del horario de la sucursal/)).not.toHaveLength(0);
  });
});
