import { type ReactNode, useEffect, useId, useRef } from "react";

/**
 * A native modal dialog anchored to the bottom edge, the way a phone shows a short choice; from 1024 px it opens centered,
 * as a computer shows one. Native on purpose: the browser
 * traps focus, closes on Escape and makes the page inert without injecting a <style> element, which the page's
 * Content-Security-Policy would block.
 */
export function BottomSheet({
  open,
  title,
  onClose,
  children,
  role,
  describedBy,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** "alertdialog" for a choice that cannot be undone. */
  role?: "alertdialog";
  /** The id of the element inside `children` that explains the choice. */
  describedBy?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      role={role}
      onClose={onClose}
      // A tap on the backdrop lands on the <dialog> itself; taps on the sheet land on its content.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="booking-sheet m-0 mt-auto max-h-[82dvh] w-full max-w-none bg-transparent p-0 text-foreground sm:mx-auto sm:max-w-md lg:m-auto lg:max-w-[440px]"
    >
      {open && (
        <div className="flex flex-col gap-3 rounded-t-[20px] bg-background px-4 pt-2 pb-5 lg:rounded-[20px] lg:px-5 lg:pt-5">
          <span
            aria-hidden="true"
            className="h-1 w-10 self-center rounded-full bg-border lg:hidden"
          />
          <h2 id={titleId} className="m-0 mt-1 text-lg font-bold lg:mt-0">
            {title}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
