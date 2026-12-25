import type { MetricsPeriod } from "@ceiba/api-client";
import { useSearchParams } from "react-router";
import { PERIODS } from "./format";

/** The period lives in the URL, so a reload or a "Back" keeps it. An unknown value means the default. */
export function usePeriod(fallback: MetricsPeriod) {
  const [params, setParams] = useSearchParams();
  const asked = PERIODS.find((period) => period.param === params.get("periodo"));
  const change = (key: MetricsPeriod) => {
    const next = new URLSearchParams(params);
    next.set("periodo", PERIODS.find((period) => period.key === key)!.param);
    setParams(next, { replace: true });
  };
  return [asked?.key ?? fallback, change] as const;
}
