import { useEffect, useState } from "react";

const CLOCK_TICK_MS = 60_000;

/** The current time, refreshed every minute: a screen open for a whole call must not keep offering what has passed. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}
