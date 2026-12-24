import { ToggleRight, Workflow } from "lucide-react";

/** Rack apps served by the API on this origin: plain links, not router routes. */
export const TOOLS = [
  { key: "jobs", href: "/sidekiq", icon: Workflow },
  { key: "flags", href: "/flipper", icon: ToggleRight },
] as const;
