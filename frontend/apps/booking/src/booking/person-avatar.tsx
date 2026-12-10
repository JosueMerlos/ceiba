import { initials } from "../flow/model";

const SIZES = {
  sm: "size-7 text-[11px]",
  md: "size-10 text-sm",
  lg: "size-12 text-[15px]",
} as const;

/** Initials in a circle; the name is always written next to it, so the circle stays out of the accessible text. */
const TONES = {
  brand: "bg-primary/10 text-primary",
  muted: "bg-muted text-foreground",
  selected: "bg-primary text-primary-foreground",
} as const;

export function PersonAvatar({
  name,
  size = "md",
  tone = "brand",
}: {
  name: string;
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-bold ${SIZES[size]} ${TONES[tone]}`}
    >
      {initials(name)}
    </span>
  );
}
