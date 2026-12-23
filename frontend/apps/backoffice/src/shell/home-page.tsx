import { useTranslation } from "@ceiba/i18n";

export function HomePage() {
  const { t } = useTranslation("backoffice");
  return <h1>{t("appName")}</h1>;
}
