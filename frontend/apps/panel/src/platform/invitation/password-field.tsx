import { useTranslation } from "@ceiba/i18n";
import { Input, Label, cn } from "@ceiba/ui";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

export const MINIMUM_PASSWORD = 12;

const LEVELS = ["bg-destructive", "bg-highlight", "bg-primary/75", "bg-primary"];
/** Length is what the server asks for, so it is all the meter measures. */
const level = (length: number) =>
  length === 0 ? 0 : [8, MINIMUM_PASSWORD, 16].filter((step) => length >= step).length + 1;

interface PasswordFieldProps {
  value: string;
  /** The person already tried to submit with it too short. */
  invalid: boolean;
  label?: string;
  /** The server turned this password down: says why, in place of the length help. */
  rejection?: string;
  onChange(value: string): void;
}

export function PasswordField({ value, invalid, label, rejection, onChange }: PasswordFieldProps) {
  const { t } = useTranslation("invitation");
  const [shown, setShown] = useState(false);
  const id = useId();
  const help = useId();
  const score = rejection ? 1 : level(value.length);
  const enough = !rejection && value.length >= MINIMUM_PASSWORD;
  const wrong = invalid || !!rejection;

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label ?? t("password")}</Label>
      <div className="relative">
        <Input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          aria-invalid={wrong}
          aria-describedby={help}
          className={cn("pr-11", rejection && "border-2")}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          aria-label={t(shown ? "hidePassword" : "showPassword")}
          className="absolute inset-y-0 right-1 grid w-9 place-items-center rounded-lg text-muted-foreground"
          onClick={() => setShown(!shown)}
        >
          {shown ? (
            <EyeOff aria-hidden="true" className="size-4.5" />
          ) : (
            <Eye aria-hidden="true" className="size-4.5" />
          )}
        </button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-4 gap-1">
        {LEVELS.map((_, index) => (
          <span
            key={index}
            className={cn("h-1.5 rounded-full", index < score ? LEVELS[score - 1] : "bg-border")}
          />
        ))}
      </div>
      <p
        id={help}
        role={wrong ? "alert" : undefined}
        className={cn(
          "text-[0.8125rem] text-muted-foreground",
          enough && "font-semibold text-primary",
          wrong && "font-medium text-destructive",
        )}
      >
        {rejection ??
          (enough
            ? t("passwordOk", { length: value.length })
            : t("passwordMissing", { count: MINIMUM_PASSWORD - value.length }))}
      </p>
    </div>
  );
}
