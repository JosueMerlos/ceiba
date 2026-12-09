import { render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HOUR_HEIGHT } from "../card-tier";
import { AgendaDensityContext } from "../density";
import type {
  AgendaDensity,
  AgendaSlot,
  AgendaViewBlock,
  AgendaViewEvent,
  AgendaViewProps,
} from "../types";
import { refusalReason } from "../../../lib/agenda-bookability";
import { wallClockToInstant } from "../../../lib/agenda-time";
import EventCalendarAdapter, { agendaHandlers, type AgendaHandlersDeps } from "./event-calendar";

const DAY = "2026-11-18";
const browserZone = process.env.TZ;

// A browser far from the branch: nothing drawn may depend on the machine's zone.
beforeAll(() => {
  process.env.TZ = "Europe/Madrid";
});
afterAll(() => {
  process.env.TZ = browserZone;
});

const event = (overrides: Partial<AgendaViewEvent> = {}): AgendaViewEvent => ({
  id: "cita",
  resourceId: "luis",
  start: `${DAY}T09:00:00`,
  end: `${DAY}T10:00:00`,
  tone: "confirmed",
  title: "Ana Ruiz",
  subtitle: "Corte de dama",
  meta: "9:00 a. m. a 10:00 a. m., Confirmada",
  caption: "9:00 – 10:00",
  movable: true,
  ...overrides,
});

function props(overrides: Partial<AgendaViewProps> = {}): AgendaViewProps {
  return {
    mode: "day",
    date: DAY,
    timeZone: "America/Managua",
    resources: [
      { id: "rosa", title: "Rosa Martínez", detail: "0 citas · 0 h" },
      { id: "luis", title: "Luis Pérez", detail: "1 cita · 1 h" },
    ],
    events: [event()],
    blocks: [],
    range: { startMinute: 8 * 60, endMinute: 18 * 60 },
    stepMinutes: 15,
    now: null,
    ...overrides,
  };
}

/** The library places each card on a grid column; its header is the column header with the same index. */
function columnOf(card: HTMLElement) {
  const placed = card.closest<HTMLElement>(".ec-event, .ec-bg-event")!;
  const column = /grid-column:\s*(\d+)/.exec(placed.getAttribute("style") ?? "")?.[1];
  const head = document.querySelector(`.ec-col-head[aria-colindex="${column}"]`);
  return head?.querySelector("[role=group]")?.getAttribute("aria-label");
}

const withDensity = (density: AgendaDensity, view: AgendaViewProps) => (
  <AgendaDensityContext.Provider value={density}>
    <EventCalendarAdapter {...view} />
  </AgendaDensityContext.Provider>
);

const card = (name: RegExp | string) => screen.findByRole("button", { name });

/** The parts of a card a sighted user reads; the rest is only for screen readers. */
const visibleParts = (node: HTMLElement) =>
  [...node.querySelectorAll<HTMLElement>("[data-part]")]
    .filter((part) => !part.classList.contains("sr-only"))
    .map((part) => part.dataset.part);

const visibleText = (node: HTMLElement) =>
  [...node.querySelectorAll<HTMLElement>("[data-part]")]
    .filter((part) => !part.classList.contains("sr-only"))
    .map((part) => part.textContent)
    .join(" ");

const at = (start: string, minutes: number) => {
  const [hours, mins] = start.split(":").map(Number);
  const end = hours! * 60 + mins! + minutes;
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    start: `${DAY}T${start}:00`,
    end: `${DAY}T${pad(Math.floor(end / 60))}:${pad(end % 60)}:00`,
  };
};

describe("EventCalendarAdapter: día con horas en filas", () => {
  it("pinta cada profesional en una columna y la cita en la suya, en la fila de la hora de la sucursal", async () => {
    render(<EventCalendarAdapter {...props()} />);

    expect(await screen.findByRole("group", { name: "Rosa Martínez" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Luis Pérez" })).toBeTruthy();
    const appointment = await card(/Ana Ruiz/);
    expect(columnOf(appointment)).toBe("Luis Pérez");
    expect(appointment.closest(".ec-time-grid")).toBeTruthy();
    // 9:00 at the branch, one hour after an 8:00 opening. A calendar reading Madrid's clock would draw it hours away.
    const placed = appointment.closest<HTMLElement>(".ec-event")!;
    expect(placed.style.insetBlockStart).toBe(`${HOUR_HEIGHT.comfortable}px`);
  });

  it("las columnas se estiran con un mínimo de 176 px", async () => {
    render(<EventCalendarAdapter {...props()} />);

    await card(/Ana Ruiz/);
    const main = document.querySelector<HTMLElement>(".ec-main")!;
    expect(main.style.getPropertyValue("--ec-col-width")).toBe("minmax(176px, 1fr)");
  });

  it("en cómoda, 15, 30, 45 y 60 min muestran línea mínima, cliente, cliente y servicio, y además la hora", async () => {
    render(
      <EventCalendarAdapter
        {...props({
          events: [
            event({ id: "a", title: "Eva Luna", ...at("08:00", 15) }),
            event({ id: "b", title: "Raúl Mora", ...at("09:00", 30) }),
            event({
              id: "c",
              title: "María José López",
              subtitle: "Manicure semipermanente",
              ...at("10:00", 45),
            }),
            event({
              id: "d",
              title: "Karla Mendoza",
              subtitle: "Manicure semipermanente",
              caption: "11:00 – 12:00",
              ...at("11:00", 60),
            }),
          ],
        })}
      />,
    );

    const mini = await card(/Eva Luna/);
    expect(visibleParts(mini)).toEqual(["name"]);
    expect(mini.querySelector(".agenda-card")?.getAttribute("data-tier")).toBe("mini");
    expect(visibleParts(await card(/Raúl Mora/))).toEqual(["name"]);
    const two = await card(/María José López/);
    expect(visibleParts(two)).toEqual(["name", "service"]);
    expect(within(two).getByText("María José López").dataset.part).toBe("name");
    expect(within(two).getByText("Manicure semipermanente").dataset.part).toBe("service");
    const full = await card(/Karla Mendoza/);
    expect(visibleParts(full)).toEqual(["name", "service", "caption"]);
    expect(visibleText(full)).toContain("11:00 – 12:00");
  });

  it("en compacta, 45 min muestran el cliente y 60 min cliente y servicio", async () => {
    render(
      withDensity(
        "compact",
        props({
          events: [
            event({ id: "a", title: "Eva Luna", ...at("09:00", 45) }),
            event({ id: "b", title: "Raúl Mora", ...at("10:00", 60) }),
          ],
        }),
      ),
    );

    const eva = await card(/Eva Luna/);
    expect(visibleParts(eva)).toEqual(["name"]);
    expect(eva.closest<HTMLElement>(".ec-event")!.style.blockSize).toBe(
      `${(45 * HOUR_HEIGHT.compact) / 60}px`,
    );
    expect(visibleParts(await card(/Raúl Mora/))).toEqual(["name", "service"]);
  });

  it("al cambiar de densidad vuelve a decidir el nivel sin remontar el calendario", async () => {
    const short = [event({ id: "media", title: "Raúl Mora", ...at("09:00", 60) })];
    const { rerender } = render(withDensity("comfortable", props({ events: short })));
    await waitFor(async () =>
      expect(visibleParts(await card(/Raúl Mora/))).toEqual(["name", "service", "caption"]),
    );
    const calendar = document.querySelector(".ec");

    rerender(withDensity("compact", props({ events: short })));
    await waitFor(async () =>
      expect(visibleParts(await card(/Raúl Mora/))).toEqual(["name", "service"]),
    );
    expect(document.querySelector(".ec")).toBe(calendar);
    const placed = (await card(/Raúl Mora/)).closest<HTMLElement>(".ec-event")!;
    expect(placed.style.blockSize).toBe(`${HOUR_HEIGHT.compact}px`);
  });

  it("con recursos, las columnas son los recursos y cada cita muestra su profesional", async () => {
    render(
      <EventCalendarAdapter
        {...props({
          resources: [
            { id: "sillon-1", title: "Sillón 1", detail: "1 cita · 1 h", kind: "resource" },
            { id: "cabina", title: "Cabina de uñas", detail: "1 cita · 1 h", kind: "resource" },
          ],
          events: [
            event({
              id: "a",
              resourceId: "cabina",
              title: "Ana Ruiz",
              caption: "Rosa Martínez · 9:00",
            }),
            event({ id: "b", resourceId: "sillon-1", title: "Luz Mora", ...at("11:00", 60) }),
          ],
        })}
      />,
    );

    const ana = await card(/Ana Ruiz/);
    expect(columnOf(ana)).toBe("Cabina de uñas");
    expect(visibleText(ana)).toContain("Rosa Martínez · 9:00");
    expect(columnOf(await card(/Luz Mora/))).toBe("Sillón 1");
  });

  it("la esquina superior izquierda queda vacía: sin el conteo de profesionales", async () => {
    render(<EventCalendarAdapter {...props()} />);

    await card(/Ana Ruiz/);
    expect(document.querySelector(".ec-time-grid")).toBeTruthy();
    const corner = document.querySelector(".ec-header .ec-sidebar")!;
    expect(corner.textContent?.trim()).toBe("");
  });

  it("la línea de ahora es horizontal y su hora va en la columna de horas", async () => {
    render(<EventCalendarAdapter {...props({ now: `${DAY}T10:40:00` })} />);

    const label = await screen.findByText("10:40");
    expect(label.closest(".ec-body .ec-sidebar")).toBeTruthy();
    // 2 h 40 min below an 8:00 start.
    const offset = Number.parseFloat(label.style.getPropertyValue("--agenda-now-y"));
    expect(offset).toBeCloseTo((160 * HOUR_HEIGHT.comfortable) / 60, 3);
    const line = document.querySelector<HTMLElement>(".agenda-now")!.closest(".ec-bg-event")!;
    expect(line).toBeTruthy();
  });

  it("una cita no_show muestra la franja corta sin el estado y su nombre accesible es completo", async () => {
    render(
      <EventCalendarAdapter
        {...props({
          events: [
            event({
              id: "faltó",
              tone: "missed",
              title: "María José López",
              subtitle: "Corte y secado",
              meta: "8:00 a. m. a 9:00 a. m., No asistió",
              caption: "8:00 – 9:00",
              ...at("08:00", 60),
            }),
          ],
        })}
      />,
    );

    const missed = await card(
      "María José López, Corte y secado, 8:00 a. m. a 9:00 a. m., No asistió",
    );
    const text = visibleText(missed);
    expect(text).toContain("8:00 – 9:00");
    expect(text).not.toMatch(/No asistió|a\. m\.|p\. m\./);
    expect(missed.querySelector(".agenda-card")?.getAttribute("data-tone")).toBe("missed");
    expect(missed.querySelector(".agenda-card__dot")).toBeTruthy();
  });

  it("las horas cerradas son bandas rayadas sin texto y la ausencia lleva su motivo", async () => {
    render(
      <EventCalendarAdapter
        {...props({
          blocks: [
            {
              resourceId: "luis",
              start: `${DAY}T12:00:00`,
              end: `${DAY}T13:00:00`,
              kind: "closed",
              reason: "unknown",
            },
            {
              resourceId: "luis",
              start: `${DAY}T14:00:00`,
              end: `${DAY}T18:00:00`,
              kind: "absence",
              reason: "Cita médica",
              span: "from",
              label: "Ausente desde las 2:00 p. m. · Cita médica",
            },
          ],
        })}
      />,
    );

    const absence = await screen.findByText("Ausente desde las 2:00 p. m. · Cita médica");
    expect(absence.closest("[data-kind=absence]")).toBeTruthy();
    expect(columnOf(absence)).toBe("Luis Pérez");
    const closed = document.querySelector<HTMLElement>(".agenda-band[data-kind=closed]")!;
    expect(closed.textContent).toBe("");
    expect(closed.closest(".ec-bg-event")).toBeTruthy();
  });

  it("el encabezado de columna muestra avatar, nombre, «5 citas · 6 h» y la ocupación", async () => {
    render(
      <EventCalendarAdapter
        {...props({
          resources: [
            {
              id: "luis",
              title: "Luis Pérez",
              detail: "5 citas · 6 h",
              occupancy: { percent: 67, label: "Ocupación: 67 %" },
            },
          ],
        })}
      />,
    );

    const head = await screen.findByRole("group", { name: "Luis Pérez" });
    expect(within(head).getByText("LP")).toBeTruthy();
    expect(within(head).getByText("5 citas · 6 h")).toBeTruthy();
    const bar = within(head).getByRole("meter", { name: "Ocupación: 67 %" });
    expect(bar.getAttribute("aria-valuenow")).toBe("67");
    expect(bar.querySelector<HTMLElement>("[data-part=fill]")!.style.width).toBe("67%");
  });

  it("la cita del detalle abierto queda marcada con aria-current y se desmarca al cerrarlo", async () => {
    const view = (selected: boolean) =>
      props({
        events: [
          event({ id: "a", title: "Ana Ruiz", selected }),
          event({ id: "b", title: "Luz Mora", ...at("11:00", 60) }),
        ],
      });
    const { rerender } = render(<EventCalendarAdapter {...view(true)} />);

    await waitFor(async () =>
      expect((await card(/Ana Ruiz/)).getAttribute("aria-current")).toBe("true"),
    );
    expect((await card(/Luz Mora/)).getAttribute("aria-current")).toBeNull();

    rerender(<EventCalendarAdapter {...view(false)} />);
    await waitFor(async () =>
      expect((await card(/Ana Ruiz/)).getAttribute("aria-current")).toBeNull(),
    );
  });

  it("al cerrar el detalle el foco vuelve a la tarjeta aunque la grilla se haya redibujado", async () => {
    const view = (selected: boolean, now: string) =>
      props({ now, events: [event({ id: "a", title: "Ana Ruiz", selected })] });
    const { rerender } = render(<EventCalendarAdapter {...view(true, `${DAY}T10:40:00`)} />);
    const opened = await card(/Ana Ruiz/);
    opened.focus();

    // The minute tick moves the now line, and the cards are drawn again.
    rerender(<EventCalendarAdapter {...view(true, `${DAY}T10:41:00`)} />);
    await waitFor(() => expect(opened.isConnected).toBe(false));
    rerender(<EventCalendarAdapter {...view(false, `${DAY}T10:41:00`)} />);

    await waitFor(async () => expect(document.activeElement).toBe(await card(/Ana Ruiz/)));
  });

  it("una cita que no coincide con la búsqueda se atenúa", async () => {
    render(
      <EventCalendarAdapter
        {...props({ events: [event({ id: "a", title: "Ana Ruiz", dimmed: true })] })}
      />,
    );

    expect(
      (await card(/Ana Ruiz/)).querySelector(".agenda-card")?.getAttribute("data-dimmed"),
    ).toBe("true");
  });
});

describe("agendaHandlers: bandas y pasado", () => {
  const DAY = "2026-11-18";
  const blocks: readonly AgendaViewBlock[] = [
    {
      resourceId: "luis",
      start: `${DAY}T12:00:00`,
      end: `${DAY}T13:00:00`,
      kind: "closed",
      reason: "owner",
      label: "No atiende",
    },
  ];
  // The library hands back Dates whose local fields are the branch's wall clock.
  const local = (hours: number, minutes = 0) => new Date(2026, 10, 18, hours, minutes);
  const instant = (clock: string) => wallClockToInstant(`${DAY}T${clock}:00`, "America/Managua");

  // The page's policy, with the current time at the branch: the day before the scenario unless a test says otherwise.
  const setup = ({ now = "2026-11-17T08:00:00" }: { now?: string } = {}) => {
    const deps = {
      timeZone: "America/Managua",
      refusalOf: (slot: AgendaSlot, minutes?: number) =>
        refusalReason(
          blocks,
          slot,
          {
            bookableFrom: now,
            timeZone: "America/Managua",
            window: { startMinute: 0, endMinute: 24 * 60 },
          },
          minutes,
        ),
      onSelectSlot: vi.fn(),
      onMoveEvent: vi.fn().mockResolvedValue(true),
      onRefuseMove: vi.fn(),
    } satisfies AgendaHandlersDeps;
    return { deps, handlers: agendaHandlers(() => deps) };
  };

  const drop = (clock: [number, number], revert = vi.fn()) => ({
    event: { id: "a", start: local(...clock), end: local(clock[0], clock[1] + 30) },
    newResource: { id: "luis" },
    oldEvent: { resourceIds: ["luis"] },
    revert,
  });

  it("un clic sobre una banda no abre el hueco; en un hueco libre sí", () => {
    const { deps, handlers } = setup();

    handlers.dateClick({ date: local(12, 30), resource: { id: "luis" } });
    expect(deps.onSelectSlot).not.toHaveBeenCalled();

    handlers.dateClick({ date: local(13, 30), resource: { id: "luis" } });
    expect(deps.onSelectSlot).toHaveBeenCalledWith({
      startsAt: instant("13:30"),
      resourceId: "luis",
    });
  });

  it("negar el arrastre sobre una banda avisa al soltar y un arrastre limpio no avisa", () => {
    const { deps, handlers } = setup();

    expect(handlers.dragConstraint(drop([12, 30]))).toBe(false);
    handlers.eventDragStop();
    expect(deps.onRefuseMove).toHaveBeenCalledWith("closed");

    expect(handlers.dragConstraint(drop([13, 30]))).toBe(true);
    handlers.eventDragStop();
    expect(deps.onRefuseMove).toHaveBeenCalledTimes(1);
  });

  it("soltar sobre una banda no mueve la cita: la librería la devuelve", () => {
    const { deps, handlers } = setup();
    const revert = vi.fn();

    handlers.eventDrop(drop([12, 30], revert));

    expect(revert).toHaveBeenCalled();
    expect(deps.onMoveEvent).not.toHaveBeenCalled();
  });

  it("soltar en el pasado avisa y no mueve; soltar en el futuro sí mueve", async () => {
    const { deps, handlers } = setup({ now: `${DAY}T15:00:00` });

    expect(handlers.dragConstraint(drop([13, 30]))).toBe(false);
    handlers.eventDragStop();
    expect(deps.onRefuseMove).toHaveBeenCalledWith("past");

    const past = vi.fn();
    handlers.eventDrop(drop([13, 30], past));
    expect(past).toHaveBeenCalled();
    expect(deps.onMoveEvent).not.toHaveBeenCalled();

    const free = setup();
    free.handlers.eventDrop(drop([13, 30]));
    await Promise.resolve();
    expect(free.deps.onMoveEvent).toHaveBeenCalledWith("a", {
      startsAt: instant("13:30"),
      resourceId: "luis",
    });
  });
});
