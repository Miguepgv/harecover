"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Check,
  Phone,
  Users,
} from "lucide-react";
import { ReservationActions } from "@/components/reservation-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { guestDisplayName, STATUS_LABEL, statusTone } from "@/lib/status";
import type { Reservation, ReservationStatus } from "@/lib/types";
import { formatTimeDisplay, shiftForTime, shiftLabel, type ServiceShift } from "@/lib/time";
import { cn } from "@/lib/utils";

type SortKey = "time" | "name" | "pax" | "table";
type SortDir = "asc" | "desc";

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function statusRank(status: ReservationStatus) {
  switch (status) {
    case "confirmed":
      return 0;
    case "arrived":
      return 1;
    case "completed":
      return 2;
    case "cancelled":
      return 3;
    default:
      return 4;
  }
}

const SECTION_LABEL = [
  "Pendientes de llegar",
  "Sentadas",
  "Se han ido",
  "Canceladas",
  "No show",
];

export function ReservationList({
  reservations,
  date,
  onRefresh,
  onEdit,
  shift,
}: {
  reservations: Reservation[];
  date: string;
  onRefresh: () => Promise<void>;
  onEdit: (reservation: Reservation) => void;
  shift?: ServiceShift;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [confirmFilter, setConfirmFilter] = useState<"all" | "confirmed" | "unconfirmed">("all");
  const [hourFilter, setHourFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("time");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewNote, setReviewNote] = useState<string | null>(null);

  const hours = useMemo(() => {
    const values = new Set<string>();
    for (const reservation of reservations) {
      if (shift && shiftForTime(reservation.reservation_time) !== shift) continue;
      values.add(formatTimeDisplay(reservation.reservation_time));
    }
    return [...values].sort();
  }, [reservations, shift]);
  const activeHour = hours.includes(hourFilter) ? hourFilter : "all";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...reservations];

    if (shift) {
      list = list.filter((r) => shiftForTime(r.reservation_time) === shift);
    }

    if (activeHour !== "all") {
      list = list.filter((r) => formatTimeDisplay(r.reservation_time) === activeHour);
    }

    if (statusFilter === "unconfirmed") {
      list = list.filter(
        (r) => !r.guest_confirmed && r.status !== "cancelled" && r.status !== "no_show",
      );
    } else if (statusFilter !== "all") {
      list = list.filter((r) => r.status === statusFilter);
    }

    if (confirmFilter === "confirmed") {
      list = list.filter((r) => r.guest_confirmed);
    } else if (confirmFilter === "unconfirmed") {
      list = list.filter(
        (r) => !r.guest_confirmed && r.status !== "cancelled" && r.status !== "no_show",
      );
    }

    if (q) {
      const needle = fold(q);
      list = list.filter((r) => {
        const haystack = fold(
          [
            r.guest_name,
            r.phone ?? "",
            r.email ?? "",
            r.notes ?? "",
            r.booked_by ?? "",
            r.table_labels.join(" "),
            String(r.pax),
          ].join(" "),
        );
        return haystack.includes(needle);
      });
    }

    list.sort((a, b) => {
      const group = statusRank(a.status) - statusRank(b.status);
      if (group !== 0) return group;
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
  }, [reservations, query, statusFilter, confirmFilter, activeHour, sortKey, sortDir, shift]);

  async function setStatus(id: string, status: ReservationStatus) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/reservations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = (await res.json()) as {
        reviewMail?: { sent?: boolean; skipped?: boolean; reason?: string };
      };
      if (
        status === "completed" &&
        body.reviewMail &&
        !body.reviewMail.skipped &&
        !body.reviewMail.sent
      ) {
        setReviewNote(
          `Marcada como se ha ido, pero el correo de valoración no se envió. ${body.reviewMail.reason ?? ""}`.trim(),
        );
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function markConfirmed(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/reservations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guest_confirmed: true }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function sendReviews(scope: "shift" | "day") {
    setReviewBusy(true);
    setReviewNote(null);
    try {
      const res = await fetch("/api/online/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          shift: scope === "shift" ? shift : undefined,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        sent?: number;
        failed?: number;
        pending?: number;
        reason?: string;
      };
      if (!res.ok) throw new Error(body.error || "No se pudo enviar");
      if (!body.pending) {
        setReviewNote("No hay reservas con correo pendientes de esta valoración.");
        return;
      }
      if (!body.sent && body.reason) {
        setReviewNote(body.reason);
        return;
      }
      setReviewNote(
        `Valoraciones enviadas: ${body.sent ?? 0}. Fallos: ${body.failed ?? 0}.`,
      );
    } catch (err) {
      setReviewNote(err instanceof Error ? err.message : "No se pudo enviar");
    } finally {
      setReviewBusy(false);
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
      {shift && (
        <p className="text-sm font-medium text-[var(--ink)]">
          Turno de {shiftLabel(shift).toLowerCase()}. El día llega hasta las 17:00 y la noche empieza a esa hora.
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, teléfono, mesa..."
          className="sm:max-w-sm"
        />
        <Select
          value={activeHour}
          onValueChange={setHourFilter}
        >
          <SelectTrigger className="w-full sm:w-36">
            <SelectValue placeholder="Hora" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las horas</SelectItem>
            {hours.map((hour) => (
              <SelectItem key={hour} value={hour}>
                {hour}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todo el turno</SelectItem>
            <SelectItem value="confirmed">Pendientes</SelectItem>
            <SelectItem value="arrived">Sentadas</SelectItem>
            <SelectItem value="completed">Se han ido</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem>
            <SelectItem value="no_show">No show</SelectItem>
            <SelectItem value="unconfirmed">No confirmadas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Confirmación</span>
        {(
          [
            ["all", "Todas"],
            ["confirmed", "Confirmadas"],
            ["unconfirmed", "Sin confirmar"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={confirmFilter === value ? "default" : "outline"}
            aria-pressed={confirmFilter === value}
            onClick={() => setConfirmFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {shift && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={reviewBusy}
            onClick={() => void sendReviews("shift")}
          >
            Valoraciones de este turno
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={reviewBusy}
          onClick={() => void sendReviews("day")}
        >
          Valoraciones del día
        </Button>
        {reviewNote && <span className="text-sm text-muted-foreground">{reviewNote}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Ordenar por</span>
        {(
          [
            ["time", "Hora"],
            ["name", "Nombre"],
            ["table", "Nº de mesa"],
            ["pax", "Comensales"],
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
          filtered.map((reservation, index) => {
            const tone = statusTone(reservation.status);
            const rank = statusRank(reservation.status);
            const showSection =
              statusFilter === "all" &&
              (index === 0 || statusRank(filtered[index - 1].status) !== rank);
            return (
              <div key={reservation.id} className="space-y-2">
              {showSection && (
                <h3 className="px-1 pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {SECTION_LABEL[rank]}
                </h3>
              )}
              <article
                onClick={() =>
                  setOpenId((current) =>
                    current === reservation.id ? null : reservation.id,
                  )
                }
                className={cn(
                  "cursor-pointer rounded-2xl border p-3 shadow-sm transition sm:p-4",
                  tone.fill,
                  tone.border,
                  openId === reservation.id && "ring-2 ring-[var(--brand)]",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={cn("text-base font-semibold", tone.text)}>
                        {guestDisplayName(reservation.guest_name)}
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
                        <a
                          href={`tel:${reservation.phone.replace(/[^\d+]/g, "")}`}
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex items-center gap-1 font-medium underline"
                        >
                          <Phone className="size-3.5" />
                          Llamar {reservation.phone}
                        </a>
                      )}
                      {reservation.email && <span>{reservation.email}</span>}
                      {reservation.source === "online" && <span>Online</span>}
                      {reservation.guest_confirmed && (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Check className="size-3.5" />
                          Confirmada
                        </span>
                      )}
                      {reservation.booked_by && (
                        <span>Apunta {reservation.booked_by}</span>
                      )}
                    </div>
                    {reservation.notes && (
                      <p className="text-sm opacity-80">{reservation.notes}</p>
                    )}
                  </div>

                  {openId === reservation.id && (
                    <div
                      className="flex flex-wrap gap-2"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {!reservation.guest_confirmed &&
                        reservation.status !== "cancelled" &&
                        reservation.status !== "no_show" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId === reservation.id}
                            onClick={() => void markConfirmed(reservation.id)}
                          >
                            <Check className="size-3.5" />
                            Marcar confirmada
                          </Button>
                        )}
                      <ReservationActions
                        reservation={reservation}
                        busy={busyId === reservation.id}
                        onStatus={(id, status) => void setStatus(id, status)}
                        onEdit={onEdit}
                      />
                    </div>
                  )}
                </div>
              </article>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
