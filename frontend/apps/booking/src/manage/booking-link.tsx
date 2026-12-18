import type { ReactNode } from "react";
import { bookingPath } from "../slug";

/**
 * To the company's booking page, for a fresh booking. Without a referrer: between pages of one origin the browser would
 * send this page's whole URL, which carries the link's token.
 */
export function BookingLink({
  slug,
  label,
  className,
  children,
}: {
  slug: string;
  /** The accessible name, when the visible text does not say where it leads. */
  label?: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <a href={bookingPath(slug)} rel="noreferrer" aria-label={label} className={className}>
      {children}
    </a>
  );
}
