import { Dialog, DialogContent, DialogTitle } from "@ceiba/ui";
import type { ReactNode } from "react";

/** A dialog anchored to the bottom edge, the way a phone shows a short choice. */
export function BottomSheet({
  open,
  title,
  closeLabel,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        closeLabel={closeLabel}
        aria-describedby={undefined}
        className="top-auto bottom-0 left-0 max-h-[82dvh] max-w-none translate-x-0 translate-y-0 gap-3 rounded-t-[20px] rounded-b-none border-0 px-4 pt-2 pb-5 sm:left-1/2 sm:max-w-md sm:-translate-x-1/2"
        closeClassName="hidden"
      >
        <span aria-hidden="true" className="h-1 w-10 justify-self-center rounded-full bg-border" />
        <DialogTitle className="mt-1 text-lg font-bold">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
