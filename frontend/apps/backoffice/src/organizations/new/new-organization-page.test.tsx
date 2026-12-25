import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import {
  organizationDetail,
  organizationsBackend,
  ownerInvitation,
  problem,
} from "../../test/organizations-backend";
import { renderApp } from "../../test/render-app";

const next = (user: UserEvent) => user.click(screen.getByRole("button", { name: "Siguiente" }));
const title = (name: string) => screen.findByRole("heading", { level: 2, name });

async function fillUntilCompany(user: UserEvent) {
  await title("La organización");
  await user.type(screen.getByLabelText("Nombre de la organización"), "Clínica Sonrisas");
  await next(user);
  await title("Su primera empresa");
  await user.type(screen.getByLabelText("Nombre de la empresa"), "Sonrisas");
  await user.type(screen.getByLabelText("Enlace de reserva"), "sonrisas");
}

async function fillUntilReview(user: UserEvent) {
  await fillUntilCompany(user);
  await screen.findByText("Disponible");
  await next(user);
  await title("Su primera sucursal");
  await user.type(screen.getByLabelText("Nombre de la sucursal"), "Centro");
  await next(user);
  await title("Quién es el dueño");
  await user.type(screen.getByLabelText("Nombre del dueño"), "Dueña Nueva");
  await user.type(screen.getByLabelText("Correo del dueño"), "duena@sonrisas.test");
  await next(user);
  await title("Revise antes de crear");
}

const rejected = (field: string, message: string) =>
  HttpResponse.json(
    {
      type: "urn:ceiba:error:tenancy.validation_failed",
      title: "x",
      status: 422,
      code: "tenancy.validation_failed",
      errors: [{ field, code: "invalid", message }],
    },
    { status: 422, headers: { "Content-Type": "application/problem+json" } },
  );

describe("alta de una organización", () => {
  test("recorre los pasos, envía el cuerpo exacto y muestra «Listo»", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.dblClick(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Clínica Sonrisas ya está en Ceiba" }),
    ).toBeTruthy();
    expect(backend.of("POST", "/organizations").map((c) => c.body)).toEqual([
      {
        organization: { name: "Clínica Sonrisas" },
        company: { name: "Sonrisas", slug: "sonrisas", business_type: "dental", currency: "NIO" },
        branch: { name: "Centro", time_zone: "America/Managua" },
        owner: { full_name: "Dueña Nueva", email: "duena@sonrisas.test" },
      },
    ]);
  });

  test("un enlace ocupado no avanza y elegir una sugerencia sí", async () => {
    organizationsBackend({
      slug: (request) =>
        HttpResponse.json({
          data:
            new URL(request.url).searchParams.get("slug") === "sonrisas"
              ? { available: false, reason: "taken", suggestions: ["sonrisas-2", "sonrisas-3"] }
              : { available: true, reason: null, suggestions: [] },
        }),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);

    expect(await screen.findByText("Ese enlace ya lo usa otra empresa. Elija otro.")).toBeTruthy();
    await next(user);
    expect(await title("Su primera empresa")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "sonrisas-2" }));
    await screen.findByText("Disponible");
    await next(user);

    expect(await title("Su primera sucursal")).toBeTruthy();
  });

  test("si al crear el enlace ya está tomado, vuelve a Empresa con el error", async () => {
    organizationsBackend({ create: () => problem(409, "resource.conflict") });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(await title("Su primera empresa")).toBeTruthy();
    expect(screen.getByText("Ese enlace ya lo usa otra empresa. Elija otro.")).toBeTruthy();
    expect(screen.queryByText("Disponible")).toBeNull();
    await next(user);
    expect(screen.queryByRole("heading", { name: "Su primera sucursal" })).toBeNull();
  });

  test("un 422 de un campo de la sucursal vuelve a ese paso y lo señala", async () => {
    organizationsBackend({
      create: () =>
        HttpResponse.json(
          {
            type: "urn:ceiba:error:validation.failed",
            title: "x",
            status: 422,
            code: "validation.failed",
            errors: [{ field: "time_zone", code: "invalid", message: "No es una zona válida" }],
          },
          { status: 422, headers: { "Content-Type": "application/problem+json" } },
        ),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(await title("Su primera sucursal")).toBeTruthy();
    expect(screen.getByText("No es una zona válida")).toBeTruthy();
  });

  test("«Cambiar» vuelve a la sección y conserva lo escrito", async () => {
    organizationsBackend({
      create: () => HttpResponse.json({ data: organizationDetail() }, { status: 201 }),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(screen.getByRole("button", { name: "Cambiar Organización" }));

    await waitFor(() =>
      expect((screen.getByLabelText("Nombre de la organización") as HTMLInputElement).value).toBe(
        "Clínica Sonrisas",
      ),
    );
  });

  test.each([
    ["organization.name", "La organización"],
    ["company.name", "Su primera empresa"],
    ["company.currency", "Su primera empresa"],
    ["name", "Su primera sucursal"],
  ])("un 422 en %s vuelve al paso que tiene ese campo", async (field, step) => {
    organizationsBackend({ create: () => rejected(field, "No se acepta") });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(await title(step)).toBeTruthy();
    expect(screen.getByText("No se acepta")).toBeTruthy();
  });

  test("no envía si al volver atrás quedó vacío un campo obligatorio", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);
    await user.click(screen.getByRole("button", { name: "Cambiar Organización" }));
    await user.clear(screen.getByLabelText("Nombre de la organización"));
    const pills = screen.getByRole("navigation", { name: "Pasos" });
    await user.click(within(pills).getAllByRole("button").at(-1)!);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(await title("La organización")).toBeTruthy();
    expect(backend.of("POST", "/organizations")).toEqual([]);
  });

  test("el error de un campo se anuncia y queda asociado a su control", async () => {
    organizationsBackend({ create: () => rejected("company.currency", "No se acepta") });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    const error = await screen.findByRole("alert");
    const currency = screen.getByLabelText("Moneda de sus precios");
    expect(currency.getAttribute("aria-invalid")).toBe("true");
    expect(currency.getAttribute("aria-describedby")).toContain(error.id);
  });

  test("si no se puede comprobar el enlace, deja continuar: decide el servidor al crear", async () => {
    organizationsBackend({ slug: () => problem(500, "server.error") });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);
    expect(await screen.findByText(/No se pudo comprobar el enlace/)).toBeTruthy();

    await next(user);

    expect(await title("Su primera sucursal")).toBeTruthy();
  });

  test("mientras comprueba el enlace lo dice", async () => {
    organizationsBackend({ slug: () => new Promise<never>(() => {}) });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);

    expect(await screen.findByText("Comprobando el enlace…")).toBeTruthy();
  });

  test("sin los datos del dueño no avanza", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);
    await screen.findByText("Disponible");
    await next(user);
    await user.type(screen.getByLabelText("Nombre de la sucursal"), "Centro");
    await next(user);
    await title("Quién es el dueño");

    await next(user);

    expect(screen.getAllByText("Este campo es obligatorio.")).toHaveLength(2);
  });

  test("un correo que el servidor rechaza vuelve al paso del dueño", async () => {
    organizationsBackend({ create: () => rejected("email", "Correo no válido") });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    await title("Quién es el dueño");
    expect(screen.getByText("Correo no válido")).toBeTruthy();
  });

  test("los pasos marcan el actual y los completados, y no dejan abrir uno sin alcanzar", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);

    const steps = within(screen.getByRole("navigation", { name: "Pasos" }));
    expect(steps.getByRole("button", { name: "Empresa" }).getAttribute("aria-current")).toBe(
      "step",
    );
    expect(steps.getByRole("button", { name: "Organización" }).querySelector("svg")).toBeTruthy();
    const unreached = steps.getByRole("button", { name: "Dueño" }) as HTMLButtonElement;
    expect(unreached.disabled).toBe(true);
    expect(screen.getByText("Paso 2 de 5: Empresa")).toBeTruthy();
  });

  test("el estado del enlace va entre el campo y la ayuda, con el prefijo dentro del campo", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilCompany(user);

    const status = await screen.findByText("Disponible");
    const help = screen.getByText(/Es el enlace que el negocio comparte/);
    expect(status.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const input = screen.getByLabelText("Enlace de reserva");
    expect(input.parentElement?.textContent).toContain("ceiba.app/c/");
    expect(screen.getByRole("combobox", { name: "Moneda de sus precios" })).toBeTruthy();
  });

  test("«Lo que se va a crear» es un árbol en el orden de la organización", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    const tree = within(screen.getByRole("complementary", { name: "Lo que se va a crear" }));
    const names = tree.getAllByRole("listitem").map((item) => item.dataset.node);
    expect(names).toEqual([
      "organization",
      "company",
      "branch",
      "appointments",
      "reminders",
      "invitation",
    ]);
    expect(tree.getByText("Invitación a Dueña Nueva")).toBeTruthy();
    expect(tree.getByText("ceiba.app/c/sonrisas, córdobas")).toBeTruthy();
  });

  test("la revisión da cada valor con su detalle", async () => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    const list = within(screen.getByRole("form", { name: "Revise antes de crear" }));
    expect(list.getByText("ceiba.app/c/sonrisas, clínica dental, córdobas")).toBeTruthy();
    expect(list.getByText("duena@sonrisas.test")).toBeTruthy();
  });

  test("la pantalla final numera los cuatro pasos siguientes", async () => {
    organizationsBackend({
      create: () => HttpResponse.json({ data: organizationDetail() }, { status: 201 }),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);
    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    const card = await screen.findByRole("region", { name: "Siguientes pasos con el dueño" });
    expect(within(card).getAllByRole("listitem")).toHaveLength(4);
  });

  test("al terminar dice a quién se envió la invitación", async () => {
    organizationsBackend({
      create: () =>
        HttpResponse.json(
          { data: organizationDetail({ owner: null, owner_invitation: ownerInvitation() }) },
          { status: 201 },
        ),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await fillUntilReview(user);

    await user.click(
      screen.getByRole("button", { name: "Crear organización y enviar invitación" }),
    );

    expect(
      await screen.findByText(
        "Enviamos la invitación a duena@sonrisas.test. Vence el 31 de diciembre de 2026.",
      ),
    ).toBeTruthy();
  });
});

describe("el alta con las ausencias de antes de Ceiba", () => {
  const field = "Ausencias antes de Ceiba (opcional)";
  const create = "Crear organización y enviar invitación";

  async function withBaseline(user: UserEvent, value: string) {
    await title("La organización");
    await user.type(screen.getByLabelText(field), value);
    await fillUntilReview(user);
  }

  test("la envía como número y la muestra en la revisión", async () => {
    const backend = organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await withBaseline(user, "18");

    expect(screen.getByText("Ausencias antes de Ceiba: 18 %", { exact: false })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: create }));

    await waitFor(() => expect(backend.of("POST", "/organizations")).toHaveLength(1));
    expect(backend.of("POST", "/organizations")[0]!.body).toMatchObject({
      organization: { name: "Clínica Sonrisas", baseline_no_show_percent: 18 },
    });
  });

  test.each(["101", "9.5"])("con «%s» no avanza", async (value) => {
    organizationsBackend();
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await title("La organización");
    await user.type(screen.getByLabelText("Nombre de la organización"), "Clínica Sonrisas");
    await user.type(screen.getByLabelText(field), value);
    await next(user);

    expect(screen.getByText("Escriba un número entero entre 0 y 100.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Su primera empresa" })).toBeNull();
  });

  test("un rechazo del servidor vuelve al primer paso", async () => {
    organizationsBackend({
      create: () => rejected("organization.baseline_no_show_percent", "No es un porcentaje"),
    });
    const { user } = await renderApp({ route: "/organizaciones/nueva" });
    await withBaseline(user, "18");

    await user.click(screen.getByRole("button", { name: create }));

    expect(await title("La organización")).toBeTruthy();
    expect(screen.getByText("No es un porcentaje")).toBeTruthy();
  });
});
