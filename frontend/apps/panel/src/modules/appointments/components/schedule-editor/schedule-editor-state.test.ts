import { describe, expect, it } from "vitest";
import type { SlotDraft } from "../../lib/schedule";
import {
  canUndoDay,
  draftsWithPopover,
  editorReducer,
  initialEditorState,
  type EditorState,
} from "./schedule-editor-state";

const monday: SlotDraft = { key: "a", weekday: 1, start: "09:00", end: "13:00" };
const anchor = new DOMRect(0, 0, 10, 10);
const editing = (drafts: SlotDraft[] = [monday]): EditorState =>
  editorReducer(initialEditorState(drafts, "edit"), { type: "open", key: "a", anchor });

describe("estado del editor de horarios", () => {
  it("el popover solo aplica un rango usable", () => {
    const invalid = editorReducer(editing(), {
      type: "popoverChange",
      start: "13:00",
      end: "09:00",
    });

    expect(editorReducer(invalid, { type: "popoverCommit" })).toBe(invalid);
    expect(draftsWithPopover(invalid.drafts, invalid.popover)).toEqual([monday]);

    const valid = editorReducer(editing(), { type: "popoverChange", start: "09:00", end: "14:00" });
    const committed = editorReducer(valid, { type: "popoverCommit" });
    expect(committed.drafts).toEqual([{ ...monday, end: "14:00" }]);
    expect(committed.popover).toBeNull();
  });

  it("un guardado fallido conserva la semana editada y sale de «guardando»", () => {
    const edited = editorReducer(editing(), { type: "add", weekday: 2 });
    const failed = editorReducer(editorReducer(edited, { type: "saving" }), { type: "saveFailed" });

    expect(failed.drafts).toEqual(edited.drafts);
    expect(failed.saving).toBe(false);
  });

  it("descartar vuelve a la semana guardada sin reutilizar claves ya dadas", () => {
    const added = editorReducer(editing(), { type: "add", weekday: 2 });
    const reset = editorReducer(added, { type: "reset", drafts: [monday], mode: "read" });
    const again = editorReducer({ ...reset, mode: "edit" }, { type: "add", weekday: 3 });

    expect(reset.drafts).toEqual([monday]);
    expect(again.drafts.at(-1)!.key).not.toBe(added.drafts.at(-1)!.key);
  });

  it("draftsWithPopover aplica un rango válido sin cerrar nada", () => {
    const valid = editorReducer(editing(), { type: "popoverChange", start: "10:00", end: "12:00" });

    expect(draftsWithPopover(valid.drafts, valid.popover)).toEqual([
      { ...monday, start: "10:00", end: "12:00" },
    ]);
  });

  it("con un rango inválido en el popover, abrir otro bloque o copiar un día no lo descarta", () => {
    const tuesday: SlotDraft = { key: "b", weekday: 2, start: "09:00", end: "13:00" };
    const invalid = editorReducer(editing([monday, tuesday]), {
      type: "popoverChange",
      start: "13:00",
      end: "09:00",
    });

    expect(editorReducer(invalid, { type: "open", key: "b", anchor })).toBe(invalid);
    expect(editorReducer(invalid, { type: "askCopy", weekday: 1 })).toBe(invalid);
    expect(editorReducer(invalid, { type: "copy", from: 1, targets: [2] })).toBe(invalid);
  });

  it("copiar un día con un rango válido en el popover lo cierra", () => {
    const valid = editorReducer(editing(), { type: "popoverChange", start: "09:00", end: "14:00" });

    const copied = editorReducer(valid, { type: "copy", from: 1, targets: [2] });

    expect(copied.popover).toBeNull();
    expect(copied.drafts.filter((slot) => slot.weekday === 2)).toHaveLength(1);
  });

  it("copiar sin un día de origen no hace nada", () => {
    const state = initialEditorState([monday], "edit");

    expect(editorReducer(state, { type: "copy", targets: [2] })).toBe(state);
  });

  describe("encender y apagar un día", () => {
    const saturday: SlotDraft = { key: "s", weekday: 6, start: "08:00", end: "13:00" };
    const entering = (drafts: SlotDraft[]) =>
      editorReducer(initialEditorState(drafts, "read"), { type: "edit" });

    it("apagar quita las franjas del día y encenderlo restaura las que tenía al entrar en edición", () => {
      const off = editorReducer(entering([monday, saturday]), {
        type: "toggleDay",
        weekday: 6,
        on: false,
      });
      expect(off.drafts).toEqual([monday]);

      const on = editorReducer(off, { type: "toggleDay", weekday: 6, on: true });
      expect(on.drafts.map(({ weekday, start, end }) => ({ weekday, start, end }))).toEqual([
        { weekday: 1, start: "09:00", end: "13:00" },
        { weekday: 6, start: "08:00", end: "13:00" },
      ]);
      // A restored slot is a new row of the editor: its key never repeats one already on screen.
      expect(new Set(on.drafts.map((slot) => slot.key)).size).toBe(2);
    });

    it("encender un día que estaba cerrado al entrar en edición crea una franja de 9:00 a 17:00", () => {
      const on = editorReducer(entering([monday]), { type: "toggleDay", weekday: 3, on: true });

      expect(on.drafts.filter((slot) => slot.weekday === 3)).toEqual([
        expect.objectContaining({ weekday: 3, start: "09:00", end: "17:00" }),
      ]);
    });

    it("lo que se cambió después de entrar en edición no es lo que se restaura", () => {
      const moved = editorReducer(entering([saturday]), {
        type: "resizeEnd",
        key: "s",
        end: "14:00",
      });
      const off = editorReducer(moved, { type: "toggleDay", weekday: 6, on: false });
      const on = editorReducer(off, { type: "toggleDay", weekday: 6, on: true });

      expect(on.drafts).toEqual([expect.objectContaining({ start: "08:00", end: "13:00" })]);
    });
  });

  it("copiar el lunes a lunes–viernes reemplaza esos días y no toca sábado ni domingo", () => {
    const tuesday: SlotDraft = { key: "t", weekday: 2, start: "15:00", end: "18:00" };
    const saturday: SlotDraft = { key: "s", weekday: 6, start: "08:00", end: "13:00" };
    const sunday: SlotDraft = { key: "d", weekday: 0, start: "10:00", end: "12:00" };
    const state = initialEditorState([monday, tuesday, saturday, sunday], "edit");

    const copied = editorReducer(state, { type: "copy", from: 1, targets: [1, 2, 3, 4, 5] });

    const byDay = (weekday: number) =>
      copied.drafts
        .filter((slot) => slot.weekday === weekday)
        .map(({ start, end }) => [start, end]);
    for (const weekday of [1, 2, 3, 4, 5]) expect(byDay(weekday)).toEqual([["09:00", "13:00"]]);
    expect(byDay(6)).toEqual([["08:00", "13:00"]]);
    expect(byDay(0)).toEqual([["10:00", "12:00"]]);
    expect(copied.copyFrom).toBeNull();
  });

  describe("acciones del editor en lista", () => {
    const tuesday: SlotDraft = { key: "t", weekday: 2, start: "15:00", end: "18:00" };

    it("«change» pone el rango tal como se eligió, aunque quede al revés (la validación lo dice)", () => {
      const state = initialEditorState([monday, tuesday], "edit");

      const changed = editorReducer(state, {
        type: "change",
        key: "a",
        start: "14:00",
        end: "13:00",
      });

      expect(changed.drafts).toEqual([{ ...monday, start: "14:00", end: "13:00" }, tuesday]);
    });

    it("«remove» quita solo esa franja", () => {
      const state = initialEditorState([monday, tuesday], "edit");

      expect(editorReducer(state, { type: "remove", key: "a" }).drafts).toEqual([tuesday]);
    });

    it("«replace» deja exactamente las franjas dadas, con claves nuevas y sin tocar la semana de entrada", () => {
      const state = initialEditorState([monday], "edit");
      const branch = [
        { weekday: 3, start: "08:00", end: "12:00" },
        { weekday: 3, start: "13:00", end: "17:00" },
      ];

      const replaced = editorReducer(state, { type: "replace", slots: branch });

      expect(replaced.drafts.map(({ weekday, start, end }) => ({ weekday, start, end }))).toEqual(
        branch,
      );
      expect(new Set(replaced.drafts.map((slot) => slot.key)).size).toBe(2);
      expect(replaced.drafts.some((slot) => slot.key === "a")).toBe(false);
      expect(replaced.entry).toEqual([monday]);
    });
  });
});

describe("estado del editor: horario de la sucursal", () => {
  const tuesday: SlotDraft = { key: "b", weekday: 2, start: "09:00", end: "13:00" };

  it("replaceDay sustituye solo su día y regenera las claves", () => {
    const state = initialEditorState([monday, tuesday], "edit");

    const next = editorReducer(state, {
      type: "replaceDay",
      weekday: 1,
      slots: [
        { weekday: 1, start: "09:00", end: "12:00" },
        { weekday: 1, start: "14:00", end: "17:00" },
      ],
    });

    expect(next.drafts.filter((slot) => slot.weekday === 2)).toEqual([tuesday]);
    expect(next.drafts.filter((slot) => slot.weekday === 1)).toEqual([
      { key: "new-1", weekday: 1, start: "09:00", end: "12:00" },
      { key: "new-2", weekday: 1, start: "14:00", end: "17:00" },
    ]);
  });

  it("con límites, la franja nueva nace y termina dentro de la sucursal", () => {
    const state = initialEditorState([], "edit");

    const next = editorReducer(state, {
      type: "add",
      weekday: 1,
      bounds: { opens: 9 * 60, closes: 13 * 60 },
    });

    expect(next.drafts).toEqual([{ key: "new-1", weekday: 1, start: "09:00", end: "13:00" }]);
  });

  it("con límites, la franja nueva no deja el día si no cabe", () => {
    const late: SlotDraft = { key: "a", weekday: 1, start: "12:00", end: "13:00" };
    const state = initialEditorState([late], "edit");

    const next = editorReducer(state, {
      type: "add",
      weekday: 1,
      bounds: { opens: 9 * 60, closes: 13 * 60 },
    });

    expect(next.drafts).toEqual([late]);
  });

  it("con límites, un día que vuelve a encenderse se recorta a la sucursal", () => {
    const state = initialEditorState([monday], "edit");

    const next = editorReducer(state, {
      type: "toggleDay",
      weekday: 1,
      on: true,
      bounds: { opens: 10 * 60, closes: 12 * 60 },
    });

    expect(next.drafts).toEqual([{ key: "new-1", weekday: 1, start: "10:00", end: "12:00" }]);
  });

  describe("ajustar un día y deshacer", () => {
    const adjusted = (state: EditorState) =>
      editorReducer(state, {
        type: "replaceDay",
        weekday: 1,
        slots: [
          { weekday: 1, start: "09:00", end: "12:00" },
          { weekday: 1, start: "14:00", end: "17:00" },
        ],
      });

    it("«replaceDay» recuerda lo que el día tenía y ofrece deshacer mientras siga ajustado", () => {
      const state = initialEditorState(
        [monday, { key: "t", weekday: 2, start: "09:00", end: "13:00" }],
        "edit",
      );
      const next = adjusted(state);

      expect(canUndoDay(next, 1)).toBe(true);
      expect(canUndoDay(next, 2)).toBe(false);
    });

    it("editar el día después de ajustarlo retira «Deshacer»", () => {
      const next = adjusted(initialEditorState([monday], "edit"));
      const moved = editorReducer(next, { type: "move", key: "new-1", weekday: 1, start: "10:00" });

      expect(canUndoDay(moved, 1)).toBe(false);
    });

    it("«undoDay» devuelve las franjas anteriores con claves nuevas y sin dejar el ajuste", () => {
      const next = adjusted(initialEditorState([monday], "edit"));
      const undone = editorReducer(next, { type: "undoDay", weekday: 1 });

      expect(undone.drafts.map(({ weekday, start, end }) => ({ weekday, start, end }))).toEqual([
        { weekday: 1, start: "09:00", end: "13:00" },
      ]);
      expect(new Set(undone.drafts.map((slot) => slot.key)).size).toBe(1);
      expect(canUndoDay(undone, 1)).toBe(false);
    });

    it("«clearAdjusted» deja de ofrecer «Deshacer» tras guardar", () => {
      const next = adjusted(initialEditorState([monday], "edit"));
      const cleared = editorReducer(next, { type: "clearAdjusted" });

      expect(canUndoDay(cleared, 1)).toBe(false);
      expect(cleared.drafts).toEqual(next.drafts);
    });
  });
});
