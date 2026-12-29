import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** The avatar of a record's header: a circle for people, a rounded square for things. */
function RecordAvatar({
  children,
  shape = "round",
  large = false,
  ...props
}: {
  children: ReactNode;
  shape?: "round" | "square";
  large?: boolean;
  "data-slot"?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center bg-accent text-sm font-bold text-accent-foreground [&_svg]:size-4",
        large ? "size-11" : "size-10",
        shape === "square" ? "rounded-xl" : "rounded-full",
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export { RecordAvatar };
