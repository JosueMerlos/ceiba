import { useTranslation } from "@ceiba/i18n";
import { Label, Textarea } from "@ceiba/ui";
import { Plus } from "lucide-react";
import { useId, useState } from "react";

const MAX_LENGTH = 500;

export function NoteField({
  narrow,
  value,
  onChange,
}: {
  narrow: boolean;
  value: string;
  onChange(value: string): void;
}) {
  const { t } = useTranslation("appointments");
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 flex-none items-center gap-1.5 self-start rounded-[10px] border border-dashed border-input px-3 font-semibold text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30 md:h-8 md:rounded-lg md:px-2.5 md:text-[0.8125rem]"
      >
        <Plus aria-hidden="true" className="size-3.5" />
        {t("agenda.booking.note.add")}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-[0.8125rem] font-semibold">
        <span>
          {t("agenda.booking.note.label")}{" "}
          <span className="font-normal text-muted-foreground">
            {t(narrow ? "agenda.booking.note.optionalShort" : "agenda.booking.note.optional")}
          </span>
        </span>
      </Label>
      <Textarea
        id={id}
        rows={2}
        autoFocus
        maxLength={MAX_LENGTH}
        value={value}
        placeholder={t("agenda.booking.note.placeholder")}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-16 rounded-[10px] px-3 py-2.5 text-base md:text-sm"
      />
    </div>
  );
}
