import type { FontChoice } from "./fonts";
import type { BrandingInput } from "./resolve";

export type BrandPresetId = "bosque" | "ciruela" | "marino";

export interface BrandPreset {
  id: BrandPresetId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontChoice: FontChoice;
}

/** Suggested brands: every one reads with white text on its primary and dark text on the other two. */
export const BRAND_PRESETS: readonly BrandPreset[] = [
  {
    id: "bosque",
    primaryColor: "#1D6C4E",
    secondaryColor: "#E3EFE7",
    accentColor: "#F3E3B8",
    fontChoice: "figtree",
  },
  {
    id: "ciruela",
    primaryColor: "#6B2D5C",
    secondaryColor: "#F3E8EF",
    accentColor: "#EBD9B0",
    fontChoice: "lora",
  },
  {
    id: "marino",
    primaryColor: "#1D4F7A",
    secondaryColor: "#E4EEF6",
    accentColor: "#FADBD2",
    fontChoice: "nunito",
  },
];

const sameColor = (preset: string, value: string | null) =>
  value !== null && value.toUpperCase() === preset.toUpperCase();

/**
 * The preset these values are, or null ("custom"). The choice is never stored, so it is deduced from the values; a
 * brand without a font shows Figtree, so it counts as Figtree.
 */
export function matchBrandPreset(input: BrandingInput): BrandPresetId | null {
  const font = input.fontChoice ?? "figtree";
  const match = BRAND_PRESETS.find(
    (preset) =>
      preset.fontChoice === font &&
      sameColor(preset.primaryColor, input.primaryColor) &&
      sameColor(preset.secondaryColor, input.secondaryColor) &&
      sameColor(preset.accentColor, input.accentColor),
  );
  return match?.id ?? null;
}
