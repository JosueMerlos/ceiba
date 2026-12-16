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
import { fromFontField, toFontField, type BrandingFormValues } from "./branding-form";

type StyleId = BrandPresetId | "custom";
/** Primary, secondary and accent, in that order. */
type BrandColors = readonly [string, string, string];

// An empty or half-typed color falls back to the platform palette, as the preview shows and as saving it empty would.
// Not --brand-*: on the page root those hold the saved brand.
const PLATFORM_BRAND: BrandColors = [
  "var(--palette-canopy-600)",
  "var(--palette-kapok-100)",
  "var(--palette-sacuanjoche-400)",
];

const presetColors = (preset: BrandPreset): BrandColors => [
  preset.primaryColor,
  preset.secondaryColor,
  preset.accentColor,
];

/**
 * Suggested styles. Picking one fills the colors and the font, nothing more: which style was picked is never stored,
 * so "custom" is simply "matches none".
 */
export function BrandStylePicker() {
  const { t } = useTranslation("branding");
  const form = useFormContext<BrandingFormValues>();
  const [primaryColor, secondaryColor, accentColor, fontChoice] = useWatch({
    control: form.control,
    name: ["primaryColor", "secondaryColor", "accentColor", "fontChoice"],
  });
  const active: StyleId =
    matchBrandPreset({
      primaryColor,
      secondaryColor,
      accentColor,
      fontChoice: fromFontField(fontChoice),
    }) ?? "custom";

  // Every sample is drawn in its own face, so the on-demand faces are needed as soon as the section shows.
  useEffect(() => {
    BRAND_PRESETS.forEach((preset) => void loadBrandFont(preset.fontChoice));
  }, []);

  const apply = (preset: BrandPreset) => {
    const options = { shouldDirty: true, shouldValidate: true };
    form.setValue("primaryColor", preset.primaryColor, options);
    form.setValue("secondaryColor", preset.secondaryColor, options);
    form.setValue("accentColor", preset.accentColor, options);
    form.setValue("fontChoice", toFontField(preset.fontChoice), options);
  };

  const shown = (value: string, index: 0 | 1 | 2) =>
    isHexColor(value) ? value : PLATFORM_BRAND[index];
  const current: BrandColors = [
    shown(primaryColor, 0),
    shown(secondaryColor, 1),
    shown(accentColor, 2),
  ];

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
            colors={presetColors(preset)}
            sampleFont={FONT_FAMILIES[preset.fontChoice]}
          />
        ))}
        {/* It is only ever deduced (a value stops matching every preset), so it cannot be chosen: disabled, arrow keys
            skip it and a screen reader is not offered a choice that does nothing. */}
        <StyleOption
          id="custom"
          checked={active === "custom"}
          disabled={active !== "custom"}
          onSelect={() => {}}
          colors={current}
          sampleFont={null}
        />
      </div>
    </fieldset>
  );
}

interface StyleOptionProps {
  id: StyleId;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  colors: BrandColors;
  /** The face of a preset's sample; null draws the dashed, colorless mark of "custom". */
  sampleFont: string | null;
}

function StyleOption({ id, checked, disabled, onSelect, colors, sampleFont }: StyleOptionProps) {
  const { t } = useTranslation("branding");
  const [primary, secondary] = colors;
  const nameId = `branding-style-${id}-name`;
  const descriptionId = `branding-style-${id}-description`;
  return (
    <label
      className={cn(
        "relative flex min-h-33 cursor-pointer flex-col has-disabled:cursor-default overflow-hidden rounded-xl border bg-card text-left transition-colors",
        "has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-checked:ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
      )}
    >
      <input
        type="radio"
        name="brandStyle"
        value={id}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        aria-labelledby={nameId}
        aria-describedby={descriptionId}
        className="sr-only"
      />
      {sampleFont === null ? (
        <span
          aria-hidden="true"
          className="flex h-14 items-center gap-2.5 bg-[repeating-linear-gradient(135deg,var(--muted)_0_8px,var(--card)_8px_16px)] px-3"
        >
          <span className="grid size-9 place-items-center rounded-lg border-[1.5px] border-dashed border-border text-base font-bold text-muted-foreground">
            {t("style.sample")}
          </span>
          <Swatches colors={colors} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="flex h-14 items-center gap-2.5 px-3"
          style={{ background: secondary }}
        >
          {/* White text holds on every preset's primary: the presets test pins it to at least 4.5:1. */}
          <span
            className="grid size-9 place-items-center rounded-lg text-base font-bold"
            style={{ background: primary, color: "var(--palette-kapok-0)", fontFamily: sampleFont }}
          >
            {t("style.sample")}
          </span>
          <Swatches colors={colors} />
        </span>
      )}
      <span className="flex items-center gap-2 px-3 pt-2.5">
        <span id={nameId} className="flex-1 text-[0.9375rem] font-bold">
          {t(`style.presets.${id}.name`)}
        </span>
        {checked ? (
          <span className="grid size-5.5 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
          </span>
        ) : null}
      </span>
      <span
        id={descriptionId}
        className="px-3 pt-0.5 pb-3 text-[0.8125rem] leading-snug text-muted-foreground"
      >
        {t(`style.presets.${id}.description`)}
      </span>
    </label>
  );
}

function Swatches({ colors }: { colors: BrandColors }) {
  return (
    <span className="ml-auto flex gap-1">
      {colors.map((color, index) => (
        <span
          key={index}
          data-swatch
          className="size-4 rounded-full ring-1 ring-foreground/15 ring-inset"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}
