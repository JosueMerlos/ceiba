import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface ModuleRoute {
  /** Relative to the panel root, no leading slash ("agenda", "agenda/summary"). */
  path: string;
  /** Permissions in /me that make the route exist: any one of them is enough. */
  permissions: readonly string[];
  element: ReactNode;
}

export interface ModuleNavigation {
  /** Matches `navigation[].key` from /me. */
  key: string;
  path: string;
  /** Key in the i18n `shell` namespace. */
  labelKey:
    | "nav.agenda"
    | "nav.summary"
    | "nav.services"
    | "nav.professionals"
    | "nav.resources"
    | "nav.branches";
  /** Any one of them shows the item (and /me must offer it too). */
  permissions: readonly string[];
  icon: LucideIcon;
}

/** Front-end manifest of a module: the counterpart of the backend's `Modules.define`. */
export interface ModuleManifest {
  key: string;
  routes: ModuleRoute[];
  navigation: ModuleNavigation[];
  /** Route paths that can be the start page, best first: the first one /me allows is shown at "/". */
  home?: readonly string[];
}
