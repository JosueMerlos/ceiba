import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { useFocusOnChange } from "../lib/use-focus-on-change";
import { buttonVariants } from "./button";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm(): void;
}

/** A blocking yes/no question (e.g. discard unsaved changes). Cancel keeps focus and state where they were. */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialogPrimitive.Content
          data-slot="confirm-dialog"
          className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-(--dialog-radius) border bg-popover p-6 text-popover-foreground shadow-lg sm:max-w-sm"
        >
          <div className="grid gap-1.5">
            <AlertDialogPrimitive.Title className="font-display text-lg leading-snug font-semibold">
              {title}
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description className="text-sm text-muted-foreground">
              {description}
            </AlertDialogPrimitive.Description>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogPrimitive.Cancel className={buttonVariants({ variant: "outline" })}>
              {cancelLabel}
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action
              className={buttonVariants({ variant: "destructive" })}
              onClick={onConfirm}
            >
              {confirmLabel}
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

interface ActionDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  /** Block content (a list of what will happen), not only a sentence. */
  description: ReactNode;
  cancelLabel: string;
  /** The answers besides Cancel, as buttons; they do not close the dialog by themselves, so one can stay pending. */
  actions: ReactNode;
  /** An answer is in flight: Cancel, Escape and dismissing wait for it, so its outcome is never lost behind a closed dialog. */
  busy?: boolean;
  /** What the dialog is asking now; when it changes while open, focus moves to the new title. */
  step?: string;
  /** Restyles for a screen whose design differs: the box, its title and the Cancel button. */
  className?: string;
  titleClassName?: string;
  cancelClassName?: string;
}

/**
 * A blocking question with more than a yes/no: several answers, or one whose request may change what the dialog says
 * (an archive the server refuses). Cancel closes it; every other answer decides when it closes.
 */
function ActionDialog({
  open,
  onOpenChange,
  title,
  description,
  cancelLabel,
  actions,
  busy = false,
  step,
  className,
  titleClassName,
  cancelClassName,
}: ActionDialogProps) {
  const titleRef = useFocusOnChange<HTMLHeadingElement>(step, open);
  return (
    <AlertDialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (next || !busy) onOpenChange(next);
      }}
    >
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertDialogPrimitive.Content
          data-slot="action-dialog"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto border bg-popover p-6 text-popover-foreground shadow-lg",
            "gap-5 rounded-(--dialog-radius) sm:max-w-[460px]",
            className,
          )}
        >
          <div className="grid gap-3">
            <AlertDialogPrimitive.Title
              ref={titleRef}
              tabIndex={-1}
              className={cn(
                "font-display text-xl leading-snug font-semibold outline-none",
                titleClassName,
              )}
            >
              {title}
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description asChild>
              <div className="text-sm text-foreground/85">{description}</div>
            </AlertDialogPrimitive.Description>
          </div>
          <div className="flex flex-col-reverse flex-wrap gap-2 sm:flex-row sm:justify-end">
            <AlertDialogPrimitive.Cancel
              disabled={busy}
              className={cn(buttonVariants({ variant: "outline" }), cancelClassName)}
            >
              {cancelLabel}
            </AlertDialogPrimitive.Cancel>
            {actions}
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

export { ActionDialog, ConfirmDialog };
export type { ActionDialogProps, ConfirmDialogProps };
