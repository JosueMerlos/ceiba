import {
  addSlotTo,
  copyDay,
  reopenedDay,
  moveSlot,
  resizeEnd,
  resizeStart,
  slotProblem,
  type SlotDraft,
} from "../../lib/schedule";
import type { BranchBounds } from "../../lib/effective-schedule";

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
  /** The week as it was when editing began: switching a day back on restores its slots from here. */
  entry: SlotDraft[];
  /** Days adjusted with «Ajustar»: the ranges they had, to undo while the day still shows the adjusted result. */
  adjusted: Partial<Record<number, AdjustedDay>>;
  /** Counter behind the keys of new slots (UI keys only: the server gives new ids on every replace). */
  lastKey: number;
}

/** What «Ajustar» left behind for a day: the ranges it had and the ones it now shows. */
interface AdjustedDay {
  before: Array<Omit<SlotDraft, "key">>;
  signature: string;
}

export type EditorAction =
  | { type: "edit" }
  | { type: "reset"; drafts: SlotDraft[]; mode: EditorMode }
  | { type: "add"; weekday: number; bounds?: BranchBounds | null }
  | { type: "create"; weekday: number; start: string; end: string }
  | { type: "move"; key: string; weekday: number; start: string }
  | { type: "resizeStart"; key: string; start: string }
  | { type: "resizeEnd"; key: string; end: string }
  | { type: "toggleDay"; weekday: number; on: boolean; bounds?: BranchBounds | null }
  /** The day becomes exactly these ranges (clipped to the branch): what «Ajustar» applies. */
  | { type: "replaceDay"; weekday: number; slots: readonly Omit<SlotDraft, "key">[] }
  /** Brings back the ranges the day had before «Ajustar», while it still shows the adjusted result. */
  | { type: "undoDay"; weekday: number }
  /** A save went through: there is no adjustment left to undo. */
  | { type: "clearAdjusted" }
  /** A range picked in the list editor, kept as chosen: the validation says when it is reversed. */
  | { type: "change"; key: string; start: string; end: string }
  | { type: "remove"; key: string }
  /** The whole week becomes these ranges (another week copied in); the entry week stays as it was. */
  | { type: "replace"; slots: readonly Omit<SlotDraft, "key">[] }
  | { type: "askCopy"; weekday: number | null }
  /** From the day asked about with `askCopy`, or straight from `from`. */
  | { type: "copy"; targets: readonly number[]; from?: number }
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
  entry: drafts,
  mode,
  attempted: false,
  saving: false,
  popover: null,
  copyFrom: null,
  confirmingClosed: false,
  adjusted: {},
  lastKey: 0,
});

/** The ranges of one day as a comparable string: whether the day still shows what «Ajustar» left. */
const daySignature = (slots: readonly Pick<SlotDraft, "start" | "end">[]) =>
  slots
    .map(({ start, end }) => `${start}-${end}`)
    .sort()
    .join(",");

/** Whether «Deshacer» is offered for the day: it was adjusted and still shows the adjusted ranges. */
export function canUndoDay(state: EditorState, weekday: number): boolean {
  const adjusted = state.adjusted[weekday];
  return (
    adjusted !== undefined &&
    daySignature(state.drafts.filter((slot) => slot.weekday === weekday)) === adjusted.signature
  );
}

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

/** The drafts with one weekday's slots replaced by fresh-keyed ones. */
function withDay(
  state: EditorState,
  weekday: number,
  ranges: (newKey: () => string) => SlotDraft[],
): Pick<EditorState, "drafts" | "lastKey"> {
  let lastKey = state.lastKey;
  const others = state.drafts.filter((slot) => slot.weekday !== weekday);
  return { drafts: [...others, ...ranges(() => `new-${++lastKey}`)], lastKey };
}

function withNewKey(state: EditorState, build: (key: string) => SlotDraft[]): EditorState {
  const lastKey = state.lastKey + 1;
  return { ...state, lastKey, drafts: build(`new-${lastKey}`) };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "edit":
      return { ...state, mode: "edit", entry: state.drafts };
    case "reset":
      return { ...initialEditorState(action.drafts, action.mode), lastKey: state.lastKey };
    case "add":
      return withNewKey(state, (key) =>
        addSlotTo(state.drafts, action.weekday, key, action.bounds),
      );
    case "create": {
      const { weekday, start, end } = action;
      return withNewKey(state, (key) => [...state.drafts, { key, weekday, start, end }]);
    }
    case "move":
      return { ...state, drafts: moveSlot(state.drafts, action.key, action.weekday, action.start) };
    case "resizeStart":
      return { ...state, drafts: resizeStart(state.drafts, action.key, action.start) };
    case "resizeEnd":
      return { ...state, drafts: resizeEnd(state.drafts, action.key, action.end) };
    case "toggleDay": {
      if (!action.on) {
        const others = state.drafts.filter((slot) => slot.weekday !== action.weekday);
        return { ...state, drafts: others, popover: null };
      }
      return {
        ...state,
        ...withDay(state, action.weekday, (newKey) =>
          reopenedDay(state.entry, action.weekday, newKey, action.bounds),
        ),
      };
    }
    case "replaceDay": {
      const before = state.drafts
        .filter((slot) => slot.weekday === action.weekday)
        .map(({ weekday, start, end }) => ({ weekday, start, end }));
      return {
        ...state,
        ...withDay(state, action.weekday, (newKey) =>
          action.slots.map((slot) => ({ ...slot, key: newKey() })),
        ),
        popover: null,
        adjusted: {
          ...state.adjusted,
          [action.weekday]: { before, signature: daySignature(action.slots) },
        },
      };
    }
    case "undoDay": {
      const adjusted = state.adjusted[action.weekday];
      if (!adjusted) return state;
      const remaining = { ...state.adjusted };
      delete remaining[action.weekday];
      return {
        ...state,
        ...withDay(state, action.weekday, (newKey) =>
          adjusted.before.map((slot) => ({ ...slot, key: newKey() })),
        ),
        popover: null,
        adjusted: remaining,
      };
    }
    case "clearAdjusted":
      return { ...state, adjusted: {} };
    case "change": {
      const { key, start, end } = action;
      return {
        ...state,
        drafts: state.drafts.map((slot) => (slot.key === key ? { ...slot, start, end } : slot)),
      };
    }
    case "remove":
      return { ...state, drafts: state.drafts.filter((slot) => slot.key !== action.key) };
    case "replace": {
      let lastKey = state.lastKey;
      const drafts = action.slots.map((slot) => ({ ...slot, key: `new-${++lastKey}` }));
      return { ...state, drafts, lastKey, popover: null, copyFrom: null, adjusted: {} };
    }
    // A range being fixed in the popover stays until it is valid, removed or dropped with Escape.
    case "askCopy":
      if (popoverProblem(state.popover)) return state;
      return { ...state, copyFrom: action.weekday, popover: null };
    case "copy": {
      const from = action.from ?? state.copyFrom;
      if (from === null || popoverProblem(state.popover)) return state;
      let lastKey = state.lastKey;
      const drafts = copyDay(state.drafts, from, action.targets, () => `new-${++lastKey}`);
      return { ...state, drafts, lastKey, copyFrom: null, popover: null };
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
      return {
        ...state,
        saving: false,
        attempted: false,
        popover: null,
        mode: action.mode,
        adjusted: {},
      };
    case "saveFailed":
      return { ...state, saving: false };
  }
}
