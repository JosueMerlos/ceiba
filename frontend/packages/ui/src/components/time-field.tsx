import { Check, Clock } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { flushSync } from "react-dom";
import {
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type Ref,
} from "react";
import { clockOptions, clockToMinutes, parseClock } from "../lib/clock";
import { cn } from "../lib/cn";
import { usePortalContainer } from "../lib/portal-container";

const optionIdOf = (inputId: string, clock: string) => `${inputId}-${clock.replace(":", "")}`;

interface TimeFieldProps extends Pick<
  ComponentProps<"input">,
  "id" | "name" | "disabled" | "aria-label" | "aria-describedby" | "aria-labelledby"
> {
  /** Branch wall-clock time, "HH:mm"; "" when empty. */
  value: string;
  onChange(value: string): void;
  onBlur?(): void;
  /** How a "HH:mm" reads in the panel ("9:00 a. m."); the app passes the one from its i18n package. */
  formatClock(clock: string): string;
  /** Accessible name of the list of times. */
  listLabel: string;
  min?: string;
  max?: string;
  /** Minutes between the listed times; anything in range can still be typed. */
  step?: number;
  /** The listed times, instead of every `step` minutes. */
  options?: readonly string[];
  /** Which typed times are taken, on top of `min` and `max`; the rest are marked as out of range. */
  allows?(clock: string): boolean;
  /** A list as wide as the field with taller rows, for a form used with the finger. */
  compactList?: boolean;
  "aria-invalid"?: boolean | "true" | "false";
  className?: string;
  /** `inline`: the time reads as bold text inside a pill (a schedule row), with no box or clock; it opens the same list. */
  variant?: "field" | "inline";
  ref?: Ref<HTMLInputElement>;
}

/**
 * Time input: type it ("9", "930p", "2:15 p. m.") or pick it from a list every `step` minutes. Implements the
 * WAI-ARIA combobox: arrows move the active option, Enter or leaving the field commits. Invalid or out-of-range text
 * stays on screen, marked, and empties the value so the form's validation blocks the save; Escape restores the time
 * there was before typing.
 */
function TimeField({
  value,
  onChange,
  onBlur,
  formatClock,
  listLabel,
  min = "00:00",
  max = "23:59",
  step = 15,
  options: given,
  allows,
  compactList = false,
  id,
  className,
  disabled,
  variant = "field",
  ref,
  "aria-invalid": ariaInvalid,
  ...aria
}: TimeFieldProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const listId = `${inputId}-list`;
  const every = useMemo(() => clockOptions(min, max, step), [min, max, step]);
  const options = given ?? every;
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // The last value this field emitted: any other change of `value` comes from outside (a form reset) and drops the draft.
  const [emitted, setEmitted] = useState<string | null>(null);
  const [synced, setSynced] = useState(value);
  // The value when typing started: what Escape goes back to.
  const [beforeDraft, setBeforeDraft] = useState(value);
  const portalContainer = usePortalContainer();

  if (value !== synced) {
    setSynced(value);
    if (value !== emitted) {
      setDraft(null);
      setInvalid(false);
    }
    // Only the echo of the latest emission is ours; a later equal value comes from outside.
    setEmitted(null);
  }
  // The list can shrink (a new min/max) while an option far down is active.
  const activeOption = open && active >= 0 ? options[active] : undefined;

  const optionId = (clock: string) => optionIdOf(inputId, clock);
  // The current value, or the first listed time after it when it falls between steps.
  const anchorIndex = () => {
    if (!value) return -1;
    const minutes = clockToMinutes(value);
    return options.findIndex((option) => clockToMinutes(option) >= minutes);
  };

  useEffect(() => {
    if (!activeOption) return;
    document
      .getElementById(optionIdOf(inputId, activeOption))
      ?.scrollIntoView({ block: "nearest" });
  }, [activeOption, inputId]);

  function emit(next: string) {
    setEmitted(next);
    onChange(next);
  }

  function choose(clock: string) {
    setDraft(null);
    setInvalid(false);
    setOpen(false);
    if (clock !== value) emit(clock);
  }

  function commitDraft() {
    if (draft === null) return;
    if (draft.trim() === "") {
      setDraft(null);
      setInvalid(false);
      if (value !== "") emit("");
      return;
    }
    const clock = parseClock(draft);
    const inRange =
      clock !== null &&
      clockToMinutes(clock) >= clockToMinutes(min) &&
      clockToMinutes(clock) <= clockToMinutes(max) &&
      (allows?.(clock) ?? true);
    if (!inRange) {
      // The text stays on screen to be fixed, but the form must not keep the previous time while the field shows
      // something else: an empty value fails its validation and blocks the save.
      setInvalid(true);
      if (value !== "") emit("");
      return;
    }
    choose(clock);
  }

  // A click elsewhere commits what is typed BEFORE anything reacts to that click (a modal deciding whether it may
  // close without asking checks its dirty state on the same pointerdown, earlier than this input's blur).
  const commitOnOutsidePointer = useEffectEvent((event: PointerEvent) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    const field = document.getElementById(inputId)?.parentElement;
    if (field?.contains(target) || document.getElementById(listId)?.contains(target)) return;
    flushSync(commitDraft);
  });
  const editing = draft !== null;
  useEffect(() => {
    if (!editing) return;
    document.addEventListener("pointerdown", commitOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", commitOnOutsidePointer, true);
  }, [editing]);

  function openAt(index: number) {
    setOpen(true);
    setActive(Math.max(0, Math.min(options.length - 1, index)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        if (activeOption) {
          openAt(active + delta);
        } else {
          // Clamped by openAt: with no value (-1) either arrow lands on the first option.
          openAt(anchorIndex() + delta);
        }
        break;
      }
      case "Enter":
        if (activeOption) {
          event.preventDefault();
          choose(activeOption);
        } else if (draft !== null) {
          event.preventDefault();
          commitDraft();
        }
        break;
      case "Escape":
        // Closes the list first, then cancels what was typed; a dialog around the field must stay open meanwhile.
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        } else if (draft !== null) {
          event.preventDefault();
          event.stopPropagation();
          setDraft(null);
          setInvalid(false);
          if (value !== beforeDraft) emit(beforeDraft);
        }
        break;
    }
  }

  const shown = draft ?? (value ? formatClock(value) : "");
  const inline = variant === "inline";
  const markedInvalid = invalid || ariaInvalid === true || ariaInvalid === "true";

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor asChild>
        <div
          data-slot="time-field"
          data-variant={variant}
          className={cn("relative min-w-0", className)}
        >
          {inline ? null : (
            <Clock
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
          )}
          <input
            ref={ref}
            id={inputId}
            type="text"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="none"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={activeOption ? optionId(activeOption) : undefined}
            data-editing={editing || undefined}
            aria-invalid={markedInvalid || undefined}
            disabled={disabled}
            value={shown}
            onChange={(event) => {
              if (draft === null) setBeforeDraft(value);
              setDraft(event.target.value);
              setInvalid(false);
              // What is typed wins over the highlighted option until the arrows are used again.
              setActive(-1);
            }}
            onClick={() => {
              if (!open) openAt(anchorIndex());
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              commitDraft();
              setOpen(false);
              onBlur?.();
            }}
            // Inline, the width follows the time on screen ("9:00 a. m." is narrower than "12:30 p. m.").
            size={inline ? Math.max(shown.length, 4) : undefined}
            className={cn(
              inline
                ? "h-6 w-auto min-w-0 cursor-pointer rounded-md bg-transparent px-0.5 font-semibold tabular-nums outline-none [field-sizing:content] focus-visible:ring-2 focus-visible:ring-ring aria-invalid:text-destructive"
                : cn(
                    "flex h-(--input-height) w-full min-w-0 rounded-(--input-radius) border border-(--input-border) bg-card pr-3 pl-9 text-base tabular-nums shadow-xs transition-colors outline-none md:text-sm",
                    "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
                    "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
                  ),
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
            {...aria}
          />
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal container={portalContainer}>
        <PopoverPrimitive.Content
          asChild
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target === document.getElementById(inputId)) event.preventDefault();
          }}
        >
          <ul
            id={listId}
            role="listbox"
            aria-label={listLabel}
            data-slot="time-field-list"
            className={cn(
              "z-50 grid w-(--radix-popover-trigger-width) gap-0.5 overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none",
              compactList ? "max-h-52 sm:max-h-54" : "max-h-64 min-w-40",
            )}
          >
            {options.map((clock, index) => {
              const selected = clock === value;
              return (
                <li
                  key={clock}
                  id={optionId(clock)}
                  role="option"
                  aria-selected={selected}
                  data-active={index === active || undefined}
                  // Keeps focus in the input, so its blur does not commit the typed text first.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(clock)}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 text-sm tabular-nums",
                    compactList ? "h-10" : "h-8",
                    "data-active:bg-accent data-active:text-accent-foreground",
                    selected && "font-semibold text-primary",
                  )}
                >
                  {formatClock(clock)}
                  {compactList ? null : (
                    <Check
                      aria-hidden="true"
                      className={cn("size-4", selected ? "visible" : "invisible")}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

export { TimeField };
export type { TimeFieldProps };
