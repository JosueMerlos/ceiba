import {
  BRAND_PRESETS,
  FONT_FAMILIES,
  isHexColor,
  matchBrandPreset,
  type BrandPreset,
  type BrandPresetId,
} from "@ceiba/branding";
import { loadBrandFont } from "@ceiba/branding/react";
import { useTranslation } from "@ceiba/i18n";
import { cn } from "@ceiba/ui";
import { Check } from "lucide-react";
import { useEffect } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { COLOR_FIELDS, toBrandingInput, type BrandingFormValues } from "./branding-form";

type StyleId = BrandPresetId | "custom";

// Empty or half-typed colors show the brand currently on screen, the one that would stay if they were saved empty.
const CURRENT_BRAND = ["var(--brand-primary)", "var(--brand-secondary)", "var(--brand-accent)"];

/**
 * Suggested styles. Picking one fills the colors and the font, nothing more: which style was picked is never stored,
 * so "custom" is simply "matches none".
 */
export function BrandStylePicker() {
  const { t } = useTranslation("branding");
  const form = useFormContext<BrandingFormValues>();
  const values = useWatch({ control: form.control }) as BrandingFormValues;
  const active: StyleId = matchBrandPreset(toBrandingInput(values)) ?? "custom";

  // Every sample is drawn in its own face, so both on-demand faces are needed as soon as the section shows.
  useEffect(() => {
    void loadBrandFont("lora");
    void loadBrandFont("nunito");
  }, []);

  const apply = (preset: BrandPreset) => {
    const options = { shouldDirty: true, shouldValidate: true };
    form.setValue("primaryColor", preset.primaryColor, options);
    form.setValue("secondaryColor", preset.secondaryColor, options);
    form.setValue("accentColor", preset.accentColor, options);
    form.setValue("fontChoice", preset.fontChoice === "figtree" ? "" : preset.fontChoice, options);
  };

  const current = COLOR_FIELDS.map((name, index) =>
    isHexColor(values[name] ?? "") ? values[name] : CURRENT_BRAND[index]!,
  );

  return (
    <fieldset className="grid gap-2" aria-describedby="branding-style-hint">
      <legend className="text-sm leading-none font-medium">{t("style.legend")}</legend>
      <p id="branding-style-hint" className="text-sm text-muted-foreground">
        {t("style.hint")}
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(11.875rem,1fr))] gap-3">
        {BRAND_PRESETS.map((preset) => (
          <StyleOption
            key={preset.id}
            id={preset.id}
            checked={active === preset.id}
            onSelect={() => apply(preset)}
            colors={[preset.primaryColor, preset.secondaryColor, preset.accentColor]}
            fontFamily={FONT_FAMILIES[preset.fontChoice]}
          />
        ))}
        {/* Choosing it changes nothing: it becomes checked when a value stops matching every preset. */}
        <StyleOption
          id="custom"
          checked={active === "custom"}
          onSelect={() => {}}
          colors={current}
        />
      </div>
    </fieldset>
  );
}

interface StyleOptionProps {
  id: StyleId;
  checked: boolean;
  onSelect: () => void;
  colors: string[];
  /** Absent for "custom": its sample is an empty, dashed mark. */
  fontFamily?: string;
}

function StyleOption({ id, checked, onSelect, colors, fontFamily }: StyleOptionProps) {
  const { t } = useTranslation("branding");
  const preset = fontFamily !== undefined;
  const [primary, secondary] = colors;
  return (
    <label
      className={cn(
        "relative flex min-h-33 cursor-pointer flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors",
        "has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-checked:ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
      )}
    >
      <input
        type="radio"
        name="brandStyle"
        value={id}
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "flex h-14 items-center gap-2.5 px-3",
          !preset &&
            "bg-[repeating-linear-gradient(135deg,var(--muted)_0_8px,var(--card)_8px_16px)]",
        )}
        style={preset ? { background: secondary } : undefined}
      >
        <span
          className={cn(
            "grid size-9 place-items-center rounded-lg text-base font-bold",
            !preset && "border-[1.5px] border-dashed border-border text-muted-foreground",
          )}
          style={
            preset
              ? { background: primary, color: "var(--palette-kapok-0)", fontFamily }
              : undefined
          }
        >
          {t("style.sample")}
        </span>
        <span className="ml-auto flex gap-1">
          {colors.map((color, index) => (
            <span
              key={index}
              className="size-4 rounded-full ring-1 ring-foreground/15 ring-inset"
              style={{ background: color }}
            />
          ))}
        </span>
      </span>
      <span className="flex items-center gap-2 px-3 pt-2.5">
        <span className="flex-1 text-[0.9375rem] font-bold">{t(`style.presets.${id}.name`)}</span>
        {checked ? (
          <span className="grid size-5.5 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
          </span>
        ) : null}
      </span>
      <span className="px-3 pt-0.5 pb-3 text-[0.8125rem] leading-snug text-muted-foreground">
        {t(`style.presets.${id}.description`)}
      </span>
    </label>
  );
}
