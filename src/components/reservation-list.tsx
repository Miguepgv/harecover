"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  CheckCircle2,
  Phone,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { STATUS_LABEL, statusTone } from "@/lib/status";
import type { Reservation, ReservationStatus } from "@/lib/types";
import { formatTimeDisplay } from "@/lib/time";
import { cn } from "@/lib/utils";

type SortKey = "time" | "name" | "pax" | "table";
type SortDir = "asc" | "desc";

export function ReservationList({
  reservations,
  onRefresh,
  onEdit,
}: {
  reservations: Reservation[];
  onRefresh: () => Promise<void>;
  onEdit: (reservation: Reservation) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [sortKey, setSortKey] = useState<SortKey>("time");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...reservations];

    if (statusFilter === "active") {
      list = list.filter(
        (r) => r.status === "confirmed" || r.status === "arrived",
      );
    } else if (statusFilter !== "all") {
      list = list.filter((r) => r.status === statusFilter);
    }

    if (q) {
      list = list.filter((r) => {
        const haystack = [
          r.guest_name,
          r.phone ?? "",
          r.notes ?? "",
          r.table_labels.join(" "),
          String(r.pax),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") {
        cmp = a.guest_name.localeCompare(b.guest_name, "es");
      } else if (sortKey === "pax") {
        cmp = a.pax - b.pax;
      } else if (sortKey === "table") {
        cmp = (a.table_labels[0] ?? "").localeCompare(
          b.table_labels[0] ?? "",
          "es",
          { numeric: true },
        );
      } else {
        cmp = a.reservation_time.localeCompare(b.reservation_time);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [reservations, query, statusFilter, sortKey, sortDir]);

  async function setStatus(id: string, status: ReservationStatus) {
    setBusyId(id);
    try {
      await fetch(`/api/reservations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, teléfono, mesa..."
          className="sm:max-w-sm"
        />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Activas del día</SelectItem>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="confirmed">Confirmadas</SelectItem>
            <SelectItem value="arrived">Han llegado</SelectItem>
            <SelectItem value="completed">Terminadas</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["time", "Hora"],
            ["name", "Nombre"],
            ["pax", "Pax"],
            ["table", "Mesa"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={sortKey === key ? "default" : "outline"}
            onClick={() => toggleSort(key)}
            className="gap-1"
          >
            {sortKey === key && sortDir === "desc" ? (
              <ArrowUpAZ className="size-3.5" />
            ) : (
              <ArrowDownAZ className="size-3.5" />
            )}
            {label}
          </Button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-auto pr-1">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line)] bg-white/60 px-4 py-10 text-center text-sm text-muted-foreground">
            No hay reservas con estos filtros.
          </div>
        ) : (
          filtered.map((reservation) => {
            const tone = statusTone(reservation.status);
            return (
              <article
                key={reservation.id}
                className={cn(
                  "rounded-2xl border p-3 shadow-sm transition sm:p-4",
                  tone.fill,
                  tone.border,
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={cn("text-base font-semibold", tone.text)}>
                        {reservation.guest_name}
                      </h3>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                          tone.chip,
                        )}
                      >
                        {STATUS_LABEL[reservation.status]}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm opacity-90">
                      <span className="font-medium">
                        {formatTimeDisplay(reservation.reservation_time)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" />
                        {reservation.pax} pax
                      </span>
                      <span>
                        Mesa{" "}
                        {reservation.table_labels.length > 0
                          ? reservation.table_labels.join("+")
                          : "sin asignar"}
                      </span>
                      {reservation.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3.5" />
                          {reservation.phone}
                        </span>
                      )}
                    </div>
                    {reservation.notes && (
                      <p className="text-sm opacity-80">{reservation.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {reservation.status === "confirmed" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          void setStatus(reservation.id, "arrived")
                        }
                        disabled={busyId === reservation.id}
                        className="gap-1"
                      >
                        <CheckCircle2 className="size-4" />
                        Ha llegado
                      </Button>
                    )}
                    {reservation.status === "arrived" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void setStatus(reservation.id, "completed")
                        }
                        disabled={busyId === reservation.id}
                      >
                        Terminar
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onEdit(reservation)}
                    >
                      Editar
                    </Button>
                    {reservation.status !== "cancelled" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void setStatus(reservation.id, "cancelled")
                        }
                        disabled={busyId === reservation.id}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
