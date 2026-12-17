"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CombinationSuggestion,
  FloorState,
  Reservation,
  Venue,
} from "@/lib/types";
import { todayISODate, type ServiceShift } from "@/lib/time";

export function useRestaurantData(shift: ServiceShift = "night") {
  const [date, setDate] = useState(todayISODate);
  const [venueId, setVenueIdState] = useState<string | null>(null);
  const [venueReady, setVenueReady] = useState(false);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [floor, setFloor] = useState<FloorState | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const requestId = useRef(0);

  const setVenueId = useCallback((id: string) => {
    setVenueIdState(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/auth/status");
        const body = (await res.json()) as {
          authenticated?: boolean;
          venue?: { id?: string } | null;
        };
        if (!cancelled && body.authenticated && body.venue?.id) {
          setVenueIdState(body.venue.id);
        }
      } catch {
        /* the gate stays until a bar session exists */
      } finally {
        if (!cancelled) setVenueReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const leaveVenue = useCallback(() => {
    void (async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        /* ignore */
      }
      setVenueIdState(null);
      setFloor(null);
      setReservations([]);
      setNeedsUnlock(false);
    })();
  }, []);

  const refresh = useCallback(
    async (nextDate = date, nextVenueId = venueId) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const venueQuery = nextVenueId
          ? `&venue=${encodeURIComponent(nextVenueId)}`
          : "";
        const floorParams = new URLSearchParams();
        if (nextVenueId) floorParams.set("venue", nextVenueId);
        if (nextDate) floorParams.set("date", nextDate);
        floorParams.set("shift", shift);
        const floorUrl = `/api/floor?${floorParams.toString()}`;
        const [floorRes, reservationRes] = await Promise.all([
          fetch(floorUrl),
          fetch(
            `/api/reservations?date=${encodeURIComponent(nextDate)}${venueQuery}`,
          ),
        ]);

        if (id !== requestId.current) return;
        if (floorRes.status === 401 || reservationRes.status === 401) {
          setNeedsUnlock(true);
          setVenueIdState(null);
          setFloor(null);
          setReservations([]);
          return;
        }

        if (!floorRes.ok || !reservationRes.ok) {
          let detail = "";
          try {
            const body = !floorRes.ok
              ? ((await floorRes.json()) as { message?: string })
              : ((await reservationRes.json()) as { message?: string });
            detail = body.message?.trim() || "";
          } catch {
            detail = "";
          }
          if (/relation ["']?venues["']? does not exist/i.test(detail)) {
            throw new Error(
              "Falta la tabla venues en Supabase. Pega migrations/002_venues.sql en el SQL Editor y pulsa Run.",
            );
          }
          if (/column .*venue_id.* does not exist/i.test(detail)) {
            throw new Error(
              "Falta la columna venue_id. Pega migrations/002_venues.sql en el SQL Editor y pulsa Run.",
            );
          }
          throw new Error(
            detail
              ? `No se pudieron cargar los datos: ${detail}`
              : `No se pudieron cargar los datos (${floorRes.status}/${reservationRes.status})`,
          );
        }

        if (id !== requestId.current) return;
        setNeedsUnlock(false);
        const floorData = (await floorRes.json()) as FloorState;
        const reservationData = (await reservationRes.json()) as {
          reservations: Reservation[];
        };
        setFloor(floorData);
        setVenues(floorData.venues ?? []);
        setReservations(reservationData.reservations);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err.message : "Error de carga");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [date, venueId, shift],
  );

  useEffect(() => {
    if (!venueReady) return;
    if (!venueId) {
      setLoading(false);
      return;
    }
    void refresh(date, venueId);
  }, [date, venueId, shift, refresh, venueReady]);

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
        setVenueIdState(null);
        setFloor(null);
        setReservations([]);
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
    venueReady,
    leaveVenue,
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
