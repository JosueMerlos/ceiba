import { ApiError } from "@ceiba/api-client";
import { formatClock, formatPlainDate } from "@ceiba/i18n";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fillWallClock, pickDate } from "../../../test/date-time-fields";
import { renderWithI18n } from "../../../test/render-with-i18n";
import { TimeOffForm, type TimeOffFormProps } from "./time-off-form";

/** The form always lives in a modal whose footer submits it: the harness draws that footer button. */
const inModal = (form: ReactElement) => (
  <>
    {form}
    <button type="submit" form="time-off">
      Agregar ausencia
    </button>
  </>
);

/** Monday to Friday, 9–12 and 2–5; closed at the weekend. */
const officeHours: TimeOffFormProps["hours"] = {
  status: "ready",
  rangesOn: (day) =>
    [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())
      ? []
      : [
          [540, 720],
          [840, 1020],
        ],
};

async function renderForm(timeZone = "America/Managua", props: Partial<TimeOffFormProps> = {}) {
  const onSubmit = props.onSubmit ?? vi.fn().mockResolvedValue(undefined);
  const view = await renderWithI18n(
    inModal(
      <TimeOffForm
        timeZone={timeZone}
        ownerKind="professional"
        hours={{ status: "unknown" }}
        initialDay={null}
        formId="time-off"
        {...props}
        onSubmit={onSubmit}
      />,
    ),
  );
  return { onSubmit: onSubmit as ReturnType<typeof vi.fn>, ...view };
}

const add = (user: UserEvent) =>
  user.click(screen.getByRole("button", { name: "Agregar ausencia" }));
const wholeDay = () => screen.getByRole("switch", { name: "Todo el día" });
const day = (legend: string) =>
  within(screen.getByRole("group", { name: legend })).getByRole("button", { name: "Fecha" });
const clock = (legend: string) =>
  within(screen.getByRole("group", { name: legend })).getByRole("combobox", { name: "Hora" });

const fill = (user: UserEvent, legend: string, value: string) =>
  fillWallClock(user, document.body, legend, value);

describe("TimeOffForm", () => {
  it("el error del intento anterior desaparece al corregir la hora", async () => {
    const { user } = await renderForm();

    await fill(user, "Desde", "2026-11-20T09:00");
    await fill(user, "Hasta", "2026-11-20T08:00");
    await add(user);
    await screen.findByText("El fin debe ser posterior al inicio.");

    await fill(user, "Hasta", "2026-11-20T17:00");

    await waitFor(() =>
      expect(screen.queryByText("El fin debe ser posterior al inicio.")).toBeNull(),
    );
  });

  it("tras agregar, las fechas quedan vacías: una segunda pulsación no registra hoy", async () => {
    const { user, onSubmit } = await renderForm("America/Managua", { initialDay: "2026-11-20" });

    await add(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    await add(user);

    expect(await screen.findByText("Escriba cuándo empieza.")).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("pasar por un día cerrado conserva las horas elegidas", async () => {
    const { user } = await renderForm("America/Managua", {
      hours: officeHours,
      initialDay: "2026-11-20",
    });
    await user.click(wholeDay());
    await fill(user, "Desde", "2026-11-20T10:00");
    await fill(user, "Hasta", "2026-11-20T11:00");

    // 22 November 2026 is a Sunday.
    await pickDate(user, day("Desde"), "2026-11-22");
    await pickDate(user, day("Desde"), "2026-11-20");
    await pickDate(user, day("Hasta"), "2026-11-20");

    expect((clock("Desde") as HTMLInputElement).value).toMatch(/10:00/);
    expect((clock("Hasta") as HTMLInputElement).value).toMatch(/11:00/);
  });

  it("apagar y volver a encender «Todo el día» no deja cambios sin guardar", async () => {
    const onDirtyChange = vi.fn();
    const { user } = await renderForm("America/Managua", {
      hours: officeHours,
      initialDay: "2026-11-20",
      onDirtyChange,
    });

    await user.click(wholeDay());
    await user.click(wholeDay());

    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it("convierte la hora local de la sucursal a UTC antes de enviar", async () => {
    const { user, onSubmit } = await renderForm("America/Managua");

    await fill(user, "Desde", "2026-11-20T09:00");
    await fill(user, "Hasta", "2026-11-20T17:30");
    await user.type(screen.getByLabelText("Motivo (opcional)"), "Trámite personal");
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({
      starts_at: "2026-11-20T15:00:00.000Z",
      ends_at: "2026-11-20T23:30:00.000Z",
      reason: "Trámite personal",
    });
  });

  it("la zona de la sucursal manda: la misma hora local en Bogotá da otro instante UTC", async () => {
    const { user, onSubmit } = await renderForm("America/Bogota");

    await fill(user, "Desde", "2026-11-20T09:00");
    await fill(user, "Hasta", "2026-11-20T10:00");
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0]![0]).toEqual({
      starts_at: "2026-11-20T14:00:00.000Z",
      ends_at: "2026-11-20T15:00:00.000Z",
      reason: null,
    });
  });

  it("avisa de no registrar datos de salud en el motivo", async () => {
    await renderForm();
    expect(screen.getByText(/No registre datos de salud/)).toBeTruthy();
  });

  it("no envía si falta una fecha, si el fin no es posterior al inicio o si el motivo pasa de 200 caracteres", async () => {
    const { user, onSubmit } = await renderForm();

    await user.click(wholeDay());
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));
    expect(await screen.findByText("Escriba cuándo empieza.")).toBeTruthy();
    // The error is announced on the controls themselves and focus lands on the first invalid one.
    const start = within(screen.getByRole("group", { name: "Desde" }));
    const startDate = start.getByRole("button", { name: "Fecha" });
    expect(document.activeElement).toBe(startDate);
    for (const control of [startDate, start.getByRole("combobox", { name: "Hora" })]) {
      const described = (control.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent);
      expect(described).toContain("Escriba cuándo empieza.");
    }
    expect(screen.getByText("Escriba cuándo termina.")).toBeTruthy();

    await fill(user, "Desde", "2026-11-20T10:00");
    await fill(user, "Hasta", "2026-11-20T09:00");
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));
    expect(await screen.findByText("El fin debe ser posterior al inicio.")).toBeTruthy();

    await fill(user, "Hasta", "2026-11-20T11:00");
    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), {
      target: { value: "x".repeat(201) },
    });
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));
    expect(await screen.findByText("El motivo admite hasta 200 caracteres.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("un 422 de la API se muestra en el formulario y los datos se conservan", async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new ApiError(422, "validation.failed", "Datos inválidos", [
          { field: "ends_at", code: "invalid", message: "Dura más de 366 días" },
        ]),
      );
    const { user } = await renderWithI18n(
      inModal(
        <TimeOffForm
          timeZone="America/Managua"
          ownerKind="professional"
          hours={{ status: "unknown" }}
          initialDay={null}
          formId="time-off"
          onSubmit={onSubmit}
        />,
      ),
    );

    await fill(user, "Desde", "2026-11-20T09:00");
    await fill(user, "Hasta", "2026-12-20T09:00");
    await user.click(screen.getByRole("button", { name: "Agregar ausencia" }));

    expect(await screen.findByText("Dura más de 366 días")).toBeTruthy();
    const start = screen.getByRole("group", { name: "Desde" });
    // The field's own text starts with a capital.
    expect(
      within(start).getByRole("button", { name: "Fecha" }).textContent!.toLowerCase(),
    ).toContain(formatPlainDate("2026-11-20").toLowerCase());
    expect(within(start).getByRole("combobox", { name: "Hora" })).toHaveProperty(
      "value",
      formatClock("09:00"),
    );
  });

  it("fecha y hora salen de los campos propios: ningún input nativo de fecha u hora", async () => {
    const { container } = await renderForm();

    expect(
      container.querySelectorAll("input[type=date], input[type=time], input[type=datetime-local]"),
    ).toHaveLength(0);
  });

  it("dentro de un modal (formId) no pinta su botón: el pie lo envía, y avisa si tiene datos", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onDirtyChange = vi.fn();
    const { user } = await renderWithI18n(
      <>
        <TimeOffForm
          timeZone="America/Managua"
          ownerKind="professional"
          hours={{ status: "unknown" }}
          initialDay={null}
          formId="time-off"
          onDirtyChange={onDirtyChange}
          onSubmit={onSubmit}
        />
        <button type="submit" form="time-off">
          Pie del modal
        </button>
      </>,
    );

    expect(screen.queryByRole("button", { name: "Agregar ausencia" })).toBeNull();
    await fill(user, "Desde", "2026-11-20T09:00");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await fill(user, "Hasta", "2026-11-20T10:00");
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it("abre con «Todo el día» y hoy: agregar envía las medianoches de la sucursal", async () => {
    const onDirtyChange = vi.fn();
    const { user, onSubmit } = await renderForm("America/Managua", {
      initialDay: "2027-01-11",
      onDirtyChange,
    });

    expect(wholeDay().getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("combobox", { name: "Hora" })).toBeNull();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await add(user);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({
      starts_at: "2027-01-11T06:00:00.000Z",
      ends_at: "2027-01-12T06:00:00.000Z",
      reason: null,
    });
  });

  it("varios días: «Hasta» incluye el día, «Desde» lo arrastra y el resumen dice qué pasa con las citas", async () => {
    const { user, onSubmit } = await renderForm("America/Managua", { initialDay: "2027-01-04" });

    await pickDate(user, day("Desde"), "2027-01-11");
    expect(day("Hasta").textContent).toBe(day("Desde").textContent);
    await pickDate(user, day("Hasta"), "2027-01-15");

    expect(screen.getByRole("status").textContent).toMatch(
      /Lun 11 al vie 15 ene.*5 días\..*No se le podrán reservar citas en ese tiempo\. Las citas que ya existen no se cancelan\./,
    );
    await add(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      starts_at: "2027-01-11T06:00:00.000Z",
      ends_at: "2027-01-16T06:00:00.000Z",
    });
  });

  it("por horas, arranca en las franjas del día y los atajos eligen una", async () => {
    const { user, onSubmit } = await renderForm("America/Managua", {
      hours: officeHours,
      initialDay: "2027-01-11",
    });

    await user.click(wholeDay());
    expect(clock("Desde")).toHaveProperty("value", formatClock("09:00"));
    expect(clock("Hasta")).toHaveProperty("value", formatClock("17:00"));
    const morning = screen.getByRole("button", { name: /^Solo la mañana/ });
    expect(morning.getAttribute("aria-pressed")).toBe("false");
    await user.click(morning);
    expect(morning.getAttribute("aria-pressed")).toBe("true");
    await add(user);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      starts_at: "2027-01-11T15:00:00.000Z",
      ends_at: "2027-01-11T18:00:00.000Z",
    });
  });

  it("un día que no atiende lo dice, bloquea guardar aun con Enter y «Usar todo el día» lo resuelve", async () => {
    const onBlockedChange = vi.fn();
    const { user, onSubmit } = await renderForm("America/Managua", {
      hours: officeHours,
      initialDay: "2027-01-10",
      onBlockedChange,
    });

    await user.click(wholeDay());
    expect(screen.getByRole("status").textContent).toContain(
      "El domingo no atiende, así que no hay horas que elegir. Cambie la fecha o registre el día completo.",
    );
    expect(onBlockedChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("button", { name: /^Solo la/ })).toBeNull();
    await user.type(screen.getByLabelText("Motivo (opcional)"), "Viaje{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Usar todo el día" }));
    expect(document.activeElement).toBe(wholeDay());
    expect(onBlockedChange).toHaveBeenLastCalledWith(false);
    await add(user);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  });

  it("un recurso cerrado «no está disponible»", async () => {
    const { user } = await renderForm("America/Managua", {
      hours: officeHours,
      ownerKind: "resource",
      initialDay: "2027-01-10",
    });

    await user.click(wholeDay());
    expect(screen.getByRole("status").textContent).toContain("El domingo no está disponible");
  });

  it("más de 366 días se avisa sin pedir nada al servidor", async () => {
    const { user, onSubmit } = await renderForm("America/Managua", { initialDay: "2027-01-01" });

    await pickDate(user, day("Hasta"), "2028-01-05");
    await add(user);

    expect(await screen.findByText("Una ausencia admite hasta 366 días.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
