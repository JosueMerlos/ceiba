import type { Branding } from "@ceiba/api-client";
import { initials } from "../flow/model";

/** The company's logo, or its initials on the brand tint when it has none. Decorative: the name is always beside it. */
export function CompanyLogo({
  name,
  branding,
  size = "lg",
}: {
  name: string;
  branding: Branding;
  size?: "sm" | "lg";
}) {
  const box =
    size === "lg" ? "size-12 rounded-[14px] text-[17px]" : "size-8 rounded-[10px] text-xs";
  const logo = branding.assets.logo;
  if (logo?.x1) {
    return (
      <img
        src={logo.x1}
        srcSet={logo.x2 ? `${logo.x1} 1x, ${logo.x2} 2x` : undefined}
        alt=""
        className={`${box} shrink-0 object-contain`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} grid shrink-0 place-items-center bg-primary/10 font-display font-bold text-primary`}
    >
      {initials(branding.brand_name ?? name)}
    </span>
  );
}
