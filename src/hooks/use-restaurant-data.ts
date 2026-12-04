"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  CombinationSuggestion,
  FloorState,
  Reservation,
  Venue,
} from "@/lib/types";
import { todayISODate } from "@/lib/time";

const VENUE_STORAGE_KEY = "harecover_venue_id";

export function useRestaurantData() {
  const [date, setDate] = useState(todayISODate);
  const [venueId, setVenueIdState] = useState<string | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [floor, setFloor] = useState<FloorState | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);

  const setVenueId = useCallback((id: string) => {
    setVenueIdState(id);
    try {
      localStorage.setItem(VENUE_STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VENUE_STORAGE_KEY);
      if (saved) setVenueIdState(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const refresh = useCallback(
    async (nextDate = date, nextVenueId = venueId) => {
      setLoading(true);
      setError(null);
      try {
        const venueQuery = nextVenueId
          ? `&venue=${encodeURIComponent(nextVenueId)}`
          : "";
        const floorUrl = nextVenueId
          ? `/api/floor?venue=${encodeURIComponent(nextVenueId)}`
          : "/api/floor";
        const [floorRes, reservationRes] = await Promise.all([
          fetch(floorUrl),
          fetch(
            `/api/reservations?date=${encodeURIComponent(nextDate)}${venueQuery}`,
          ),
        ]);

        if (floorRes.status === 401 || reservationRes.status === 401) {
          setNeedsUnlock(true);
          setFloor(null);
          setReservations([]);
          return;
        }

        if (!floorRes.ok || !reservationRes.ok) {
          let detail = "";
          try {
            const errBody = (await floorRes.json()) as { message?: string };
            detail = errBody.message ? `: ${errBody.message}` : "";
          } catch {
            detail = "";
          }
          throw new Error(
            `No se pudieron cargar los datos (${floorRes.status}/${reservationRes.status})${detail}`,
          );
        }

        setNeedsUnlock(false);
        const floorData = (await floorRes.json()) as FloorState;
        const reservationData = (await reservationRes.json()) as {
          reservations: Reservation[];
        };
        setFloor(floorData);
        setVenues(floorData.venues ?? []);
        if (!nextVenueId && floorData.venue?.id) {
          setVenueIdState(floorData.venue.id);
          try {
            localStorage.setItem(VENUE_STORAGE_KEY, floorData.venue.id);
          } catch {
            /* ignore */
          }
        }
        setReservations(reservationData.reservations);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error de carga");
      } finally {
        setLoading(false);
      }
    },
    [date, venueId],
  );

  useEffect(() => {
    void refresh(date, venueId);
  }, [date, venueId, refresh]);

  const fetchSuggestions = useCallback(
    async (pax: number, time: string, preferredTableId?: string | null) => {
      const params = new URLSearchParams({
        date,
        suggest: "1",
        pax: String(pax),
        time,
      });
      if (venueId) params.set("venue", venueId);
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
    [date, venueId],
  );

  return {
    date,
    setDate,
    venueId,
    setVenueId,
    venues,
    floor,
    reservations,
    loading,
    error,
    needsUnlock,
    refresh,
    fetchSuggestions,
  };
}
