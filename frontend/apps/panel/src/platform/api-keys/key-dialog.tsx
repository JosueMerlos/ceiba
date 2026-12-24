import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@ceiba/ui";
import type { ReactNode } from "react";

export const ACTION = "h-11 rounded-xl px-4.5 font-bold";

/** The box every key dialog shares: no X, so it closes by one of its answers (or Escape, when `onClose` allows it). */
export function KeyDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={false}
        aria-describedby={undefined}
        overlayClassName="bg-foreground/32 backdrop-blur-none"
        className="rounded-[18px] text-sm sm:max-w-135"
      >
        <DialogHeader className="pr-0">
          <DialogTitle className="text-[1.375rem]">{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
