import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ORG_ID, organizationsBackend, problem } from "../test/organizations-backend";
import { renderApp } from "../test/render-app";

const route = `/organizaciones/${ORG_ID}`;
const REASON = "El negocio pide revisar su agenda";

function fakeTab() {
  const tab = { opener: {} as unknown, location: { replace: vi.fn() }, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  return { tab, open };
}

async function openDialog() {
  const view = await renderApp({ route });
  await view.user.click(await screen.findByRole("button", { name: "Entrar como soporte" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Entrar como soporte a Clínica Sonrisas",
  });
  return { ...view, dialog: within(dialog) };
}

afterEach(() => vi.restoreAllMocks());

describe("entrar como soporte", () => {
  test("crea el acceso, pide el traspaso y lleva la pestaña nueva al panel", async () => {
    const backend = organizationsBackend();
    const { tab, open } = fakeTab();
    const { user, dialog } = await openDialog();

    await user.type(dialog.getByLabelText("Motivo"), REASON);
    await user.click(dialog.getByRole("button", { name: "Entrar como soporte" }));

    await waitFor(() =>
      expect(tab.location.replace).toHaveBeenCalledWith("http://localhost:8080/soporte#secreto"),
    );
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab.opener).toBeNull();
    expect(backend.of("POST", "/support_grants").map((c) => c.body)).toEqual([
      { reason: REASON, duration_minutes: 60 },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("con un motivo corto no abre pestaña ni envía", async () => {
    const backend = organizationsBackend();
    const { open } = fakeTab();
    const { user, dialog } = await openDialog();

    await user.type(dialog.getByLabelText("Motivo"), "muy corto");
    await user.click(dialog.getByRole("button", { name: "Entrar como soporte" }));

    expect(await dialog.findByText("Escriba al menos 20 caracteres.")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
    expect(backend.of("POST", "/support_grants")).toHaveLength(0);
  });

  test("si el traspaso falla, cierra la pestaña y muestra el error", async () => {
    organizationsBackend({ handoff: () => problem(500, "http.500") });
    const { tab } = fakeTab();
    const { user, dialog } = await openDialog();

    await user.type(dialog.getByLabelText("Motivo"), REASON);
    await user.click(dialog.getByRole("button", { name: "Entrar como soporte" }));

    expect(await dialog.findByRole("alert")).toBeTruthy();
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.replace).not.toHaveBeenCalled();
  });

  test("si el navegador bloquea la pestaña, ofrece el enlace", async () => {
    organizationsBackend();
    vi.spyOn(window, "open").mockReturnValue(null);
    const { user, dialog } = await openDialog();

    await user.type(dialog.getByLabelText("Motivo"), REASON);
    await user.click(dialog.getByRole("button", { name: "Entrar como soporte" }));

    const link = await dialog.findByRole("link", { name: "Abrir el panel en modo soporte" });
    expect(link.getAttribute("href")).toBe("http://localhost:8080/soporte#secreto");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});
