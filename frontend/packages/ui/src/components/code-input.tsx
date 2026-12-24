import { useImperativeHandle, useRef, type Ref } from "react";
import { cn } from "../lib/cn";

interface CodeInputHandle {
  /** Focuses the first box. */
  focus(): void;
}

interface CodeInputProps {
  length: number;
  /** The digits typed so far, without gaps. */
  value: string;
  onChange(value: string): void;
  /** Name of the group and of each box (translated by the app). */
  label: string;
  digitLabel(position: number): string;
  invalid?: boolean;
  disabled?: boolean;
  ref?: Ref<CodeInputHandle>;
}

const digitsOf = (text: string) => text.replace(/\D/g, "");

/** A numeric one-time code drawn as one box per digit. */
function CodeInput({
  length,
  value,
  onChange,
  label,
  digitLabel,
  invalid,
  disabled,
  ref,
}: CodeInputProps) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const focusBox = (index: number) =>
    boxes.current[Math.max(0, Math.min(index, length - 1))]?.focus();
  useImperativeHandle(ref, () => ({ focus: () => boxes.current[0]?.focus() }), []);

  // A browser or password manager may drop the whole code into one box: whatever arrives spreads from there.
  const type = (index: number, raw: string) => {
    const previous = value[index] ?? "";
    let typed = digitsOf(raw);
    if (raw === "") return onChange(value.slice(0, index) + value.slice(index + 1));
    if (!typed) return;
    if (previous && typed.length === 2) typed = typed.replace(previous, "");
    const start = Math.min(index, value.length);
    onChange((value.slice(0, start) + typed + value.slice(start + typed.length)).slice(0, length));
    focusBox(start + typed.length);
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-flow-col auto-cols-[minmax(0,1fr)] gap-2"
    >
      {Array.from({ length }, (_, index) => (
        <input
          key={index}
          ref={(node) => {
            boxes.current[index] = node;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={digitLabel(index + 1)}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          value={value[index] ?? ""}
          onChange={(event) => type(index, event.target.value)}
          onFocus={(event) => event.target.select()}
          onPaste={(event) => {
            event.preventDefault();
            const pasted = digitsOf(event.clipboardData.getData("text")).slice(0, length);
            if (!pasted) return;
            onChange(pasted);
            focusBox(pasted.length);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Backspace" || value[index] || index === 0) return;
            event.preventDefault();
            onChange(value.slice(0, index - 1));
            focusBox(index - 1);
          }}
          className={cn(
            "h-14 w-full min-w-0 rounded-(--input-radius) border border-(--input-border) bg-card text-center text-[1.375rem] font-bold outline-none",
            "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
            "aria-invalid:border-destructive disabled:opacity-50",
          )}
        />
      ))}
    </div>
  );
}

export { CodeInput };
export type { CodeInputHandle, CodeInputProps };
