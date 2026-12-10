import { useTranslation } from "@ceiba/i18n";
import { CeibaMark } from "@ceiba/ui";
import { BookingApp } from "./booking/booking-app";
import { slugFromPath } from "./slug";

// Shares tokens and primitives with the panel but NOT the full design system: only what is used is imported
// (tree-shaking) to stay within the bundle budget.
export function App() {
  const slug = slugFromPath(window.location.pathname);
  return slug ? <BookingApp slug={slug} /> : <Stub />;
}

function Stub() {
  const { t } = useTranslation("booking");
  return (
    <main className="mx-auto grid min-h-svh max-w-md place-content-center gap-4 px-4 text-center">
      <CeibaMark className="mx-auto size-14" />
      <h1 className="font-display text-3xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground">{t("description")}</p>
    </main>
  );
}
