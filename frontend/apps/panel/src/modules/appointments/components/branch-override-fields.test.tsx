import { ApiError } from "@ceiba/api-client";
import { screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ids, service, serviceOverride } from "../../../test/fixtures";
import { renderWithI18n } from "../../../test/render-with-i18n";
import { BranchOverrideFields } from "./branch-override-fields";

const corte = service("s1", "Corte", { duration_minutes: 30, price_minor: 20000 });

async function renderFields(
  props: Partial<React.ComponentProps<typeof BranchOverrideFields>> = {},
) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const onReset = vi.fn().mockResolvedValue(undefined);
  const view = await renderWithI18n(
    <BranchOverrideFields
      service={corte}
      branchName="Sucursal Centro"
      canEditDuration
      canEditPrice
      onSubmit={onSubmit}
      onReset={onReset}
      {...props}
    />,
  );
  return { onSubmit, onReset, ...view };
}

describe("BranchOverrideFields", () => {
  it("AC2: con solo permiso de duración, la duración se edita y el precio es TEXTO sin input", async () => {
    const { user, onSubmit } = await renderFields({
      canEditPrice: false,
      override: serviceOverride("o1", "s1", ids.branchA, { price_minor: 25000 }),
    });

    expect(screen.queryByLabelText(/Precio \(C\$\)/)).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Precio/ })).toBeNull();
    expect(screen.getByText(/250\.00/)).toBeTruthy();

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.type(screen.getByLabelText("Duración (min)"), "45");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({ duration_minutes: 45 });
  });

  it("envía SOLO las claves que el usuario cambió (adversarial: no reenvía el precio existente)", async () => {
    const { user, onSubmit } = await renderFields({
      override: serviceOverride("o1", "s1", ids.branchA, {
        duration_minutes: 40,
        price_minor: 25000,
      }),
    });

    await user.clear(screen.getByLabelText("Precio (C$)"));
    await user.type(screen.getByLabelText("Precio (C$)"), "260");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({ price_minor: 26000 });
  });

  it("si el precio del servicio cambia con la ficha abierta, guardar la duración no lo fija como propio", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    /** A refetch of the list brings a new price while the fields stay mounted. */
    function Refetched() {
      const [price, setPrice] = useState(20000);
      return (
        <>
          <button type="button" onClick={() => setPrice(22000)}>
            refetch
          </button>
          <BranchOverrideFields
            service={service("s1", "Corte", { duration_minutes: 30, price_minor: price })}
            branchName="Sucursal Centro"
            canEditDuration
            canEditPrice
            onSubmit={onSubmit}
          />
        </>
      );
    }
    const { user } = await renderWithI18n(<Refetched />);
    await user.click(screen.getByRole("button", { name: "refetch" }));

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.type(screen.getByLabelText("Duración (min)"), "45");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({ duration_minutes: 45 });
  });

  it("vaciar un valor existente envía null explícito para quitarlo", async () => {
    const { user, onSubmit } = await renderFields({
      override: serviceOverride("o1", "s1", ids.branchA, {
        duration_minutes: 40,
        price_minor: 25000,
      }),
    });

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ duration_minutes: null }));
  });

  it("sin cambios no llama a la API y lo dice", async () => {
    const { user, onSubmit } = await renderFields();

    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("No hay cambios que guardar.")).toBeTruthy();
  });

  it("AC2: el 403 de la API se muestra como error", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(403, "authz.forbidden", "Prohibido"));
    const { user } = await renderFields({ onSubmit });

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.type(screen.getByLabelText("Duración (min)"), "45");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Su rol no incluye esta sección",
    );
  });

  it("rechaza una duración inválida sin llamar a la API", async () => {
    const { user, onSubmit } = await renderFields();

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.type(screen.getByLabelText("Duración (min)"), "0");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));

    expect(
      await screen.findByText("La duración debe ser un número entero de minutos, mayor que cero."),
    ).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Quitar personalización solo aparece si hay override y llama a onReset", async () => {
    const { user, onReset } = await renderFields({
      override: serviceOverride("o1", "s1", ids.branchA, { duration_minutes: 40 }),
    });

    await user.click(screen.getByRole("button", { name: "Quitar personalización" }));

    expect(onReset).toHaveBeenCalledOnce();
  });

  it("Quitar personalización refleja la política: solo si puede editar todo lo que el override personaliza", async () => {
    const durationOnly = await renderFields({
      canEditPrice: false,
      override: serviceOverride("o1", "s1", ids.branchA, { duration_minutes: 40 }),
    });
    expect(screen.getByRole("button", { name: "Quitar personalización" })).toBeTruthy();
    durationOnly.unmount();

    await renderFields({
      canEditPrice: false,
      override: serviceOverride("o1", "s1", ids.branchA, {
        duration_minutes: 40,
        price_minor: 25000,
      }),
    });
    expect(screen.queryByRole("button", { name: "Quitar personalización" })).toBeNull();
  });

  it("sin ningún permiso de override todo es texto: sin inputs ni botones", async () => {
    await renderFields({ canEditDuration: false, canEditPrice: false });

    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("30 min")).toBeTruthy();
  });

  it("los campos arrancan con el valor en vigor y la nota dice si es propio", async () => {
    const own = await renderFields({
      override: serviceOverride("o1", "s1", ids.branchA, {
        duration_minutes: 40,
        price_minor: 25000,
      }),
    });
    expect(screen.getByLabelText("Duración (min)")).toHaveProperty("value", "40");
    expect(screen.getByLabelText("Precio (C$)")).toHaveProperty("value", "250.00");
    expect(
      screen.getByText("Aquí dura y cuesta distinto que en el resto de la empresa."),
    ).toBeTruthy();
    own.unmount();

    await renderFields();
    expect(screen.getByLabelText("Duración (min)")).toHaveProperty("value", "30");
    expect(screen.getByLabelText("Precio (C$)")).toHaveProperty("value", "200.00");
    expect(
      screen.getByText("Usa los valores del servicio. Escriba otros si aquí cambian."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Quitar personalización" })).toBeNull();
  });

  it("cambiar solo la duración no crea un precio propio, y vaciar un valor heredado no cambia nada", async () => {
    const { user, onSubmit } = await renderFields();

    await user.clear(screen.getByLabelText("Precio (C$)"));
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Duración (min)"));
    await user.type(screen.getByLabelText("Duración (min)"), "45");
    await user.click(screen.getByRole("button", { name: "Guardar para esta sucursal" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ duration_minutes: 45 }));
  });

  it("avisa de cambios sin guardar y los retira al desmontarse", async () => {
    const onDirtyChange = vi.fn();
    const { user, unmount } = await renderFields({ onDirtyChange });

    await user.type(screen.getByLabelText("Duración (min)"), "5");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    unmount();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});
