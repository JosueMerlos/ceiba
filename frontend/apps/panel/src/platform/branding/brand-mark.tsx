import type { BrandVars } from "@ceiba/branding";
import { cn } from "@ceiba/ui";
import { shownColor } from "./branding-form";

// First and last word, as the booking page draws them; the panel's avatars take the first two words instead.
function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const last = words.length > 1 ? words.at(-1)![0]! : "";
  return `${words[0]?.[0] ?? ""}${last}`.toLocaleUpperCase("es-NI");
}

interface BrandMarkProps {
  name: string;
  /** The brand being edited. Read here and not from the tokens, which on the page hold the saved brand. */
  vars: BrandVars;
  className?: string;
}

/** The company's initials on its primary color: what stands for the logo while there is none. */
export function BrandMark({ name, vars, className }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="brand-mark"
      className={cn("grid shrink-0 place-items-center font-bold", className)}
      style={{
        backgroundColor: vars["--brand-primary"] ?? shownColor("primaryColor", ""),
        color: vars["--brand-primary-foreground"] ?? "var(--palette-kapok-0)",
        fontFamily: vars["--brand-font"] ?? "var(--palette-font-body)",
      }}
    >
      {brandInitials(name)}
    </span>
  );
}
