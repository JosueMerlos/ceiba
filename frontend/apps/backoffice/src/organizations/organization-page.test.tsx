import { screen, waitFor, within } from "@testing-library/react";
import { HttpResponse } from "msw";
import { describe, expect, test, vi } from "vitest";
import {
  ORG_ID,
  organizationDetail,
  organizationsBackend,
  ownerInvitation,
  problem,
} from "../test/organizations-backend";
import { renderApp } from "../test/render-app";

const route = `/organizaciones/${ORG_ID}`;
const heading = () => screen.findByRole("heading", { level: 1, name: /Clínica Sonrisas/ });

describe("una organización", () => {
  test("pinta el detalle y el historial de soporte", async () => {
    organizationsBackend();

    await renderApp({ route });
    await heading();

    expect(
      screen.getByText("Sonrisas S.A. Alta el 2 de diciembre de 2026 por Ana Ruiz."),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("switch", { name: "Módulo de Citas en Sonrisas Managua" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByText("Sucursales: Centro")).toBeTruthy();
    expect(screen.getByText("marta@sonrisas.test")).toBeTruthy();
    const history = await screen.findByRole("row", { name: /El negocio pide revisar/ });
    expect(history.textContent).toContain("1 h");
    expect(history.textContent).toContain("4");
  });

  test("el dueño que ya entró aparece con la cuenta activa y su verificación", async () => {
    organizationsBackend();

    await renderApp({ route });
    await heading();

    expect(screen.getByText("Cuenta activa")).toBeTruthy();
    expect(
      screen.getByText(
        "Aceptó la invitación el 3 de diciembre de 2026. Verificación en dos pasos activa.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Su equipo lo invita el dueño/)).toBeTruthy();
  });

  test("un dueño sin invitación aceptada ni 2FA lo dice sin fecha", async () => {
    organizationsBackend({
      detail: () =>
        HttpResponse.json({
          data: organizationDetail({
            owner: {
              ...organizationDetail().owner,
              accepted_at: null,
              two_factor_enabled: false,
            },
          }),
        }),
    });

    await renderApp({ route });
    await heading();

    expect(screen.getByText("Verificación en dos pasos sin activar.")).toBeTruthy();
  });

  test("«Ver el registro completo» está siempre, también con una sola página", async () => {
    organizationsBackend();

    await renderApp({ route });
    await heading();

    expect(
      screen.getByRole("link", { name: "Ver el registro completo" }).getAttribute("href"),
    ).toBe(`/organizaciones/${ORG_ID}/soporte`);
  });

  test("al suspender, las tres consecuencias son una lista", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route });
    await heading();

    await user.click(screen.getByRole("button", { name: "Suspender" }));
    const dialog = await screen.findByRole("alertdialog");

    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
  });

  test("el motivo de soporte solo dice cuánto falta", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route });
    await heading();
    await user.click(screen.getByRole("button", { name: "Entrar como soporte" }));
    const reason = screen.getByRole("textbox");

    await user.type(reason, "Quince letrasss");
    expect(screen.getByText("Faltan 5 caracteres")).toBeTruthy();
    await user.type(reason, " y muchas más para pasar el mínimo");

    expect(screen.queryByText(/caracter/)).toBeNull();
  });

  test("una organización que no existe no cierra la sesión", async () => {
    organizationsBackend({ detail: () => problem(404, "resource.not_found") });

    const { app } = await renderApp({ route });

    expect(
      await screen.findByRole("heading", { name: "No encontramos esta organización" }),
    ).toBeTruthy();
    expect(app.router.state.location.pathname).toBe(route);
  });

  test("el interruptor llama al endpoint con el valor contrario", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route });
    await heading();

    await user.click(screen.getByRole("switch", { name: /Módulo de Citas/ }));

    await waitFor(() =>
      expect(backend.of("PUT", "/modules/appointments").map((c) => c.body)).toEqual([
        { enabled: false },
      ]),
    );
  });

  test("suspender exige un motivo y lo envía", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route });
    await heading();

    await user.click(screen.getByRole("button", { name: "Suspender" }));
    const dialog = await screen.findByRole("alertdialog", { name: "¿Suspender Clínica Sonrisas?" });
    await user.click(within(dialog).getByRole("button", { name: "Suspender organización" }));
    expect(await within(dialog).findByText("Escriba el motivo.")).toBeTruthy();
    expect(backend.of("POST", "/suspension")).toHaveLength(0);

    await user.type(within(dialog).getByLabelText("Motivo"), "Fin del piloto");
    await user.click(within(dialog).getByRole("button", { name: "Suspender organización" }));

    await waitFor(() =>
      expect(backend.of("POST", "/suspension").map((c) => c.body)).toEqual([
        { reason: "Fin del piloto" },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  test("suspendida ofrece reactivar y no deja entrar como soporte", async () => {
    const backend = organizationsBackend({
      detail: () => HttpResponse.json({ data: organizationDetail({ status: "suspended" }) }),
    });
    const { user } = await renderApp({ route });
    await heading();

    expect(
      screen.getByRole("button", { name: "Entrar como soporte" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByText("No se puede entrar como soporte a una organización suspendida."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reactivar" }));

    await waitFor(() => expect(backend.of("DELETE", "/suspension")).toHaveLength(1));
  });

  test("revocar un acceso vigente llama al endpoint", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Revocar el acceso de Ana Ruiz" }));

    await waitFor(() => expect(backend.calls.filter((c) => c.method === "DELETE")).toHaveLength(1));
  });

  test("si el historial no carga lo dice, en vez de parecer vacío", async () => {
    organizationsBackend({ grants: () => problem(500, "server.error") });
    await renderApp({ route: `/organizaciones/${organizationDetail().id}` });

    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  test("mientras se crea el acceso de soporte, el diálogo no se puede cerrar", async () => {
    organizationsBackend({ grant: () => new Promise<never>(() => {}) });
    vi.spyOn(window, "open").mockReturnValue(null);
    const { user } = await renderApp({ route });
    await user.click(await screen.findByRole("button", { name: "Entrar como soporte" }));
    await user.type(screen.getByRole("textbox"), "Revisar la agenda que reporta el negocio");
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Entrar como soporte" }),
    );

    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("el dueño invitado", () => {
  const invited = (status: "pending" | "expired" = "pending") => ({
    detail: () =>
      HttpResponse.json({
        data: organizationDetail({ owner: null, owner_invitation: ownerInvitation(status) }),
      }),
  });

  test("muestra a quién se invitó y reenvía el enlace", async () => {
    const backend = organizationsBackend(invited("expired"));
    const { user } = await renderApp({ route });

    expect(await screen.findByText("duena@sonrisas.test")).toBeTruthy();
    expect(screen.getByText("Invitación vencida")).toBeTruthy();
    expect(
      screen.getByText("Enviada el 24 de diciembre de 2026. Venció el 31 de diciembre de 2026."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reenviar invitación" }));

    await waitFor(() => expect(backend.of("POST", "/owner_invitation/resend")).toHaveLength(1));
  });

  test("revocar avisa que la siguiente solo sale por consola antes de hacerlo", async () => {
    const backend = organizationsBackend(invited());
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Revocar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("consola");
    expect(backend.of("DELETE", "/owner_invitation")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Revocar invitación" }));

    await waitFor(() => expect(backend.of("DELETE", "/owner_invitation")).toHaveLength(1));
  });

  test("si revocar falla, lo dice dentro del diálogo", async () => {
    organizationsBackend({
      ...invited(),
      revokeOwner: () => problem(409, "invitation.busy"),
    });
    const { user } = await renderApp({ route });

    await user.click(await screen.findByRole("button", { name: "Revocar" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Revocar invitación" }));

    expect(await within(dialog).findByRole("alert")).toBeTruthy();
  });
});

describe("el acceso a las métricas de una organización", () => {
  test("una activa lleva a sus métricas", async () => {
    organizationsBackend();

    await renderApp({ route });
    await heading();

    expect(screen.getByRole("link", { name: "Ver métricas" }).getAttribute("href")).toBe(
      `/metricas/${ORG_ID}`,
    );
  });

  test("una suspendida no las ofrece", async () => {
    organizationsBackend({
      detail: () => HttpResponse.json({ data: organizationDetail({ status: "suspended" }) }),
    });

    await renderApp({ route });
    await heading();

    expect(screen.queryByRole("link", { name: "Ver métricas" })).toBeNull();
  });
});
