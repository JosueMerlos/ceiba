import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { servicesBackend } from "../../../test/catalog-backend";
import { branch, ids, meFixture, professional, scheduleSlot } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { signedInBackend } from "../../../test/server";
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
