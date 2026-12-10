import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agendaAppointment } from "../../../../../test/agenda-backend";
import { validationProblem } from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import { server } from "../../../../../test/server";
import {
  route,
  CONFLICT,
  free,
  nine,
  ten,
  two,
  monToSat,
  backend,
  openDialog,
  service,
  hour,
  summary,
  submit,
  pickCustomer,
  fill,
  refreshed,
  controlClock,
  withScenarioClock,
} from "./new-appointment-test-kit";

withScenarioClock();

describe("Nueva cita: agendar", () => {
  it("dice lo que falta, se acorta al completar y no envía nada incompleto", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    expect(within(dialog).getByText("Falta: cliente, servicio, hora.")).toBeTruthy();

    await user.click(await service(dialog, /Corte de dama/));
    expect(within(dialog).getByText("Falta: cliente, hora.")).toBeTruthy();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("true");
    await user.click(submit(dialog));
    await pickCustomer(dialog, user);
    await user.click(await hour(dialog, /^10:00/));

    expect(within(dialog).queryByText(/^Falta:/)).toBeNull();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("false");
    expect(state.writes).toEqual([]);
  });

  it("con éxito cierra, avisa y «Agendar otra» abre uno vacío", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(within(dialog).getByRole("button", { name: "Agregar una nota" }));
    await user.type(within(dialog).getByLabelText(/Nota de la cita/), "Trae su tinte");
    const before = state.appointmentQueries.length;

    await user.click(submit(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    expect(state.writes[0]).toMatchObject({ body: { notes: "Trae su tinte" } });
    expect(state.writes[0]?.key).toBeTruthy();
    await waitFor(() => expect(state.appointmentQueries.length).toBeGreaterThan(before));
    expect(
      await screen.findByText(
        /Cita agendada: Ana Ruiz, miércoles 18 de nov a las 10:00\sa\.\sm\. con Rosa Martínez/,
      ),
    ).toBeTruthy();
    const [again] = screen.getAllByRole("button", { name: "Agendar otra" });
    await user.click(again!);
    const fresh = await screen.findByRole("dialog", { name: "Nueva cita" });
    expect(within(fresh).getByText("Falta: cliente, servicio, hora.")).toBeTruthy();
  });

  it.each(["appointments.slot_unavailable", "appointments.person_unavailable"])(
    "un 409 %s quita la hora aunque el motor la ofrezca con otra persona y conserva el resto",
    async (code) => {
      const state = backend({ writeFailure: { status: 409, code } });
      const { user } = await renderApp({ route });
      const dialog = await fill(user);
      state.onWrite = () => {
        state.availability = [nine, free(ten.starts_at, "p2"), two];
      };

      await user.click(submit(dialog));

      expect((await within(dialog).findByRole("alert")).textContent).toMatch(
        /El horario de las 10:00\sa\.\sm\. ya no está disponible/,
      );
      await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
      expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
      expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();
      expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
      expect((await service(dialog, /Corte de dama/)).getAttribute("aria-checked")).toBe("true");
      const day = within(dialog).getByRole("radio", { name: /^Miércoles 18/ });
      expect(day.getAttribute("aria-checked")).toBe("true");

      state.failure = undefined;
      await user.click(await hour(dialog, /^9:00/));
      expect(within(dialog).queryByRole("alert")).toBeNull();
      await user.click(submit(dialog));
      await waitFor(() => expect(state.writes).toHaveLength(2));
      expect(state.writes[1]?.key).not.toBe(state.writes[0]?.key);
    },
  );

  it("un 422 de hora ya pasada la quita, lo dice y conserva el resto", async () => {
    const state = backend();
    server.use(
      http.post("*/appointments", () =>
        HttpResponse.json(validationProblem("starts_at", "in_the_past", "La hora ya pasó."), {
          status: 422,
        }),
      ),
    );
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    await user.click(submit(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Esa hora ya pasó. Elija otra.",
    );
    await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
    expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();
    expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
  });

  it("el aviso del 409 se trae a la vista, sin animación", async () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    await user.click(submit(dialog));

    const alert = await within(dialog).findByRole("alert");
    const calls = scroll.mock.calls.filter((_, index) => scroll.mock.contexts[index] === alert);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).not.toMatchObject({ behavior: "smooth" });
  });

  it("la hora perdida con unos servicios vuelve a ofrecerse con otros", async () => {
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    await within(dialog).findByRole("alert");
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();

    await user.click(await service(dialog, /Tinte completo/));

    expect(await hour(dialog, /^10:00/)).toBeTruthy();
  });

  it("con el 201 se cierra sin esperar a que la agenda se vuelva a leer", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    state.onWrite = () =>
      server.use(
        http.get("*/availability", () => delay("infinite")),
        http.get("*/stats", () => delay("infinite")),
      );

    await user.click(submit(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
  });

  it("al salir de la agenda se retira el aviso, cuyo «Agendar otra» ya no abriría nada", async () => {
    backend();
    const { app, user } = await renderApp({ route });
    await user.click(submit(await fill(user)));
    await screen.findByRole("button", { name: "Agendar otra" });

    await act(() => app.router.navigate("/customers"));

    // Well before the toast would expire by itself.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Agendar otra" })).toBeNull(), {
      timeout: 500,
    });
  });

  it("con un profesional concreto, el 409 conserva al profesional", async () => {
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await pickCustomer(dialog, user);
    await user.click(await service(dialog, /Corte de dama/));
    await user.click(within(dialog).getByRole("radio", { name: /Rosa Martínez/ }));
    await user.click(await hour(dialog, /^10:00/));

    await user.click(submit(dialog));

    await within(dialog).findByRole("alert");
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
    const rosa = within(dialog).getByRole("radio", { name: /Rosa Martínez/ });
    expect(rosa.getAttribute("aria-checked")).toBe("true");
  });

  const fiveHundred = { status: 500, code: "internal.error" };
  const dropped = { status: 0, code: "" };
  it.each([
    ["un 500", "ya no se ofrece", fiveHundred, [nine, two]],
    ["un corte de red", "ya no se ofrece", dropped, [nine, two]],
    ["un 500", "pasa a otra persona", fiveHundred, [nine, free(ten.starts_at, "p2"), two]],
  ])(
    "tras %s, si el hueco %s, el resumen sigue en lo enviado y el reintento repite cuerpo y clave",
    async (_, __, failure, offeredLater) => {
      const state = backend({
        writeFailure: failure,
        availability: [nine, free(ten.starts_at, "p1", "r1"), two],
      });
      const { app, user } = await renderApp({ route });
      const dialog = await fill(user);
      await refreshed(app);
      const details = () => summary(dialog).firstElementChild?.textContent;
      const sent = details();
      for (const part of [
        /Miércoles 18 de nov, 10:00/,
        /10:00\sa\.\sm\. – 10:45/,
        /Cualquiera → Rosa Martínez/,
        /Sillón 1/,
        /Total · 45 minC\$\s?350/,
        /Así queda el día de Rosa Martínez/,
      ]) {
        expect(sent).toMatch(part);
      }
      // The booking was saved and only its answer was lost: the engine no longer offers that hour like before.
      state.onWrite = () => {
        state.availability = offeredLater;
        state.availabilityMeta = { price: { amount_minor: 99_900, currency: "NIO" } };
      };

      await user.click(submit(dialog));
      const retry = await within(dialog).findByRole("button", { name: "Reintentar" });
      await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
      await refreshed(app);
      expect(details()).toBe(sent);
      expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");
      state.failure = undefined;
      await user.click(retry);

      await waitFor(() => expect(state.writes).toHaveLength(2));
      expect(state.writes[1]).toEqual(state.writes[0]);
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    },
  );
});

describe("Nueva cita: envío sin respuesta", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("sin conexión no queda en espera: avisa, deja cerrar y no se envía sola al volver la red", async () => {
    const state = backend({ writeFailure: { status: 0, code: "" } });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    act(() => onlineManager.setOnline(false));

    await user.click(submit(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/pudo haberse guardado/);
    const attempts = state.writes.length;
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    act(() => onlineManager.setOnline(true));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(state.writes).toHaveLength(attempts);
  });

  it("si la hora pasa mientras se envía, no dice que falta", async () => {
    backend();
    server.use(http.post("*/appointments", () => delay("infinite")));
    const moveClock = controlClock();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));

    moveClock("2026-11-18T16:01:00.000Z");

    expect(summary(dialog).textContent).toMatch(/Miércoles 18 de nov, 10:00/);
    expect(within(dialog).queryByText(/^Falta:/)).toBeNull();
  });

  it("si el reintento de un envío incierto da 409, el formulario se libera y la cita siguiente lleva otra clave", async () => {
    const state = backend({ writeFailure: { status: 500, code: "internal.error" } });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    const retry = await within(dialog).findByRole("button", { name: "Reintentar" });
    expect(dialog.querySelector("[inert]")).not.toBeNull();
    state.failure = CONFLICT;
    await user.click(retry);

    expect(await within(dialog).findByText("Falta: hora.")).toBeTruthy();
    expect(dialog.querySelector("[inert]")).toBeNull();
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();

    state.failure = undefined;
    await user.click(await hour(dialog, /^9:00/));
    await user.click(submit(dialog));
    await waitFor(() => expect(state.writes).toHaveLength(3));
    expect(state.writes[1]!.key).toBe(state.writes[0]!.key);
    expect(state.writes[2]!.key).not.toBe(state.writes[0]!.key);
  });
});

describe("Nueva cita: así queda el día", () => {
  const friday = agendaAppointment({
    id: "viernes",
    starts_at: "2026-11-20T15:00:00.000Z",
    ends_at: "2026-11-20T15:45:00.000Z",
    customer_name: "Valeria Duarte",
  });

  it("muestra el día elegido, no el de la agenda", async () => {
    const state = backend({
      appointments: [friday],
      availability: [free("2026-11-20T16:00:00.000Z")],
      professionalSchedules: { p1: monToSat },
    });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await user.click(within(dialog).getByRole("radio", { name: /^Viernes 20/ }));
    await user.click(await hour(dialog, /^10:00/));

    const panel = within(summary(dialog));
    expect(await panel.findByText("Así queda el día de Rosa Martínez")).toBeTruthy();
    expect(await panel.findByText("Valeria Duarte · Corte de dama")).toBeTruthy();
    expect(await panel.findByText(/Libre hasta las 5:00\sp\.\sm\./)).toBeTruthy();
    expect(
      state.appointmentQueries.some(
        (query) => query.get("from") === "2026-11-20" && query.get("professional_id") === "p1",
      ),
    ).toBe(true);
  });

  it("si los datos secundarios responden 403, la agenda y el modal siguen y nada dice libre", async () => {
    backend({ secondaryForbidden: true });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
    expect(within(dialog).queryByText(/Libre hasta/)).toBeNull();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("false");
  });
});

describe("Nueva cita: reintentos y salida durante el envío", () => {
  it("si el reintento de un envío incierto choca con un 429 antes de procesarse, conserva la clave", async () => {
    const state = backend({ writeFailure: { status: 500, code: "internal.error" } });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    state.failure = { status: 429, code: "rate_limit.exceeded" };
    await user.click(await within(dialog).findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(state.writes).toHaveLength(2));

    state.failure = undefined;
    await user.click(await within(dialog).findByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(state.writes).toHaveLength(3));
    expect(new Set(state.writes.map((write) => write.key)).size).toBe(1);
  });

  it("si se sale de la agenda mientras se envía, el aviso de agendada no ofrece «Agendar otra»", async () => {
    backend({ writeDelayMs: 300 });
    const { app, user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    await user.click(submit(await fill(user)));

    await act(() => app.router.navigate("/customers"));

    expect(await screen.findByText(/Cita agendada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agendar otra" })).toBeNull();
  });
});
