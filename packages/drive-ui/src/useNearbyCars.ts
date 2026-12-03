import { useEffect, useState } from "react";
import { api } from "./client";
import type { Point } from "./model";

export type NearbyCar = Pick<Point, "latitude" | "longitude"> & { rideClass: string };
const empty: NearbyCar[] = [];

export function useNearbyCars(point: Point | null, enabled: boolean) {
  const query = enabled && point
    ? new URLSearchParams({ latitude: point.latitude.toFixed(3), longitude: point.longitude.toFixed(3) }).toString()
    : null;
  const [snapshot, setSnapshot] = useState<{ query: string; cars: NearbyCar[] } | null>(null);
  useEffect(() => {
    setSnapshot(null);
    if (!query) return;
    let stopped = false;
    let loading = false;
    async function refresh() {
      if (!query || loading || document.visibilityState !== "visible") return;
      loading = true;
      try {
        const { cars } = await api<{ cars: NearbyCar[] }>("/v1/drive/nearby-cars?" + query);
        if (!stopped && document.visibilityState === "visible") setSnapshot({ query, cars });
      } catch {
        if (!stopped) setSnapshot(null);
      } finally {
        loading = false;
      }
    }
    const visibility = () => {
      if (document.visibilityState === "visible") void refresh();
      else setSnapshot(null);
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [query]);
  return query && snapshot?.query === query ? snapshot.cars : empty;
}
