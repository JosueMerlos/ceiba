import { useTranslation } from "@ceiba/i18n";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";

export function BackLink() {
  const { t } = useTranslation("backoffice");
  return (
    <Link
      to="/organizaciones"
      className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      {t("organization.back")}
    </Link>
  );
}
