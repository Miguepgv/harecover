"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CombinationSuggestion,
  FloorState,
  Reservation,
} from "@/lib/types";
import { todayISODate } from "@/lib/time";

export function useRestaurantData() {
  const [date, setDate] = useState(todayISODate);
  const [floor, setFloor] = useState<FloorState | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);

  const refresh = useCallback(async (nextDate = date) => {
    setLoading(true);
    setError(null);
    try {
      const [floorRes, reservationRes] = await Promise.all([
        fetch("/api/floor"),
        fetch(`/api/reservations?date=${encodeURIComponent(nextDate)}`),
      ]);

      if (floorRes.status === 401 || reservationRes.status === 401) {
        setNeedsUnlock(true);
        setFloor(null);
        setReservations([]);
        return;
      }

      if (!floorRes.ok || !reservationRes.ok) {
        throw new Error("No se pudieron cargar los datos");
      }

      setNeedsUnlock(false);
      const floorData = (await floorRes.json()) as FloorState;
      const reservationData = (await reservationRes.json()) as {
        reservations: Reservation[];
      };
      setFloor(floorData);
      setReservations(reservationData.reservations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de carga");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void refresh(date);
  }, [date, refresh]);

  const fetchSuggestions = useCallback(
    async (pax: number, time: string, preferredTableId?: string | null) => {
      const params = new URLSearchParams({
        date,
        suggest: "1",
        pax: String(pax),
        time,
      });
      if (preferredTableId) params.set("preferred_table_id", preferredTableId);
      const res = await fetch(`/api/reservations?${params.toString()}`);
      if (res.status === 401) {
        setNeedsUnlock(true);
        return [] as CombinationSuggestion[];
      }
      if (!res.ok) return [] as CombinationSuggestion[];
      const data = (await res.json()) as {
        suggestions: CombinationSuggestion[];
      };
      return data.suggestions ?? [];
    },
    [date],
  );

  return {
    date,
    setDate,
    floor,
    reservations,
    loading,
    error,
    needsUnlock,
    refresh,
    fetchSuggestions,
  };
}
