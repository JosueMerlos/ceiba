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

export const BRAND_PRESETS: readonly BrandPreset[] = [];

export function matchBrandPreset(_input: BrandingInput): BrandPresetId | null {
  return null;
}
