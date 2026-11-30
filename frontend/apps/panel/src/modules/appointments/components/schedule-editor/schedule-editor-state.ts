import {
  addSlotTo,
  copyDay,
  moveSlot,
  resizeSlot,
  slotProblem,
  type SlotDraft,
} from "../../lib/schedule";

export type EditorMode = "read" | "edit";

/** The block being adjusted in the popover: its own times reach the week only once they are a usable range. */
export interface PopoverDraft {
  key: string;
  start: string;
  end: string;
  /** Where the block was on screen when it was opened. */
  anchor: DOMRect;
}

export interface EditorState {
  drafts: SlotDraft[];
  mode: EditorMode;
  /** A save was tried: from then on the problems are shown. */
  attempted: boolean;
  saving: boolean;
  popover: PopoverDraft | null;
  /** The weekday whose hours are being copied. */
  copyFrom: number | null;
  confirmingClosed: boolean;
  /** Counter behind the keys of new slots (UI keys only: the server gives new ids on every replace). */
  lastKey: number;
}

export type EditorAction =
  | { type: "edit" }
  | { type: "reset"; drafts: SlotDraft[]; mode: EditorMode }
  | { type: "add"; weekday: number }
  | { type: "create"; weekday: number; start: string; end: string }
  | { type: "move"; key: string; weekday: number; start: string }
  | { type: "resize"; key: string; end: string }
  | { type: "askCopy"; weekday: number | null }
  | { type: "copy"; targets: readonly number[] }
  | { type: "open"; key: string; anchor: DOMRect }
  | { type: "popoverChange"; start: string; end: string }
  | { type: "popoverCommit" }
  | { type: "popoverRemove" }
  | { type: "popoverClose" }
  | { type: "attempt" }
  | { type: "confirmClosed"; open: boolean }
  | { type: "saving" }
  | { type: "saved"; mode: EditorMode }
  | { type: "saveFailed" };

export const initialEditorState = (drafts: SlotDraft[], mode: EditorMode): EditorState => ({
  drafts,
  mode,
  attempted: false,
  saving: false,
  popover: null,
  copyFrom: null,
  confirmingClosed: false,
  lastKey: 0,
});

/** The popover's range problem, if any: while there is one, it can neither be committed nor saved over. */
export const popoverProblem = (popover: PopoverDraft | null) =>
  popover ? slotProblem(popover) : null;

/** The week with the popover's range applied, when it is a usable one: what a save right now must send. */
export function draftsWithPopover(drafts: SlotDraft[], popover: PopoverDraft | null): SlotDraft[] {
  if (!popover || popoverProblem(popover)) return drafts;
  return drafts.map((slot) =>
    slot.key === popover.key ? { ...slot, start: popover.start, end: popover.end } : slot,
  );
}

function withNewKey(state: EditorState, build: (key: string) => SlotDraft[]): EditorState {
  const lastKey = state.lastKey + 1;
  return { ...state, lastKey, drafts: build(`new-${lastKey}`) };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "edit":
      return { ...state, mode: "edit" };
    case "reset":
      return { ...initialEditorState(action.drafts, action.mode), lastKey: state.lastKey };
    case "add":
      return withNewKey(state, (key) => addSlotTo(state.drafts, action.weekday, key));
    case "create": {
      const { weekday, start, end } = action;
      return withNewKey(state, (key) => [...state.drafts, { key, weekday, start, end }]);
    }
    case "move":
      return { ...state, drafts: moveSlot(state.drafts, action.key, action.weekday, action.start) };
    case "resize":
      return { ...state, drafts: resizeSlot(state.drafts, action.key, action.end) };
    // A range being fixed in the popover stays until it is valid, removed or dropped with Escape.
    case "askCopy":
      if (popoverProblem(state.popover)) return state;
      return { ...state, copyFrom: action.weekday, popover: null };
    case "copy": {
      if (state.copyFrom === null) return state;
      let lastKey = state.lastKey;
      const drafts = copyDay(
        state.drafts,
        state.copyFrom,
        action.targets,
        () => `new-${++lastKey}`,
      );
      return { ...state, drafts, lastKey, copyFrom: null };
    }
    case "open": {
      if (popoverProblem(state.popover)) return state;
      const slot = state.drafts.find((item) => item.key === action.key);
      if (!slot) return state;
      const { key, start, end } = slot;
      return { ...state, copyFrom: null, popover: { key, start, end, anchor: action.anchor } };
    }
    case "popoverChange":
      return state.popover
        ? { ...state, popover: { ...state.popover, start: action.start, end: action.end } }
        : state;
    case "popoverCommit": {
      const { popover } = state;
      if (!popover || popoverProblem(popover)) return state;
      return { ...state, drafts: draftsWithPopover(state.drafts, popover), popover: null };
    }
    case "popoverRemove": {
      const { popover } = state;
      if (!popover) return state;
      return {
        ...state,
        drafts: state.drafts.filter((slot) => slot.key !== popover.key),
        popover: null,
      };
    }
    case "popoverClose":
      return { ...state, popover: null };
    case "attempt":
      return { ...state, attempted: true };
    case "confirmClosed":
      return { ...state, confirmingClosed: action.open };
    case "saving":
      return { ...state, saving: true, confirmingClosed: false };
    case "saved":
      return { ...state, saving: false, attempted: false, popover: null, mode: action.mode };
    case "saveFailed":
      return { ...state, saving: false };
  }
}
