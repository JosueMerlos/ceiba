import { describe, expect, it } from "vitest";
import type { SlotDraft } from "../../lib/schedule";
import {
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

  it("copiar sin un día de origen no hace nada", () => {
    const state = initialEditorState([monday], "edit");

    expect(editorReducer(state, { type: "copy", targets: [2] })).toBe(state);
  });
});
