import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

const HEX = /^#[0-9a-fA-F]{6}$/;

interface ColorFieldProps extends Omit<ComponentProps<"input">, "type" | "value" | "onChange"> {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible name of the native picker (the hex field is named by the surrounding label). */
  pickerLabel: string;
  /** What the swatch shows while the text is not a complete color (any CSS color). */
  fallbackColor: string;
}

/**
 * A color as a hex text field with a swatch that opens the native picker. The text field is the source of truth (it
 * accepts partial input while typing); the picker only mirrors it when it holds a complete #RRGGBB. Props such as `id`
 * and `aria-*` go to the text field, so it composes with `FormControl`.
 */
function ColorField({
  value,
  onValueChange,
  pickerLabel,
  fallbackColor,
  className,
  disabled,
  ...props
}: ColorFieldProps) {
  const valid = HEX.test(value);
  return (
    <div
      data-slot="color-field"
      className={cn(
        "flex h-(--input-height) items-center gap-2.5 rounded-(--input-radius) border border-(--input-border) bg-card px-2.5 shadow-xs transition-colors",
        "has-[[type=text]:focus-visible]:border-ring has-[[type=text]:focus-visible]:ring-3 has-[[type=text]:focus-visible]:ring-ring/30",
        "has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/20",
        disabled && "opacity-50",
        className,
      )}
    >
      <span
        data-slot="color-swatch"
        className="relative size-6 shrink-0 rounded-md ring-1 ring-foreground/15 ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
        style={{ backgroundColor: valid ? value : fallbackColor }}
      >
        {/* Transparent and larger than the swatch it covers, so the touch target is comfortable. */}
        <input
          type="color"
          aria-label={pickerLabel}
          value={valid ? value.toLowerCase() : "#000000"}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value.toUpperCase())}
          className="absolute -inset-2.5 size-11 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </span>
      <input
        {...props}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(event) => onValueChange(event.target.value)}
        maxLength={7}
        spellCheck={false}
        autoCapitalize="characters"
        autoComplete="off"
        className="w-full min-w-0 bg-transparent text-base uppercase tabular-nums outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed md:text-[0.9375rem]"
      />
    </div>
  );
}

export { ColorField };
export type { ColorFieldProps };
