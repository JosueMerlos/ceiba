/** Nicaraguan numbers: +505 and eight digits. Other countries are kept and shown as stored. */
const NICARAGUA = /^\+505(\d{4})(\d{4})$/;
const NATIONAL_PREFIX = "+505";
const NATIONAL_NUMBER = /^\d{8}$/;
const INTERNATIONAL = /^\+[1-9]\d{6,14}$/;

/** A stored E.164 number as people read it: "+50588123456" -> "+505 8812 3456". */
export function formatPhone(e164: string): string {
  const match = NICARAGUA.exec(e164);
  return match ? `+505 ${match[1]} ${match[2]}` : e164;
}

/** A stored number as a field with the +505 prefix beside it shows it: "+50522701234" -> "2270 1234". */
export function nationalPhone(e164: string | null): string {
  if (!e164) return "";
  const match = NICARAGUA.exec(e164);
  return match ? `${match[1]} ${match[2]}` : e164;
}

/**
 * A typed phone to E.164: eight digits are a Nicaraguan number; one typed with its own `+` keeps its country.
 * `""` when empty, `undefined` when it is neither.
 */
export function toE164(typed: string): string | undefined {
  const compact = typed.replace(/[\s-]/g, "");
  if (compact === "") return "";
  if (compact.startsWith("+")) return INTERNATIONAL.test(compact) ? compact : undefined;
  return NATIONAL_NUMBER.test(compact) ? `${NATIONAL_PREFIX}${compact}` : undefined;
}
