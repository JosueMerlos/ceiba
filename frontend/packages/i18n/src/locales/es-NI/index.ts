import { apiKeys } from "./api-keys";
import { appointments } from "./appointments";
import { auth } from "./auth";
import { backoffice } from "./backoffice";
import { booking } from "./booking";
import { branding } from "./branding";
import { common } from "./common";
import { customers } from "./customers";
import { errors } from "./errors";
import { imports } from "./imports";
import { invitation } from "./invitation";
import { metrics } from "./metrics";
import { shell } from "./shell";
import { signIn } from "./sign-in";
import { support } from "./support";
import { team } from "./team";

export const esNI = {
  common,
  auth,
  shell,
  errors,
  apiKeys,
  appointments,
  backoffice,
  booking,
  branding,
  customers,
  imports,
  invitation,
  metrics,
  signIn,
  support,
  team,
} as const;
