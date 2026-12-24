import { appointments } from "./appointments";
import { auth } from "./auth";
import { backoffice } from "./backoffice";
import { booking } from "./booking";
import { branding } from "./branding";
import { common } from "./common";
import { customers } from "./customers";
import { errors } from "./errors";
import { imports } from "./imports";
import { shell } from "./shell";

export const esNI = {
  common,
  auth,
  shell,
  errors,
  appointments,
  backoffice,
  booking,
  branding,
  customers,
  imports,
} as const;
