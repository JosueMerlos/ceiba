import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedOutBackend } from "../../test/server";

const RESETS = `${API}/api/v1/auth/password-resets`;
const NEW_PASSWORD = "sombra-de-ceiba";

const open = async (route: string) => {
  signedOutBackend();
  server.use(
    http.post(`${RESETS}/lookup`, () => HttpResponse.json({ data: { email: "ana@ceiba.test" } })),
  );
  return renderApp({ route });
};

describe("pedir el enlace", () => {
  it("responde lo mismo exista o no la cuenta, con el correo escrito", async () => {
    const { user } = await open("/restablecer/solicitar");
    let sent: unknown;
    server.use(
      http.post(RESETS, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );

    await user.type(await screen.findByLabelText("Correo electrónico"), "nadie@ceiba.test");
    await user.click(screen.getByRole("button", { name: "Enviar el enlace" }));

    expect(await screen.findByRole("heading", { name: "Revise su correo" })).toBeTruthy();
    expect(screen.getByText("nadie@ceiba.test")).toBeTruthy();
    expect(sent).toEqual({ email: "nadie@ceiba.test" });
  });
});

describe("crear la contraseña nueva", () => {
  it("manda el token del fragmento, lo quita de la dirección y no abre sesión", async () => {
    const { user, app } = await open("/restablecer#secreto");
    let sent: unknown;
    server.use(
      http.post(`${RESETS}/confirmation`, async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const password = await screen.findByLabelText("Contraseña nueva");
    await waitFor(() => expect(app.router.state.location.hash).toBe(""));
    expect(screen.getByText(/ana@ceiba.test/)).toBeTruthy();
    await user.type(password, NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

    expect(await screen.findByRole("heading", { name: "Su contraseña cambió" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Iniciar sesión" })).toHaveProperty(
      "pathname",
      "/login",
    );
    expect(sent).toEqual({ token: "secreto", password: NEW_PASSWORD });
  });

  it("una contraseña filtrada queda señalada en el campo", async () => {
    const { user } = await open("/restablecer#secreto");
    server.use(
      http.post(`${RESETS}/confirmation`, () =>
        HttpResponse.json(problem(422, "auth.password_breached"), { status: 422 }),
      ),
    );

    const password = await screen.findByLabelText("Contraseña nueva");
    await user.type(password, "password123456");
    await user.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

    expect((await screen.findByRole("alert")).textContent).toContain("filtraciones");
    expect(password.getAttribute("aria-invalid")).toBe("true");
  });

  it("un enlace gastado o vencido ofrece pedir otro", async () => {
    const { user } = await open("/restablecer#gastado");
    server.use(
      http.post(`${RESETS}/confirmation`, () =>
        HttpResponse.json(problem(422, "auth.reset_link_invalid"), { status: 422 }),
      ),
    );

    await user.type(await screen.findByLabelText("Contraseña nueva"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Guardar la contraseña" }));

    expect(await screen.findByRole("heading", { name: "Este enlace ya no sirve" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pedir otro enlace" })).toHaveProperty(
      "pathname",
      "/restablecer/solicitar",
    );
  });

  it("si el enlace ya no sirve lo dice antes de pedir la contraseña", async () => {
    signedOutBackend();
    server.use(
      http.post(`${RESETS}/lookup`, () =>
        HttpResponse.json(problem(422, "auth.reset_link_invalid"), { status: 422 }),
      ),
    );
    await renderApp({ route: "/restablecer#gastado" });

    expect(await screen.findByRole("heading", { name: "Este enlace ya no sirve" })).toBeTruthy();
    expect(screen.queryByLabelText("Contraseña nueva")).toBeNull();
  });

  it("sin token no muestra el formulario, sino que el enlace no sirve", async () => {
    await open("/restablecer");

    expect(await screen.findByRole("heading", { name: "Este enlace ya no sirve" })).toBeTruthy();
    expect(screen.queryByLabelText("Contraseña nueva")).toBeNull();
  });
});
