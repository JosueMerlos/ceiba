import { phoneScreen } from "../../test/screen-size";
import { screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, ids, meFixture, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend } from "../../test/server";

const ORGANIZATION = `${API}/api/v1/organizations/${ids.orgA}`;

const access = (id: string, role_key: string, manageable: boolean) => ({
  id,
  role_key,
  scope_level: role_key === "org_owner" ? "organization" : "branch",
  company_id: null,
  branch_id: null,
  company_name: null,
  branch_name: role_key === "org_owner" ? null : "Sucursal Centro",
  manageable,
});

const person = (user_id: string, full_name: string, role: string, manageable: boolean) => ({
  user_id,
  full_name,
  email: `${full_name.split(" ")[0]!.toLowerCase()}@ceiba.test`,
  two_factor_enabled: false,
  two_factor_required: role === "org_owner" || role === "org_admin",
  memberships: [access(`m-${user_id}`, role, manageable)],
});

const team = {
  data: {
    members: [
      person(ids.user, "Marta Dueña", "org_owner", false),
      person("u2", "Rafa Recepción", "receptionist", true),
    ],
    invitations: [],
    grantable: [
      {
        company_id: ids.companyA,
        company_name: "Barbería",
        branch_id: ids.branchA,
        branch_name: "Sucursal Centro",
        role_keys: ["receptionist", "professional"],
      },
    ],
  },
};

const PERMISSIONS = ["platform.membership.read", "platform.membership.invite"];

function backend(permissions = PERMISSIONS, data: object = team) {
  signedInBackend({ me: meFixture({ role: "org_owner", extraPermissions: permissions }) });
  server.use(http.get(`${ORGANIZATION}/members`, () => HttpResponse.json(data)));
}

const toInvitations = async (user: { click(element: Element): Promise<void> }) =>
  user.click(await screen.findByRole("tab", { name: /Invitaciones pendientes/ }));

describe("usuarios y roles", () => {
  it("lista el equipo y solo ofrece acciones donde se puede", async () => {
    backend();
    await renderApp({ route: "/usuarios" });

    const owner = await screen.findByRole("row", { name: /Marta Dueña/ });
    expect(within(owner).getByText("Dueño")).toBeTruthy();
    expect(within(owner).queryByRole("button")).toBeNull();
    const receptionist = screen.getByRole("row", { name: /Rafa Recepción/ });
    expect(within(receptionist).getByRole("button", { name: "Quitar acceso" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Transferir la propiedad" })).toBeNull();
  });

  it("dice el estado del segundo paso de cada persona y cuándo vence cada invitación", async () => {
    const admin = { ...person("u3", "Ana Admin", "org_admin", true), two_factor_enabled: false };
    backend(PERMISSIONS, {
      data: {
        ...team.data,
        members: [...team.data.members, admin],
        invitations: [{ ...pending, expires_at: new Date(Date.now() + 6 * 86_400_000 - 1000) }],
      },
    });
    const { user } = await renderApp({ route: "/usuarios" });

    const row = await screen.findByRole("row", { name: /Ana Admin/ });
    expect(within(row).getByText("Pendiente, obligatoria")).toBeTruthy();
    const staff = screen.getByRole("row", { name: /Rafa Recepción/ });
    expect(within(staff).getByText("Sin activar")).toBeTruthy();
    expect(screen.getByText(/obligatoria para el dueño y los administradores/)).toBeTruthy();

    await toInvitations(user);
    expect(await screen.findByText("Vence en 6 días")).toBeTruthy();
  });

  it("el lugar solo se pide cuando el rol lo necesita", async () => {
    backend(PERMISSIONS, {
      data: {
        ...team.data,
        grantable: [
          {
            company_id: null,
            company_name: null,
            branch_id: null,
            branch_name: null,
            role_keys: ["org_admin"],
          },
          ...team.data.grantable,
        ],
      },
    });
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: /Administrador/ }));
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    await user.click(within(dialog).getByRole("radio", { name: /Recepción/ }));
    expect(within(dialog).getByRole("combobox", { name: "En qué sucursal" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("invitar solo ofrece los roles que puede dar y envía el destino", async () => {
    backend();
    let sent: unknown;
    server.use(
      http.post(`${ORGANIZATION}/invitations`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ data: {} }, { status: 201 });
      }),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Nombre"), "Jessica");
    await user.type(within(dialog).getByLabelText("Correo electrónico"), "jessica@ceiba.test");
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));

    await waitFor(() =>
      expect(sent).toEqual({
        full_name: "Jessica",
        email: "jessica@ceiba.test",
        role_key: "receptionist",
        company_id: ids.companyA,
        branch_id: ids.branchA,
      }),
    );
  });

  it("el modal solo lista los roles que el servidor dice que puede dar", async () => {
    backend();
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    const offered = within(dialog)
      .getAllByRole("radio")
      .map((option) => option.textContent);

    const allowed = team.data.grantable.flatMap((place) => place.role_keys);
    expect(offered.length).toBe(new Set(allowed).size);
    expect(offered.join()).not.toContain("Dueño");
  });

  it("el error de la API se muestra en el formulario", async () => {
    backend();
    server.use(
      http.post(`${ORGANIZATION}/invitations`, () =>
        HttpResponse.json(problem(409, "invitation.already_pending", "Ya hay una"), {
          status: 409,
        }),
      ),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Nombre"), "Jessica");
    await user.type(within(dialog).getByLabelText("Correo electrónico"), "jessica@ceiba.test");
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));

    expect(await within(dialog).findByRole("alert")).toHaveProperty(
      "textContent",
      "Esa persona ya tiene una invitación pendiente.",
    );
  });

  const pending = {
    id: "i-1",
    full_name: "Nueva Persona",
    email: "nueva@ceiba.test",
    role_key: "receptionist",
    scope_level: "branch",
    company_id: null,
    branch_id: null,
    company_name: null,
    branch_name: "Sucursal Centro",
    status: "pending",
    expires_at: "2026-12-30T12:00:00Z",
    manageable: true,
  };

  it("una invitación de quien ya no puede darla sale «Sin efecto»", async () => {
    backend(PERMISSIONS, {
      data: { ...team.data, invitations: [{ ...pending, status: "lapsed" }] },
    });
    const { user } = await renderApp({ route: "/usuarios" });

    await toInvitations(user);
    const row = await screen.findByRole("row", { name: /nueva@ceiba\.test/ });

    expect(within(row).getAllByText("Sin efecto").length).toBeGreaterThan(0);
  });

  it("«Reenviar» espera la respuesta antes de dejar pulsarlo otra vez", async () => {
    backend(PERMISSIONS, { data: { ...team.data, invitations: [pending] } });
    let calls = 0;
    server.use(
      http.post(`${ORGANIZATION}/invitations/i-1/resend`, async () => {
        calls += 1;
        await delay("infinite");
        return new HttpResponse(null);
      }),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await toInvitations(user);
    const row = await screen.findByRole("row", { name: /nueva@ceiba\.test/ });
    await user.click(within(row).getByRole("button", { name: "Reenviar" }));
    await user.click(within(row).getByRole("button", { name: /Reenviar/ }));

    expect(calls).toBe(1);
  });

  it("si reenviar falla porque la invitación ya no está, igual lo dice", async () => {
    let gone = false;
    backend(PERMISSIONS, { data: { ...team.data, invitations: [pending] } });
    server.use(
      http.get(`${ORGANIZATION}/members`, () =>
        HttpResponse.json({ data: { ...team.data, invitations: gone ? [] : [pending] } }),
      ),
      http.post(`${ORGANIZATION}/invitations/i-1/resend`, () => {
        gone = true;
        return refused();
      }),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await toInvitations(user);
    const row = await screen.findByRole("row", { name: /nueva@ceiba\.test/ });
    await user.click(within(row).getByRole("button", { name: "Reenviar" }));

    await waitFor(() =>
      expect(screen.queryByRole("row", { name: /nueva@ceiba\.test/ })).toBeNull(),
    );
    expect(await screen.findByText(/Se está enviando|intente de nuevo/i)).toBeTruthy();
  });

  it("tras un rechazo vuelve a pedir el equipo", async () => {
    let reads = 0;
    backend(PERMISSIONS, { data: { ...team.data, invitations: [pending] } });
    server.use(
      http.get(`${ORGANIZATION}/members`, () => {
        reads += 1;
        return HttpResponse.json({ data: { ...team.data, invitations: [pending] } });
      }),
      http.delete(`${ORGANIZATION}/invitations/i-1`, refused),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await toInvitations(user);
    const row = await screen.findByRole("row", { name: /nueva@ceiba\.test/ });
    await user.click(within(row).getByRole("button", { name: "Revocar" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Revocar" }));

    await waitFor(() => expect(reads).toBe(2));
  });

  it("invitar no se cierra mientras se envía", async () => {
    backend();
    server.use(
      http.post(`${ORGANIZATION}/invitations`, async () => {
        await delay("infinite");
        return new HttpResponse(null);
      }),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Nombre"), "Jessica");
    await user.type(within(dialog).getByLabelText("Correo electrónico"), "jessica@ceiba.test");
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));
    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("un campo que el servidor rechaza muestra su mensaje", async () => {
    backend();
    server.use(
      http.post(`${ORGANIZATION}/invitations`, () =>
        HttpResponse.json(
          {
            ...problem(422, "validation.failed", "No es válido"),
            errors: [{ field: "email", code: "invalid", message: "El correo no es válido" }],
          },
          { status: 422 },
        ),
      ),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Invitar a alguien" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Nombre"), "Jessica");
    await user.type(within(dialog).getByLabelText("Correo electrónico"), "jessica@ceiba");
    await user.click(within(dialog).getByRole("button", { name: "Enviar invitación" }));

    expect((await within(dialog).findByRole("alert")).textContent).toBe("El correo no es válido");
  });

  it("el dueño sin segundo paso lo activa antes de transferir", async () => {
    backend([...PERMISSIONS, "platform.organization.transfer"]);
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Transferir la propiedad" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Su contraseña")).toBeTruthy();
    expect(within(dialog).queryByLabelText(/nombre de la organización/i)).toBeNull();
  });

  const refused = () =>
    HttpResponse.json(problem(409, "invitation.busy", "Se está enviando"), { status: 409 });

  it.each([
    ["Quitar acceso", /Rafa Recepción/, `${ORGANIZATION}/memberships/m-u2`, "Acceso quitado"],
    ["Revocar", /nueva@ceiba\.test/, `${ORGANIZATION}/invitations/i-1`, "Invitación revocada"],
  ])("«%s» confirma que se hizo", async (action, person, url, done) => {
    backend(PERMISSIONS, { data: { ...team.data, invitations: [pending] } });
    server.use(http.delete(url, () => new HttpResponse(null, { status: 204 })));
    const { user } = await renderApp({ route: "/usuarios" });

    if (action === "Revocar") await toInvitations(user);
    const row = await screen.findByRole("row", { name: person });
    await user.click(within(row).getByRole("button", { name: action }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: action }));

    expect(await screen.findByText(done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it.each([
    ["Quitar acceso", /Rafa Recepción/, `${ORGANIZATION}/memberships/m-u2`],
    ["Revocar", /nueva@ceiba\.test/, `${ORGANIZATION}/invitations/i-1`],
  ])("si «%s» falla, lo dice sin cerrar el diálogo", async (action, person, url) => {
    backend(PERMISSIONS, { data: { ...team.data, invitations: [pending] } });
    server.use(http.delete(url, refused));
    const { user } = await renderApp({ route: "/usuarios" });

    if (action === "Revocar") await toInvitations(user);
    const row = await screen.findByRole("row", { name: person });
    await user.click(within(row).getByRole("button", { name: action }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: action }));

    expect(await within(dialog).findByRole("alert")).toBeTruthy();
  });

  it("al transferir la propiedad avisa que se hizo", async () => {
    const protectedOwner = { ...team.data.members[0]!, two_factor_enabled: true };
    backend([...PERMISSIONS, "platform.organization.transfer"], {
      data: { ...team.data, members: [protectedOwner, team.data.members[1]!] },
    });
    server.use(
      http.post(`${ORGANIZATION}/ownership_transfer`, () =>
        HttpResponse.json({ data: { owner_user_id: "u2" } }),
      ),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("button", { name: "Transferir la propiedad" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /Rafa Recepción/ }));
    await user.type(within(dialog).getByLabelText(/nombre de la organización/i), "Barbería");
    await user.type(within(dialog).getByLabelText(/aplicación de autenticación/), "123456");
    expect(dialog.textContent).toContain("Rafa Recepción pasará a ser Dueño.");
    await user.click(within(dialog).getByRole("button", { name: "Transferir la propiedad" }));

    expect(await screen.findByText("La propiedad se transfirió")).toBeTruthy();
  });
});

describe("«Usuarios y roles» en el teléfono", () => {
  const invitation = {
    id: "i-1",
    full_name: "Nueva Persona",
    email: "nueva@ceiba.test",
    role_key: "receptionist",
    scope_level: "branch",
    company_id: null,
    branch_id: null,
    company_name: null,
    branch_name: "Sucursal Centro",
    status: "expired",
    expires_at: "2026-12-20T12:00:00Z",
    manageable: true,
  };

  const open = async () => {
    phoneScreen();
    backend(PERMISSIONS, { data: { ...team.data, invitations: [invitation] } });
    return renderApp({ route: "/usuarios" });
  };

  it("lista a las personas sin tabla y abre en una hoja lo que se puede hacer con cada una", async () => {
    const { user } = await open();

    const person = await screen.findByRole("button", { name: /Rafa Recepción/ });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Quitar acceso" })).toBeNull();
    await user.click(person);

    const sheet = await screen.findByRole("dialog", { name: "Rafa Recepción" });
    expect(within(sheet).getByText("Dónde")).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Cambiar rol" })).toBeTruthy();
    await user.click(within(sheet).getByRole("button", { name: "Quitar acceso" }));

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Rafa Recepción" })).toBeNull();
  });

  it("invitar es el botón flotante", async () => {
    const { user } = await open();

    await user.click(await screen.findByRole("button", { name: "Invitar" }));

    expect(await screen.findByRole("dialog", { name: "Invitar a alguien" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitar a alguien" })).toBeNull();
  });

  it("las invitaciones van en su pestaña, con su estado y su hoja", async () => {
    const { user } = await open();

    await user.click(await screen.findByRole("tab", { name: "Invitaciones (1)" }));
    const row = await screen.findByRole("button", { name: /nueva@ceiba\.test/ });
    expect(within(row).getByText("Vencida")).toBeTruthy();
    await user.click(row);

    const sheet = await screen.findByRole("dialog", { name: "nueva@ceiba.test" });
    expect(within(sheet).getByRole("button", { name: "Reenviar" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Revocar" })).toBeTruthy();
  });

  it("el resultado de reenviar se dice aunque se cierre la hoja antes de la respuesta", async () => {
    phoneScreen();
    backend(PERMISSIONS, { data: { ...team.data, invitations: [invitation] } });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.post(`${ORGANIZATION}/invitations/i-1/resend`, async () => {
        await held;
        return HttpResponse.json({ data: {} });
      }),
    );
    const { user } = await renderApp({ route: "/usuarios" });

    await user.click(await screen.findByRole("tab", { name: "Invitaciones (1)" }));
    await user.click(await screen.findByRole("button", { name: /nueva@ceiba\.test/ }));
    const sheet = await screen.findByRole("dialog", { name: "nueva@ceiba.test" });
    await user.click(within(sheet).getByRole("button", { name: "Reenviar" }));
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    answer();

    expect(await screen.findByText("Invitación reenviada")).toBeTruthy();
  });
});
