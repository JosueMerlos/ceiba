import { ChevronLeft, X } from "lucide-react";
import { Dialog as DialogPrimitive, Tabs as TabsPrimitive } from "radix-ui";
import { useRef, useState, type ComponentProps } from "react";
import { cn } from "../lib/cn";
import { PortalContainerContext } from "../lib/portal-container";
import { ConfirmSheet } from "./bottom-sheet";
import { Button } from "./button";
import type { FormDialogProps } from "./form-dialog";

/** Wording only the full-screen form shows. Already translated by the app. */
interface FormScreenLabels {
  /** Badge next to the title while there are unsaved changes. */
  unsavedLabel: string;
  /** Footer button that leaves the form (asking first when there are changes). */
  cancelLabel: string;
  /** "Step 1 of 2" in the header of a creation flow. */
  stepCounter(step: number, total: number): string;
  leaveTitle: string;
  leaveDescription: string;
  leaveLabel: string;
  keepEditingLabel: string;
}

type FormScreenProps = FormDialogProps & {
  screenLabels: FormScreenLabels;
  /** A one-step form with unsaved changes: closing asks first. Tabs and steps carry their own `dirty`. */
  dirty?: boolean;
  /** A catalog record's forms: a back arrow, and the save button alone, with no "unsaved" badge or cancel. */
  recordChrome?: boolean;
};

type Pending = { kind: "close" } | { kind: "tab"; tab: string } | null;

const BAR =
  "absolute inset-x-0 bottom-0 flex gap-2 border-t border-muted bg-background px-4 py-3 [&>button]:h-[52px] [&>button]:rounded-xl [&>button]:text-base";

/**
 * FormDialog's phone presentation: the same props, laid out over the whole screen. A header with Close, the title and an
 * "unsaved" badge; tabs in one sideways-scrolling row; a scrolling body; and the actions fixed at the bottom. Leaving with
 * unsaved changes asks first in a bottom sheet.
 */
function FormScreen(props: FormScreenProps) {
  const [pending, setPending] = useState<Pending>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [content, setContent] = useState<HTMLElement | null>(null);
  const { screenLabels: labels } = props;
  const dirty = props.dirty === true;
  const CloseIcon = props.recordChrome ? ChevronLeft : X;

  function requestClose() {
    if (dirty) setPending({ kind: "close" });
    else props.onOpenChange(false);
  }

  function requestTab(tab: string) {
    if (props.tabs === undefined || tab === props.tab) return;
    if (dirty) setPending({ kind: "tab", tab });
    else props.onTabChange(tab);
  }

  function discard() {
    if (pending?.kind === "close") props.onOpenChange(false);
    if (pending?.kind === "tab" && props.tabs !== undefined) props.onTabChange(pending.tab);
    setPending(null);
  }

  const stepIndex = props.steps ? props.steps.findIndex((item) => item.id === props.step) : -1;

  return (
    <DialogPrimitive.Root
      open={props.open}
      onOpenChange={(next) => (next ? props.onOpenChange(true) : requestClose())}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={setContent}
          data-slot="form-screen"
          className={cn(
            "fixed inset-0 z-50 flex flex-col bg-background text-[0.9375rem]",
            props.className,
          )}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            titleRef.current?.focus();
          }}
          onEscapeKeyDown={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-editing]")) {
              event.preventDefault();
            }
          }}
          {...(props.description ? {} : { "aria-describedby": undefined })}
        >
          <PortalContainerContext.Provider value={content}>
            <header className="flex h-14 flex-none items-center gap-1 border-b border-muted pr-2 pl-1">
              <button
                type="button"
                aria-label={props.closeLabel}
                onClick={requestClose}
                className="grid size-11 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
              >
                <CloseIcon className="size-[22px]" aria-hidden="true" />
              </button>
              <DialogPrimitive.Title
                ref={titleRef}
                tabIndex={-1}
                className="min-w-0 flex-1 truncate font-display text-lg font-semibold outline-none"
              >
                {props.title}
              </DialogPrimitive.Title>
              {props.steps ? (
                <span className="text-[0.8125rem] text-muted-foreground">
                  {labels.stepCounter(stepIndex + 1, props.steps.length)}
                </span>
              ) : dirty && !props.recordChrome ? (
                <span className="rounded-full bg-warning px-2 py-1 text-xs text-warning-foreground">
                  {labels.unsavedLabel}
                </span>
              ) : null}
            </header>
            {props.description ? (
              <DialogPrimitive.Description className="sr-only">
                {props.description}
              </DialogPrimitive.Description>
            ) : null}
            {props.steps ? (
              <ol
                aria-label={props.stepsLabel}
                data-slot="form-screen-steps"
                className="flex gap-1.5 px-4 pt-2.5"
              >
                {props.steps.map((item, index) => (
                  <li
                    key={item.id}
                    aria-current={index === stepIndex ? "step" : undefined}
                    className={cn(
                      "h-1 flex-1 rounded-full",
                      index <= stepIndex ? "bg-primary" : "bg-muted",
                    )}
                  >
                    <span className="sr-only">{item.label}</span>
                  </li>
                ))}
              </ol>
            ) : null}
            {props.tabs !== undefined ? (
              <TabsPrimitive.Root
                value={props.tab}
                onValueChange={requestTab}
                activationMode="manual"
                className="flex min-h-0 flex-1 flex-col"
              >
                <TabsPrimitive.List
                  aria-label={props.tabsLabel}
                  className="flex flex-none gap-1 overflow-x-auto border-b border-muted px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {props.tabs.map((item) => (
                    <TabsPrimitive.Trigger
                      key={item.id}
                      value={item.id}
                      className="h-12 shrink-0 px-3 font-semibold whitespace-nowrap text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_-2px_0_var(--color-primary)]"
                    >
                      {item.label}
                    </TabsPrimitive.Trigger>
                  ))}
                </TabsPrimitive.List>
                <TabsPrimitive.Content value={props.tab} asChild>
                  <Body>{props.children}</Body>
                </TabsPrimitive.Content>
              </TabsPrimitive.Root>
            ) : (
              <Body>{props.children}</Body>
            )}
            <Footer {...props} onCancel={requestClose} />
          </PortalContainerContext.Provider>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
      <ConfirmSheet
        open={pending !== null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
        title={pending?.kind === "tab" && props.tabs ? props.confirmTitle : labels.leaveTitle}
        description={
          pending?.kind === "tab" && props.tabs ? props.confirmDescription : labels.leaveDescription
        }
        confirmLabel={
          pending?.kind === "tab" && props.tabs ? props.discardLabel : labels.leaveLabel
        }
        cancelLabel={labels.keepEditingLabel}
        onConfirm={discard}
      />
    </DialogPrimitive.Root>
  );
}

// Radix Tabs injects the tabpanel id, role and aria-labelledby through `asChild`, so the props must reach the div.
function Body(props: ComponentProps<"div">) {
  return (
    <div
      data-slot="form-screen-body"
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-28"
      {...props}
    />
  );
}

function Footer(props: FormScreenProps & { onCancel(): void }) {
  const { screenLabels: labels } = props;
  if (props.steps !== undefined) {
    const current = props.steps.findIndex((item) => item.id === props.step);
    const last = current === props.steps.length - 1;
    const canSkip = props.steps[current]?.optional && props.onSkip && !last;
    const advanceOnly = props.dirty === false && props.onContinue !== undefined;
    const label = last ? props.finishLabel : props.continueLabel;
    return (
      <div data-slot="form-screen-footer" className={BAR}>
        {current > 0 ? (
          <Button type="button" variant="outline" onClick={props.onBack} disabled={props.pending}>
            {props.backLabel}
          </Button>
        ) : null}
        {canSkip ? (
          <Button type="button" variant="ghost" onClick={props.onSkip} disabled={props.pending}>
            {props.skipLabel}
          </Button>
        ) : null}
        {advanceOnly ? (
          <Button
            type="button"
            className="flex-1 font-bold"
            onClick={props.onContinue}
            loading={props.pending}
          >
            {label}
          </Button>
        ) : (
          <Button
            type="submit"
            form={props.formId}
            className="flex-1 font-bold"
            loading={props.pending}
          >
            {label}
          </Button>
        )}
      </div>
    );
  }
  const save =
    props.tabs !== undefined ? (
      props.formId ? (
        <Button
          type="submit"
          form={props.formId}
          className="flex-1 font-bold aria-disabled:bg-muted aria-disabled:text-muted-foreground aria-disabled:hover:bg-muted"
          loading={props.pending}
          aria-disabled={props.saveBlocked || undefined}
        >
          {props.saveLabel}
        </Button>
      ) : null
    ) : (
      props.footer
    );
  if (!save) return null;
  return (
    <div
      data-slot="form-screen-footer"
      className={cn(BAR, "[&>button:last-child]:flex-1 [&>button:last-child]:font-bold")}
    >
      {props.recordChrome ? null : (
        <Button type="button" variant="outline" className="font-semibold" onClick={props.onCancel}>
          {labels.cancelLabel}
        </Button>
      )}
      {save}
    </div>
  );
}

export { FormScreen };
export type { FormScreenLabels, FormScreenProps };
