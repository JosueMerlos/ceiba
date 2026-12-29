import { Check } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { TabsList, TabsTrigger } from "./tabs";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { PortalContainerContext } from "../lib/portal-container";
import { ConfirmDialog } from "./alert-dialog";
import { Button } from "./button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

interface FormDialogItem {
  id: string;
  /** Already translated by the app. */
  label: string;
}

interface FormDialogStep extends FormDialogItem {
  /** Shows "skip": later steps of a creation flow usually are. */
  optional?: boolean;
}

interface FormDialogBaseProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  /**
   * What the avatar circle holds (initials, an icon). Only with it the header becomes a row of avatar, title and the
   * description as its subtitle, and the steps, footer and close button take the roomier record-modal layout.
   */
  leading?: ReactNode;
  /** The avatar's shape: a circle for people, a rounded square for things. */
  leadingShape?: "round" | "square";
  /** A catalog record's larger header and footer. Only together with `leading`. */
  roomy?: boolean;
  closeLabel: string;
  className?: string;
  /** Short line at the start of the footer: what the button will save, or where the flow stands. */
  note?: ReactNode;
  /** The body: usually one <form id={formId}>. It is the only part that scrolls. */
  children: ReactNode;
}

interface FormDialogPlainProps extends FormDialogBaseProps {
  footer?: ReactNode;
  tabs?: undefined;
  steps?: undefined;
}

interface FormDialogTabsProps extends FormDialogBaseProps {
  tabs: readonly FormDialogItem[];
  tab: string;
  onTabChange(tab: string): void;
  tabsLabel: string;
  /** The current tab has unsaved changes: switching tabs or closing asks first. */
  dirty: boolean;
  /** The current tab's form; the single save button submits it. Absent: the tab has nothing to save, so no footer. */
  formId?: string;
  saveLabel: string;
  pending?: boolean;
  /** The save button reads as unavailable; the form still says why when it is pressed. */
  saveBlocked?: boolean;
  confirmTitle: string;
  confirmDescription: string;
  discardLabel: string;
  keepLabel: string;
  steps?: undefined;
}

interface FormDialogStepsProps extends FormDialogBaseProps {
  steps: readonly FormDialogStep[];
  step: string;
  stepsLabel: string;
  onBack(): void;
  onSkip?(): void;
  /** The current step's form: Continue submits it and the app's submit decides whether to advance. */
  formId: string;
  /** Whether the current step holds something to send. With `false` and `onContinue`, Continue skips the submit. */
  dirty?: boolean;
  /** Advances without a request: a clean step has nothing to validate or save. */
  onContinue?(): void;
  backLabel: string;
  skipLabel: string;
  continueLabel: string;
  finishLabel: string;
  pending?: boolean;
  tabs?: undefined;
}

type FormDialogProps = FormDialogPlainProps | FormDialogTabsProps | FormDialogStepsProps;

type Pending = { kind: "close" } | { kind: "tab"; tab: string } | null;

/**
 * Large create/edit modal with a fixed header and footer and a scrolling body. Creating is a sequence of steps
 * (Back / Skip / Continue); editing is tabs with ONE save button for the current tab, and leaving a tab or the modal
 * with unsaved changes asks for confirmation first.
 */
function FormDialog(props: FormDialogProps) {
  if (props.tabs !== undefined) return <TabsDialog {...props} />;
  if (props.steps !== undefined) return <StepsDialog {...props} />;
  return (
    <FormDialogShell {...props} footer={props.footer}>
      <Body className="pt-4">{props.children}</Body>
    </FormDialogShell>
  );
}

interface ShellProps extends Omit<FormDialogBaseProps, "children"> {
  /** Between the title and the body: the step indicator. */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

type Layout = "plain" | "record" | "catalog";

// Every layout-dependent class lives here, so the record-modal look is one decision instead of a check per element.
const RECORD_LAYOUTS = {
  plain: {
    close: undefined,
    footer:
      "flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-end",
    note: "text-xs",
    skip: undefined,
    body: undefined,
    steps: "gap-3 border-b px-6 pb-4",
    pendingDot: "bg-muted",
  },
  record: {
    close:
      "top-[23px] right-6 grid size-[34px] place-items-center rounded-[10px] bg-sidebar p-0 text-foreground",
    footer:
      "flex flex-col-reverse gap-2.5 border-t border-muted px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end [&>button]:h-10 [&>button]:rounded-[10px] [&>button]:font-semibold",
    note: "text-[0.8125rem]",
    skip: "text-muted-foreground",
    body: "pt-4",
    steps: "gap-2 px-6",
    pendingDot: "bg-sidebar",
  },
} as const;

const CATALOG = {
  ...RECORD_LAYOUTS.record,
  close:
    "top-[24px] right-6 grid size-9 place-items-center rounded-[10px] bg-sidebar p-0 text-foreground",
  footer:
    "flex flex-col-reverse gap-2.5 border-t border-muted px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end [&>button]:h-11 [&>button]:rounded-[10px] [&>button]:font-semibold",
  body: "pt-5",
} as const;

const LAYOUT = { ...RECORD_LAYOUTS, catalog: CATALOG } satisfies Record<
  Layout,
  Record<string, string | undefined>
>;

function layoutOf(leading: ReactNode, roomy?: boolean): Layout {
  if (leading === undefined) return "plain";
  return roomy ? "catalog" : "record";
}

function FormDialogShell({
  open,
  onOpenChange,
  title,
  description,
  leading,
  leadingShape,
  roomy,
  closeLabel,
  className,
  note,
  header,
  footer,
  children,
}: ShellProps) {
  const [content, setContent] = useState<HTMLElement | null>(null);
  const layout = layoutOf(leading, roomy);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={setContent}
        closeLabel={closeLabel}
        closeClassName={LAYOUT[layout].close}
        data-slot="form-dialog"
        data-layout={layout}
        // Escape on a half-typed field cancels the typing (the field handles it), not the whole modal.
        onEscapeKeyDown={(event) => {
          if (event.target instanceof Element && event.target.closest("[data-editing]")) {
            event.preventDefault();
          }
        }}
        className={cn("flex max-h-[calc(100svh-2rem)] flex-col gap-0 p-0 sm:max-w-3xl", className)}
      >
        <PortalContainerContext.Provider value={content}>
          {layout !== "plain" ? (
            <RecordHeader
              leading={leading}
              leadingShape={leadingShape}
              roomy={roomy}
              title={title}
              description={description}
            />
          ) : (
            <div data-slot="form-dialog-header" className="grid gap-1.5 px-6 pt-6 pr-12">
              <DialogTitle>{title}</DialogTitle>
              {description ? <DialogDescription>{description}</DialogDescription> : null}
            </div>
          )}
          {header}
          {children}
          {footer ? (
            <div data-slot="form-dialog-footer" className={LAYOUT[layout].footer}>
              {note ? (
                <p className={cn("text-muted-foreground sm:mr-auto", LAYOUT[layout].note)}>
                  {note}
                </p>
              ) : null}
              {footer}
            </div>
          ) : null}
        </PortalContainerContext.Provider>
      </DialogContent>
    </Dialog>
  );
}

/** A record's header: its avatar, then the title with the description as its subtitle, in one row. */
function RecordHeader({
  leading,
  leadingShape = "round",
  roomy,
  title,
  description,
}: Pick<FormDialogBaseProps, "leading" | "leadingShape" | "roomy" | "title" | "description">) {
  return (
    <div data-slot="form-dialog-header" className="flex items-center gap-3 px-6 pt-5 pr-16">
      <span
        aria-hidden="true"
        data-slot="form-dialog-avatar"
        className={cn(
          "grid shrink-0 place-items-center bg-accent font-bold text-accent-foreground [&_svg]:size-4",
          roomy ? "size-11" : "size-10",
          leadingShape === "square" ? "rounded-xl" : "rounded-full",
        )}
      >
        {leading}
      </span>
      <div className="min-w-0 flex-1">
        <DialogTitle className={cn("truncate", roomy ? "text-[1.3125rem]" : "text-xl")}>
          {title}
        </DialogTitle>
        {description ? (
          <DialogDescription className="mt-0.5 text-[0.8125rem]">{description}</DialogDescription>
        ) : null}
      </div>
    </div>
  );
}

// Radix Tabs injects the tabpanel id, role and aria-labelledby through `asChild`, so the props must reach the div.
function Body({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="form-dialog-body"
      className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-5", className)}
      {...props}
    />
  );
}

function TabsDialog(props: FormDialogTabsProps) {
  const [pending, setPending] = useState<Pending>(null);

  function requestClose(next: boolean) {
    if (!next && props.dirty) setPending({ kind: "close" });
    else props.onOpenChange(next);
  }

  function requestTab(tab: string) {
    if (tab === props.tab) return;
    if (props.dirty) setPending({ kind: "tab", tab });
    else props.onTabChange(tab);
  }

  function discard() {
    if (pending?.kind === "close") props.onOpenChange(false);
    if (pending?.kind === "tab") props.onTabChange(pending.tab);
    setPending(null);
  }

  return (
    <>
      <FormDialogShell
        {...props}
        onOpenChange={requestClose}
        note={props.formId ? props.note : undefined}
        footer={
          props.formId ? (
            <Button
              type="submit"
              form={props.formId}
              loading={props.pending}
              aria-disabled={props.saveBlocked || undefined}
              className="aria-disabled:opacity-50"
            >
              {props.saveLabel}
            </Button>
          ) : null
        }
      >
        <TabsPrimitive.Root
          value={props.tab}
          onValueChange={requestTab}
          activationMode="manual"
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList aria-label={props.tabsLabel} className="mt-3 px-6">
            {props.tabs.map((item) => (
              <TabsTrigger key={item.id} value={item.id}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsPrimitive.Content value={props.tab} asChild>
            <Body>{props.children}</Body>
          </TabsPrimitive.Content>
        </TabsPrimitive.Root>
      </FormDialogShell>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
        title={props.confirmTitle}
        description={props.confirmDescription}
        confirmLabel={props.discardLabel}
        cancelLabel={props.keepLabel}
        onConfirm={discard}
      />
    </>
  );
}

function StepsDialog(props: FormDialogStepsProps) {
  const current = props.steps.findIndex((item) => item.id === props.step);
  const last = current === props.steps.length - 1;
  // On the last step skipping and finishing are the same act, so only the finish button remains.
  const canSkip = props.steps[current]?.optional && props.onSkip && !last;
  const advanceOnly = props.dirty === false && props.onContinue !== undefined;
  const layout = layoutOf(props.leading, props.roomy);
  return (
    <FormDialogShell
      {...props}
      header={
        <StepIndicator
          steps={props.steps}
          current={current}
          label={props.stepsLabel}
          layout={layout}
        />
      }
      footer={
        <>
          {canSkip ? (
            <Button
              type="button"
              variant="ghost"
              className={cn(!props.note && "sm:mr-auto", LAYOUT[layout].skip)}
              onClick={props.onSkip}
              disabled={props.pending}
            >
              {props.skipLabel}
            </Button>
          ) : null}
          {current > 0 ? (
            <Button type="button" variant="outline" onClick={props.onBack} disabled={props.pending}>
              {props.backLabel}
            </Button>
          ) : null}
          {advanceOnly ? (
            <Button type="button" onClick={props.onContinue} loading={props.pending}>
              {last ? props.finishLabel : props.continueLabel}
            </Button>
          ) : (
            <Button type="submit" form={props.formId} loading={props.pending}>
              {last ? props.finishLabel : props.continueLabel}
            </Button>
          )}
        </>
      }
    >
      <Body className={LAYOUT[layout].body}>{props.children}</Body>
    </FormDialogShell>
  );
}

function StepIndicator({
  steps,
  current,
  label,
  layout,
}: {
  steps: readonly FormDialogStep[];
  current: number;
  label: string;
  /** In the record layout the steps sit in the header with no rule below them. */
  layout: Layout;
}) {
  return (
    <ol
      aria-label={label}
      data-slot="form-dialog-steps"
      data-layout={layout}
      className={cn("mt-4 grid auto-cols-fr grid-flow-col", LAYOUT[layout].steps)}
    >
      {steps.map((item, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={item.id}
            aria-current={active ? "step" : undefined}
            data-state={done ? "done" : active ? "current" : "pending"}
            className="grid min-w-0 gap-2"
          >
            <span
              aria-hidden="true"
              data-slot="step-bar"
              className={cn("h-1 rounded-full", done || active ? "bg-primary" : "bg-muted")}
            />
            <span
              className={cn(
                "flex min-w-0 items-center gap-2 text-sm",
                active ? "font-bold text-foreground" : "font-semibold",
                !done && !active && "text-muted-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5.5 shrink-0 place-items-center rounded-full text-[0.6875rem] font-bold",
                  done && "bg-primary text-primary-foreground",
                  active && "bg-foreground text-background",
                  !done && !active && LAYOUT[layout].pendingDot,
                  !done && !active && "text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3" /> : index + 1}
              </span>
              <span className="truncate">{item.label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export { FormDialog };
export type { FormDialogItem, FormDialogProps, FormDialogStep };
