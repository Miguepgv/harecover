"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DiningTable, Reservation } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ReservationForm({
  date,
  tables,
  venueId,
  onCreated,
  initial,
  onClose,
}: {
  date: string;
  tables: DiningTable[];
  venueId?: string;
  onCreated: () => Promise<void>;
  initial?: Reservation | null;
  onClose?: () => void;
}) {
  const [guestName, setGuestName] = useState(initial?.guest_name ?? "");
  const [time, setTime] = useState(initial?.reservation_time ?? "20:00");
  const [pax, setPax] = useState(initial?.pax ?? 2);
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [preferredTableId, setPreferredTableId] = useState(
    initial?.preferred_table_id ?? "",
  );
  const [tableIds, setTableIds] = useState<string[]>(initial?.table_ids ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleTable(id: string) {
    setTableIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        reservation_date: date,
        reservation_time: time,
        guest_name: guestName,
        phone,
        pax,
        notes,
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
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || "No se pudo guardar");
      }
      await onCreated();
      if (!initial) {
        setGuestName("");
        setPhone("");
        setNotes("");
        setPax(2);
        setPreferredTableId("");
        setTableIds([]);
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

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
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
            placeholder="Opcional"
            inputMode="tel"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="time">Hora</Label>
          <Input
            id="time"
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pax">Comensales (pax)</Label>
          <Input
            id="pax"
            type="number"
            min={1}
            required
            value={pax}
            onChange={(e) => setPax(Number(e.target.value) || 1)}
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

      <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3">
        <Label className="mb-2 block">Mesa / mesas (opcional)</Label>
        <p className="mb-2 text-xs text-muted-foreground">
          Elige una o varias mesas. Las combinaciones las configuras aparte.
        </p>
        <div className="flex flex-wrap gap-2">
          {sortedTables.map((table) => {
            const active = tableIds.includes(table.id);
            return (
              <button
                key={table.id}
                type="button"
                onClick={() => toggleTable(table.id)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition",
                  active
                    ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                    : "border-[var(--line)] bg-white hover:border-[var(--brand)]",
                )}
              >
                {table.label}
                <span className="ml-1 opacity-70">({table.seats})</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || !guestName.trim()}>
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
    </form>
  );
}
