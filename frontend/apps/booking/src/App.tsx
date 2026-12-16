import { useTranslation } from "@ceiba/i18n";
import { CeibaMark } from "@ceiba/ui";
import { lazy, Suspense } from "react";
import { BookingApp } from "./booking/booking-app";
import { manageTokenFromPath, slugFromPath } from "./slug";

// Only someone holding a link opens "Mi cita": its code loads on demand, outside the booking page's critical path.
const ManageApp = lazy(() =>
  import("./manage/manage-app").then((module) => ({ default: module.ManageApp })),
);

// Shares tokens and primitives with the panel but NOT the full design system: only what is used is imported
// (tree-shaking) to stay within the bundle budget.
export function App() {
  const { pathname } = window.location;
  const slug = slugFromPath(pathname);
  const token = manageTokenFromPath(pathname);
  if (slug && token) {
    return (
      <Suspense fallback={null}>
        <ManageApp slug={slug} token={token} />
      </Suspense>
    );
  }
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
