import { preloadNamespaces, useTranslation, type LazyNamespace } from "@ceiba/i18n";
import { LoadingState } from "@ceiba/ui";
import { lazy, Suspense } from "react";
import type { SecondStepProps } from "./second-step";

// The second step is its own chunk: most sign-ins never need it, and it must not weigh on the startup one.
const NAMESPACES: readonly LazyNamespace[] = ["signIn", "invitation"];

const Step = lazy(async () => {
  const [file] = await Promise.all([import("./second-step"), preloadNamespaces(NAMESPACES)]);
  function Translated(props: SecondStepProps) {
    useTranslation(NAMESPACES);
    return <file.SecondStep {...props} />;
  }
  return { default: Translated };
});

export function SecondStep(props: SecondStepProps) {
  const { t } = useTranslation("common");
  return (
    <Suspense fallback={<LoadingState label={t("loading")} />}>
      <Step {...props} />
    </Suspense>
  );
}
