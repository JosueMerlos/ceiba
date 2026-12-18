import type { ChangeEvent, ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button, buttonVariants } from "./button";

interface FileDropProps extends Pick<
  ComponentProps<"input">,
  "ref" | "id" | "accept" | "disabled" | "aria-describedby" | "aria-invalid"
> {
  /** URL of what is currently chosen or saved (an object URL or a stored image); null = nothing. */
  previewUrl: string | null;
  previewAlt: string;
  chooseLabel: string;
  replaceLabel: string;
  removeLabel: string;
  /** Drawn in the thumbnail's place when there is no image (initials, an icon). Decorative. */
  placeholder: ReactNode;
  onSelect: (file: File) => void;
  onRemove: () => void;
  className?: string;
  /** What the image is: its title, help and error, between the thumbnail and the actions. */
  children?: ReactNode;
}

/**
 * Image chooser as a row: thumbnail, what it is, and its actions. The native file input stays in the tab order (visually
 * hidden) and the visible label shows its focus, so it works by keyboard without a custom widget.
 */
function FileDrop({
  previewUrl,
  previewAlt,
  chooseLabel,
  replaceLabel,
  removeLabel,
  placeholder,
  onSelect,
  onRemove,
  className,
  disabled,
  children,
  ...inputProps
}: FileDropProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared so choosing the same file again (e.g. after removing it) still fires a change.
    event.target.value = "";
    if (file) onSelect(file);
  };

  return (
    <div
      data-slot="file-drop"
      className={cn("flex flex-wrap items-center gap-x-3.5 gap-y-2.5", className)}
    >
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl">
        {previewUrl ? (
          <img src={previewUrl} alt={previewAlt} className="size-full object-contain" />
        ) : (
          placeholder
        )}
      </div>
      <div className="min-w-0 flex-[1_1_13.75rem]">{children}</div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label
          className={cn(
            buttonVariants({ variant: "outline" }),
            "relative cursor-pointer font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
            disabled && "pointer-events-none opacity-50",
          )}
        >
          <input
            {...inputProps}
            type="file"
            disabled={disabled}
            onChange={handleChange}
            className="sr-only"
          />
          {previewUrl ? replaceLabel : chooseLabel}
        </label>
        {previewUrl ? (
          <Button type="button" variant="ghost" disabled={disabled} onClick={onRemove}>
            {removeLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export { FileDrop };
export type { FileDropProps };
