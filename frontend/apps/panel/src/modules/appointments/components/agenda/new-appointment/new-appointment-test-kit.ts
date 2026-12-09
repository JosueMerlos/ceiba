import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { RECEPTION_PERMISSIONS, agendaBackend } from "../../../../../test/agenda-backend";
import { branch, ids, meFixture } from "../../../../../test/fixtures";
import { type renderApp } from "../../../../../test/render-app";
import { signedInBackend } from "../../../../../test/server";

/*
 * The scenario every test of the booking modal starts from: a receptionist of Sucursal Centro, two professionals, two
 * services and three free hours on Wednesday 18 November 2026, with the clock on the Tuesday before.
 */
export const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
// Tuesday 2026-11-17, 10:00 in Managua; the agenda is open on Wednesday.
export const NOW = new Date("2026-11-17T16:00:00.000Z");
export const route = "/agenda?date=2026-11-18";
export const ana = { id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588887777" };
export const CONFLICT = { status: 409, code: "appointments.slot_unavailable" };

export const corte = { id: "s1", name: "Corte de dama", category: "Cabello", price_minor: 35_000 };
export const tinte = {
  id: "s2",
  name: "Tinte completo",
  category: "Color",
  duration_minutes: 90,
  price_minor: 120_000,
};
export const staff = [
  {
    id: "p1",
    display_name: "Rosa Martínez",
    branch_ids: [ids.branchA],
    service_ids: ["s1", "s2"],
  },
  { id: "p2", display_name: "Luis Pérez", branch_ids: [ids.branchA], service_ids: ["s1"] },
];

/** A free start on the given UTC instant; 15:00Z is 9:00 a. m. in Managua. */
export const free = (
  startsAt: string,
  professionalId = "p1",
  resourceId: string | null = null,
) => ({
  professional_id: professionalId,
  resource_id: resourceId,
  starts_at: startsAt,
  ends_at: new Date(Date.parse(startsAt) + 45 * 60_000).toISOString(),
});
export const nine = free("2026-11-18T15:00:00.000Z");
export const ten = free("2026-11-18T16:00:00.000Z");
export const two = free("2026-11-18T20:00:00.000Z");

const open = (weekday: number) => ({
  id: `w${weekday}`,
  weekday,
  starts_at_local: "09:00",
  ends_at_local: "17:00",
});
export const monToSat = [1, 2, 3, 4, 5, 6].map(open);

export const backend = (options: Parameters<typeof agendaBackend>[0] = {}) => {
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: RECEPTION_PERMISSIONS }),
    branches: [centro],
  });
  return agendaBackend({
    services: [corte, tinte],
    professionals: staff,
    availability: [nine, ten, two],
    customers: [ana],
    branchSchedule: monToSat,
    ...options,
  });
};

export type User = Awaited<ReturnType<typeof renderApp>>["user"];

export async function openDialog(user: User) {
  await user.click(await screen.findByRole("button", { name: "Nueva cita" }));
  return screen.findByRole("dialog", { name: "Nueva cita" });
}

export const service = (dialog: HTMLElement, name: RegExp) =>
  within(dialog).findByRole("checkbox", { name });
export const hour = (dialog: HTMLElement, name: RegExp) =>
  within(dialog).findByRole("radio", { name });
export const summary = (dialog: HTMLElement) =>
  within(dialog).getByRole("complementary", { name: "Resumen de la cita" });
export const submit = (dialog: HTMLElement, name = "Agendar cita") =>
  within(dialog).getByRole("button", { name });

export async function pickCustomer(dialog: HTMLElement, user: User) {
  await user.type(within(dialog).getByRole("searchbox"), "Ana");
  await user.click(await within(dialog).findByRole("button", { name: /Ana Ruiz/ }));
}

export async function createCustomer(dialog: HTMLElement, user: User) {
  await user.click(within(dialog).getByRole("button", { name: "Crear cliente nuevo" }));
  await user.type(within(dialog).getByLabelText("Nombre completo"), "Eva Luna");
  await user.type(within(dialog).getByLabelText("Teléfono"), "88881234");
  await user.click(within(dialog).getByRole("button", { name: "Crear y usar en la cita" }));
}

export async function fill(user: User) {
  const dialog = await openDialog(user);
  await pickCustomer(dialog, user);
  await user.click(await service(dialog, /Corte de dama/));
  await user.click(await hour(dialog, /^10:00/));
  return dialog;
}

/** Every read has answered and what it brought is on screen. */
export async function refreshed(app: Awaited<ReturnType<typeof renderApp>>["app"]) {
  await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
}

/** Takes over the minute timers; the returned function moves the clock and fires them. */
export function controlClock() {
  const ticks: (() => void)[] = [];
  const real = window.setInterval.bind(window);
  vi.spyOn(globalThis, "setInterval").mockImplementation(((
    callback: () => void,
    delay?: number,
  ) => {
    if (delay === 60_000) ticks.push(callback);
    return real(callback, delay);
  }) as typeof setInterval);
  return (instant: string) => {
    vi.setSystemTime(instant);
    act(() => ticks.forEach((tick) => tick()));
  };
}

/** The scenario's clock for every test of the file, and nothing left behind after each one. */
export function withScenarioClock() {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
}
