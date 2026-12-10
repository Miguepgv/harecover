"use client";

import { Button } from "@/components/ui/button";
import type { Reservation, ReservationStatus } from "@/lib/types";

export function ReservationActions({
  reservation,
  busy = false,
  onStatus,
  onEdit,
}: {
  reservation: Reservation;
  busy?: boolean;
  onStatus: (id: string, status: ReservationStatus) => void;
  onEdit: (reservation: Reservation) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {reservation.status === "confirmed" && (
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "arrived")}
        >
          Ha llegado
        </Button>
      )}
      {reservation.status === "arrived" && (
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "completed")}
        >
          Se ha ido
        </Button>
      )}
      {reservation.status === "arrived" && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "confirmed")}
        >
          No ha llegado
        </Button>
      )}
      {reservation.status === "completed" && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "arrived")}
        >
          Volver a sentar
        </Button>
      )}
      {(reservation.status === "cancelled" || reservation.status === "no_show") && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "confirmed")}
        >
          Recuperar
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => onEdit(reservation)}
      >
        Modificar
      </Button>
      {reservation.status !== "cancelled" && reservation.status !== "completed" && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "cancelled")}
        >
          Cancelar
        </Button>
      )}
      {reservation.status === "confirmed" && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onStatus(reservation.id, "no_show")}
        >
          No show
        </Button>
      )}
    </div>
  );
}
