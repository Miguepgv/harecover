"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { phoneKey } from "@/lib/phone";
import { turnGapMessage } from "@/lib/turn-gap";
import { selectionFit, tablesForParty } from "@/lib/suggestions";
import {
  formatTimeDisplay,
  shiftForTime,
  type ServiceShift,
} from "@/lib/time";
import type {
  CustomerLookup,
  DiningTable,
  Reservation,
  TableCombination,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const PAX_OPTIONS = Array.from({ length: 20 }, (_, index) => String(index + 1));
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => pad2(hour));
const MINUTE_OPTIONS = ["00", "15", "30", "45"];

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function nearestQuarter(minute: string) {
  const value = Number(minute) || 0;
  const nearest = [0, 15, 30, 45].reduce((best, option) =>
    Math.abs(option - value) < Math.abs(best - value) ? option : best,
  );
  return pad2(nearest);
}

function QuarterTimeInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [hourText, minuteText] = formatTimeDisplay(value).split(":");
  const hour = HOUR_OPTIONS.includes(hourText) ? hourText : pad2(Number(hourText) || 0);
  const minute = MINUTE_OPTIONS.includes(minuteText) ? minuteText : nearestQuarter(minuteText);

  return (
    <div className="flex items-center gap-1">
      <Select
        value={hour}
        onValueChange={(next) => onChange(`${next}:${minute}`)}
      >
        <SelectTrigger id={id} aria-label="Horas" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {HOUR_OPTIONS.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span aria-hidden className="text-muted-foreground">
        :
      </span>
      <Select
        value={minute}
        onValueChange={(next) => onChange(`${hour}:${next}`)}
      >
        <SelectTrigger id={`${id}-minutes`} aria-label="Minutos" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MINUTE_OPTIONS.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function paxChoices(current: number) {
  const value = String(current);
  return PAX_OPTIONS.includes(value) ? PAX_OPTIONS : [value, ...PAX_OPTIONS];
}

function sameTables(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((id, index) => id === b[index]);
}

function fitWarning(fit: {
  min: number;
  max: number;
  labels: string[];
  reason: "more" | "fewer";
}, pax: number) {
  const one = fit.labels.length === 1;
  const names = fit.labels.join(", ");
  const range =
    fit.min === fit.max ? `${fit.min} comensales` : `${fit.min}–${fit.max} comensales`;
  const size =
    fit.reason === "more"
      ? "más de los que necesita esta reserva"
      : "menos de los que necesita esta reserva";
  const question = one ? "¿La coges igual?" : "¿Las coges igual?";
  return `${one ? "La mesa" : "Las mesas"} ${names} ${one ? "es" : "son"} para ${range}, ${size} (${pax}). ${question}`;
}

export function ReservationForm({
  date,
  tables,
  combinations = [],
  venueId,
  onCreated,
  initial,
  onClose,
  onTablesChange,
  selectedTableIds,
  onSelectedTableIdsChange,
  reservations = [],
  serviceShift,
  onTimeChange,
  splitCards = false,
  blockedTableIds = [],
  defaultTableIds,
}: {
  date: string;
  tables: DiningTable[];
  combinations?: TableCombination[];
  venueId?: string;
  onCreated: (info?: { mailWarning?: string }) => Promise<void>;
  initial?: Reservation | null;
  onClose?: () => void;
  onTablesChange?: (tableIds: string[]) => void;
  selectedTableIds?: string[];
  onSelectedTableIdsChange?: (tableIds: string[]) => void;
  reservations?: Reservation[];
  serviceShift?: ServiceShift;
  onTimeChange?: (time: string) => void;
  /** En el móvil separa los datos, las mesas y deja el resumen detrás. */
  splitCards?: boolean;
  blockedTableIds?: string[];
  defaultTableIds?: string[];
}) {
  const [guestName, setGuestName] = useState(initial?.guest_name ?? "");
  const [reservationDate, setReservationDate] = useState(
    initial?.reservation_date?.slice(0, 10) ?? date,
  );
  const [time, setTime] = useState(initial?.reservation_time ?? "20:00");
  const [pax, setPax] = useState(initial?.pax ?? 2);
  const [paxDraft, setPaxDraft] = useState(String(initial?.pax ?? 2));
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [bookedBy, setBookedBy] = useState(initial?.booked_by ?? "");
  const [preferredTableId, setPreferredTableId] = useState(
    initial?.preferred_table_id ?? defaultTableIds?.[0] ?? "",
  );
  const [internalTableIds, setInternalTableIds] = useState<string[]>(
    initial?.table_ids ?? defaultTableIds ?? [],
  );
  const tableIds = onSelectedTableIdsChange
    ? (selectedTableIds ?? [])
    : internalTableIds;

  function setTableIds(next: string[] | ((prev: string[]) => string[])) {
    const resolved = typeof next === "function" ? next(tableIds) : next;
    if (onSelectedTableIdsChange) onSelectedTableIdsChange(resolved);
    else setInternalTableIds(resolved);
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptFitKey, setAcceptFitKey] = useState<string | null>(null);
  const [fitPromptKey, setFitPromptKey] = useState<string | null>(null);
  const fitAlertRef = useRef<HTMLDivElement>(null);
  const [customer, setCustomer] = useState<CustomerLookup | null>(null);

  useEffect(() => {
    if (onSelectedTableIdsChange) return;
    onTablesChange?.(tableIds);
  }, [onSelectedTableIdsChange, onTablesChange, tableIds]);

  useEffect(() => {
    if (!serviceShift) return;
    if (shiftForTime(time) === serviceShift) return;
    const next = serviceShift === "day" ? "14:00" : "20:00";
    setTime(next);
    onTimeChange?.(next);
    setError(gapFor(tableIds, next));
  }, [serviceShift, time, onTimeChange]);

  const shiftTables = useMemo(() => {
    const counts = new Map<string, number>();
    const seated = new Set<string>();
    const current = shiftForTime(time);
    for (const reservation of reservations) {
      if (
        reservation.status === "cancelled" ||
        reservation.status === "completed" ||
        reservation.status === "no_show"
      ) {
        continue;
      }
      if (initial && reservation.id === initial.id) continue;
      if (shiftForTime(reservation.reservation_time) !== current) continue;
      for (const id of reservation.table_ids) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
        if (reservation.status === "arrived") seated.add(id);
      }
    }
    return { counts, seated };
  }, [reservations, time, initial]);

  useEffect(() => {
    const key = phoneKey(phone);
    if (!key) {
      setCustomer(null);
      return;
    }
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ phone: key });
      if (venueId) params.set("venue", venueId);
      void fetch(`/api/customers?${params.toString()}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: CustomerLookup | null) => {
          if (!data) return;
          setCustomer(data);
          if (data.name) setGuestName(data.name);
        })
        .catch(() => setCustomer(null));
    }, 350);
    return () => window.clearTimeout(handle);
  }, [phone, venueId]);

  const party = useMemo(
    () => tablesForParty(pax, tables, combinations),
    [pax, tables, combinations],
  );
  const fit = useMemo(
    () => selectionFit(pax, tableIds, tables, combinations),
    [pax, tableIds, tables, combinations],
  );
  const fitKey = `${pax}|${[...tableIds].sort().join(",")}`;
  const fitAccepted = !fit.ok && acceptFitKey === fitKey;
  const savedAsCombo = combinations.some((combo) =>
    sameTables(tableIds, combo.table_ids),
  );

  function gapFor(ids: string[], at = time) {
    return turnGapMessage({
      reservations: reservations ?? [],
      date: reservationDate,
      time: at,
      tableIds: ids,
      ignoreId: initial?.id,
    });
  }

  function toggleTable(id: string) {
    if (tableIds.includes(id)) {
      setTableIds((prev) => prev.filter((item) => item !== id));
      return;
    }
    const gap = gapFor([id]);
    if (gap) {
      setError(gap);
      return;
    }
    setError(null);
    setTableIds((prev) => [...prev, id]);
  }

  function chooseTables(ids: string[]) {
    const gap = gapFor(ids);
    if (gap) {
      setError(gap);
      return;
    }
    setError(null);
    setTableIds(ids);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tableIds.length === 0) {
      setError("Elige al menos una mesa. Sin mesa la reserva no sale en el plano.");
      return;
    }
    const gap = gapFor(tableIds);
    if (gap) {
      setError(gap);
      return;
    }
    if (!fit.ok && acceptFitKey !== fitKey) {
      setFitPromptKey(fitKey);
      setError(null);
      fitAlertRef.current?.scrollIntoView({ block: "nearest" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        reservation_date: reservationDate,
        reservation_time: time,
        guest_name: guestName,
        phone,
        email,
        pax,
        notes,
        booked_by: bookedBy,
        preferred_table_id: preferredTableId || tableIds[0] || null,
        table_ids: tableIds,
        auto_assign: false,
        venue_id: venueId,
      };

      const res = await fetch(
        initial ? `/api/reservations/${initial.id}` : "/api/reservations",
        {
          method: initial ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as {
        error?: string;
        mail?: { sent?: boolean; skipped?: boolean; reason?: string };
      };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo guardar");
      }
      const mailWarning =
        !initial && email.trim() && data.mail && !data.mail.skipped && !data.mail.sent
          ? `Reserva guardada, pero el correo no se envió. ${data.mail.reason ?? "Revisa el correo en Configuración → Reservas online."}`
          : undefined;
      await onCreated(mailWarning ? { mailWarning } : undefined);
      if (!initial) {
        setGuestName("");
        setPhone("");
        setEmail("");
        setNotes("");
        setPax(2);
        setPaxDraft("2");
        setReservationDate(date);
        setPreferredTableId("");
        setTableIds([]);
        setCustomer(null);
      }
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  const sortedTables = [...tables].sort((a, b) =>
    a.label.localeCompare(b.label, "es", { numeric: true }),
  );

  const card =
    "rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm backdrop-blur";

  return (
    <form
      onSubmit={submit}
      className={
        splitCards
          ? "order-2 flex flex-col gap-4 lg:order-none lg:col-start-2 lg:row-start-2"
          : "grid gap-3"
      }
    >
      <div className={splitCards ? card : "contents"}>
        {splitCards && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-lg">
              Nueva reserva rápida
            </h2>
            <Button
              type="submit"
              disabled={saving || !guestName.trim() || !bookedBy.trim()}
            >
              {saving ? "Guardando..." : "Crear reserva"}
            </Button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="reservation-date">Día</Label>
          <Input
            id="reservation-date"
            type="date"
            required
            value={reservationDate}
            onChange={(event) => setReservationDate(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="guest">Nombre</Label>
          <Input
            id="guest"
            required
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Nombre del cliente"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="phone">Teléfono</Label>
          <Input
            id="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Para reconocer al cliente"
            inputMode="tel"
          />
          {customer?.known && (
            <div className="grid gap-1 text-sm">
              <p className="text-[var(--ink)]">
                {customer.visits === 0
                  ? "Todavía no ha venido"
                  : customer.visits === 1
                    ? "Ha venido 1 vez"
                    : `Ha venido ${customer.visits} veces`}
              </p>
              {customer.no_shows > 0 && (
                <p className="rounded-lg bg-amber-100 px-2 py-1 font-medium text-amber-950" role="alert">
                  {customer.no_shows === 1
                    ? "Tiene 1 no show"
                    : `Tiene ${customer.no_shows} no shows`}
                </p>
              )}
            </div>
          )}
          {customer && !customer.known && phoneKey(phone) && (
            <p className="text-sm text-muted-foreground">Cliente nuevo</p>
          )}
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="email">Correo</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Para escribirle al cliente"
            autoComplete="email"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="time">Hora</Label>
          <QuarterTimeInput
            id="time"
            value={time}
            onChange={(value) => {
              setTime(value);
              onTimeChange?.(value);
              setError(gapFor(tableIds, value));
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pax">Comensales</Label>
          <div className="flex gap-2">
            <Select
              value={String(pax)}
              onValueChange={(value) => {
                setPax(Number(value));
                setPaxDraft(value);
              }}
            >
              <SelectTrigger id="pax" className="min-w-0 flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {paxChoices(pax).map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              id="pax-manual"
              inputMode="numeric"
              aria-label="Comensales a mano"
              placeholder="A mano"
              value={paxDraft}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
                setPaxDraft(digits);
                if (digits) setPax(Number(digits));
              }}
              onBlur={() => {
                if (!paxDraft || Number(paxDraft) < 1) setPaxDraft(String(pax));
              }}
              className="w-20"
              title="Escribe el número si son más de 20"
            />
          </div>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="booked-by">Quién apunta</Label>
          <Input
            id="booked-by"
            required
            value={bookedBy}
            onChange={(e) => setBookedBy(e.target.value)}
            placeholder="Tu nombre"
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="notes">Anotaciones</Label>
          <Textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Alergias, celebración, ventana..."
            rows={3}
          />
        </div>
        </div>
      </div>

      <div className={splitCards ? card : "contents"}>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3">
        <Label className="mb-2 block">
          Mesas para {pax} comensales
        </Label>
        <p className="mb-2 text-xs text-muted-foreground">
          En verde, las que valen para ese número. En beige, las que ya tienen
          un turno. Si esa reserva está a menos de 2 horas, la mesa no se puede
          coger. En naranja oscuro, las que ya tienen dos. En verde más oscuro,
          las que están sentadas. En naranja claro, la que eliges.
        </p>
        {party.matching.length === 0 ? (
          <p className="mb-2 text-sm text-muted-foreground">
            No hay una combinación guardada para {pax} comensales.
          </p>
        ) : (
          <div className="mb-3 flex flex-wrap gap-2">
            {party.matching.map((combo) => {
              const chosen = sameTables(tableIds, combo.table_ids);
              return (
                <button
                  key={combo.id}
                  type="button"
                  onClick={() => chooseTables(combo.table_ids)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-left text-sm",
                    chosen
                      ? "border-orange-800 bg-orange-500 text-white"
                      : "border-emerald-700 bg-emerald-100 text-emerald-950",
                  )}
                >
                  <span className="font-medium">{combo.name}</span>
                  <span className={cn("ml-1", chosen ? "text-white/80" : "text-emerald-800")}>
                    {combo.min_pax}–{combo.max_pax}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {sortedTables.map((table) => {
            const active = tableIds.includes(table.id);
            const useful = party.useful.has(table.id);
            const count = shiftTables.counts.get(table.id) ?? 0;
            const doubled = count >= 2;
            const taken = count >= 1;
            const seated = shiftTables.seated.has(table.id);
            const blocked = blockedTableIds.includes(table.id);
            return (
              <button
                key={table.id}
                type="button"
                disabled={blocked}
                onClick={() => {
                  if (blocked) return;
                  toggleTable(table.id);
                }}
                title={
                  blocked
                    ? `Mesa ${table.label} bloqueada este día`
                    : doubled
                      ? `Mesa ${table.label}, ya tiene dos reservas en este turno`
                      : undefined
                }
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition",
                  active && doubled && "border-orange-950 bg-orange-700 text-white",
                  active &&
                    taken &&
                    !doubled &&
                    "border-orange-950 bg-orange-500 text-white",
                  active && !taken && "border-orange-700 bg-orange-300 text-orange-950",
                  !active && doubled && "border-orange-950 bg-orange-500 text-white",
                  !active &&
                    !doubled &&
                    seated &&
                    "border-[var(--status-arrived-border)] bg-[var(--status-arrived)] text-[var(--status-arrived-text)]",
                  !active &&
                    !doubled &&
                    taken &&
                    !seated &&
                    "border-[var(--status-confirmed-border)] bg-[var(--status-confirmed)] text-[var(--status-confirmed-text)]",
                  blocked && "border-slate-500 bg-slate-200 text-slate-700",
                  !blocked &&
                    !active &&
                    !taken &&
                    useful &&
                    "border-emerald-700 bg-emerald-100 text-emerald-950",
                  !blocked &&
                    !active &&
                    !taken &&
                    !useful &&
                    "border-[var(--line)] bg-white hover:border-orange-400",
                )}
              >
                {table.label}
              </button>
            );
          })}
        </div>
        {tableIds.length >= 2 && !savedAsCombo && (
          <p className="mt-3 rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-sm text-[var(--ink)]">
            {(() => {
              const chosen = tables.filter((table) => tableIds.includes(table.id));
              const min = chosen.reduce(
                (sum, table) => sum + (table.min_seats ?? 1),
                0,
              );
              const max = chosen.reduce(
                (sum, table) => sum + (table.seats ?? table.min_seats ?? 1),
                0,
              );
              const names = [...chosen]
                .sort((a, b) =>
                  a.label.localeCompare(b.label, "es", { numeric: true }),
                )
                .map((table) => table.label)
                .join(", ");
              if (pax < min || pax > max) {
                const range = min === max ? `${min}` : `${min}–${max}`;
                const size =
                  pax < min
                    ? "más de los que necesita esta reserva"
                    : "menos de los que necesita esta reserva";
                return `Las mesas ${names} no son una combinación guardada. Juntas son para ${range} comensales, ${size} (${pax}). Se pueden guardar igual.`;
              }
              return "No hay una combinación guardada con estas mesas. Se pueden guardar igual.";
            })()}
          </p>
        )}
        {(() => {
          const doubledLabels = sortedTables
            .filter(
              (table) =>
                tableIds.includes(table.id) && (shiftTables.counts.get(table.id) ?? 0) >= 1,
            )
            .map((table) => table.label);
          if (doubledLabels.length === 0) return null;
          const names = doubledLabels.join(", ");
          return (
            <p className="mt-3 rounded-lg bg-orange-100 px-2 py-1.5 text-sm font-medium text-orange-950" role="alert">
              {doubledLabels.length === 1
                ? `La mesa ${names} ya está cogida en este turno. Si la dejas, se dobla.`
                : `Las mesas ${names} ya están cogidas en este turno. Si las dejas, se doblan.`}
            </p>
          );
        })()}
        {!fit.ok && (
          <div
            ref={fitAlertRef}
            className="mt-3 rounded-lg bg-amber-100 px-2 py-2 text-sm text-amber-950"
            role="alert"
          >
            <p className="font-medium">{fitWarning(fit, pax)}</p>
            {fitAccepted ? (
              <p className="mt-1">De acuerdo, se guarda con estas mesas.</p>
            ) : (
              <Button
                type="button"
                size="sm"
                className="mt-2"
                onClick={() => setAcceptFitKey(fitKey)}
              >
                {fit.labels.length === 1 ? "Sí, cogerla igual" : "Sí, cogerlas igual"}
              </Button>
            )}
            {fitPromptKey === fitKey && !fitAccepted && (
              <p className="mt-2">
                Pulsa «{fit.labels.length === 1 ? "Sí, cogerla igual" : "Sí, cogerlas igual"}» si quieres guardarla así.
              </p>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={saving || !guestName.trim() || !bookedBy.trim()}
        >
          {saving
            ? "Guardando..."
            : initial
              ? "Guardar cambios"
              : "Crear reserva"}
        </Button>
        {onClose && (
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
        )}
      </div>
      </div>
    </form>
  );
}
