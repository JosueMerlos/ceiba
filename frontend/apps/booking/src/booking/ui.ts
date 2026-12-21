// The board's recurring controls, as token-based classes.
const big = "flex w-full items-center justify-center rounded-xl no-underline";

export const ui = {
  primary: `${big} h-13 gap-2.5 bg-primary text-base font-bold text-primary-foreground`,
  primaryOff: `${big} h-13 gap-2.5 cursor-not-allowed bg-muted text-base font-bold text-muted-foreground`,
  secondary: `${big} h-12 gap-2 border border-input bg-background text-[15px] font-semibold text-foreground`,
  soft: "min-h-11 rounded-[10px] bg-primary/10 px-3.5 text-left text-sm font-bold text-primary",
  ghost:
    "min-h-11 rounded-[10px] border border-border bg-background px-3.5 text-left text-sm font-semibold text-foreground",
  link: "min-h-11 shrink-0 rounded-[10px] px-2.5 text-sm font-bold text-primary",
  input:
    "h-12 w-full min-w-0 rounded-[10px] border border-input bg-background px-3 text-base text-foreground",
  label: "text-sm font-semibold",
  hint: "text-[13px] text-muted-foreground",
  selected: "border-[1.5px] border-primary bg-primary/10",
  idle: "border border-border bg-background",
  notice: "flex gap-2.5 rounded-xl bg-warning p-3 text-sm leading-snug text-warning-foreground",
  heading: "m-0 font-display text-2xl font-semibold tracking-tight",
  section: "m-0 text-base font-bold",
} as const;

// The booking steps grow on a computer; Mi cita shares the base classes and keeps them.
export const step = {
  heading: `${ui.heading} lg:text-[30px] lg:leading-tight`,
  section: `${ui.section} lg:text-[17px]`,
} as const;

// Mi cita's headline on a computer: the appointment's day, or that it was cancelled.
export const manageWideTitle =
  "m-0 font-display text-[44px] leading-[1.05] font-semibold tracking-tight";
