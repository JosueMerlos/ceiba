import { AlertDialog as AlertDialogPrimitive, Dialog as DialogPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { useFocusOnChange } from "../lib/use-focus-on-change";
import { buttonVariants } from "./button";

const OVERLAY =
  "fixed inset-0 z-50 bg-foreground/45 data-[state=open]:animate-in data-[state=open]:fade-in-0";
const SHEET =
  "fixed inset-x-0 bottom-0 z-50 grid max-h-[calc(100dvh-2rem)] gap-3.5 overflow-y-auto rounded-t-[20px] bg-popover px-4 pt-5 pb-4 text-popover-foreground shadow-lg data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom";
const TITLE = "font-display text-xl leading-snug font-semibold";
const ACTION = "h-[52px] rounded-xl text-base font-bold";

interface BottomSheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  className?: string;
  /** The little bar that says the panel came up from the edge. */
  handle?: boolean;
  children: ReactNode;
}

/** A panel that rises from the bottom of a phone screen to edit one small thing (a time slot) without leaving the page. */
function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  className,
  handle,
  children,
}: BottomSheetProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={OVERLAY} />
        <DialogPrimitive.Content
          data-slot="bottom-sheet"
          className={cn(SHEET, className)}
          // Radix warns about a missing description unless the attribute is explicitly absent.
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          {handle ? (
            <span
              aria-hidden="true"
              className="h-1 w-10 justify-self-center rounded-full bg-input"
            />
          ) : null}
          <DialogPrimitive.Title className={TITLE}>{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="text-muted-foreground">
              {description}
            </DialogPrimitive.Description>
          ) : null}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

interface ConfirmSheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm(): void;
}

/** ConfirmDialog's phone form: the question rises from the bottom with the destructive answer first, at thumb reach. */
function ConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
}: ConfirmSheetProps) {
  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={OVERLAY} />
        <AlertDialogPrimitive.Content data-slot="confirm-sheet" className={SHEET}>
          <AlertDialogPrimitive.Title className={TITLE}>{title}</AlertDialogPrimitive.Title>
          <AlertDialogPrimitive.Description className="text-muted-foreground">
            {description}
          </AlertDialogPrimitive.Description>
          <AlertDialogPrimitive.Action
            className={cn(buttonVariants({ variant: "destructive" }), ACTION)}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogPrimitive.Action>
          <AlertDialogPrimitive.Cancel
            className={cn(buttonVariants({ variant: "outline" }), ACTION, "font-semibold")}
          >
            {cancelLabel}
          </AlertDialogPrimitive.Cancel>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

interface ActionSheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description: ReactNode;
  cancelLabel: string;
  /** The answers besides Cancel, first at thumb reach; each decides when the sheet closes. */
  actions: ReactNode;
  /** An answer is in flight: Cancel, Escape and dismissing wait for it, so its outcome is never lost behind a closed dialog. */
  busy?: boolean;
  /** What the dialog is asking now; when it changes while open, focus moves to the new title. */
  step?: string;
}

/** ActionDialog's phone form: the answers stack full width from the bottom, Cancel last. */
function ActionSheet({
  open,
  onOpenChange,
  title,
  description,
  cancelLabel,
  actions,
  busy = false,
  step,
}: ActionSheetProps) {
  const titleRef = useFocusOnChange<HTMLHeadingElement>(step, open);
  return (
    <AlertDialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (next || !busy) onOpenChange(next);
      }}
    >
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={OVERLAY} />
        <AlertDialogPrimitive.Content
          data-slot="action-sheet"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          className={SHEET}
        >
          <AlertDialogPrimitive.Title
            ref={titleRef}
            tabIndex={-1}
            className={cn(TITLE, "outline-none")}
          >
            {title}
          </AlertDialogPrimitive.Title>
          <AlertDialogPrimitive.Description asChild>
            <div className="text-foreground/85">{description}</div>
          </AlertDialogPrimitive.Description>
          <div className="grid gap-2 pt-1 [&>button]:h-[52px] [&>button]:w-full [&>button]:rounded-xl [&>button]:text-base [&>button]:font-bold">
            {actions}
          </div>
          <AlertDialogPrimitive.Cancel
            disabled={busy}
            className={cn(buttonVariants({ variant: "outline" }), ACTION, "font-semibold")}
          >
            {cancelLabel}
          </AlertDialogPrimitive.Cancel>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

export { ActionSheet, BottomSheet, ConfirmSheet };
export type { ActionSheetProps, BottomSheetProps, ConfirmSheetProps };
