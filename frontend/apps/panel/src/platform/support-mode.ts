import { createContext, useContext } from "react";

export interface SupportMode {
  /** Sent in `X-Ceiba-Support-Grant`. */
  grantId: string;
}

/** `null` for everyone but a Ceiba operator in support mode. */
export const SupportModeContext = createContext<SupportMode | null>(null);

export const useSupportMode = () => useContext(SupportModeContext);
