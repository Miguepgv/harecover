"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  CombinationSuggestion,
  DiningTable,
  Reservation,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function ReservationForm({
  date,
  tables,
  fetchSuggestions,
  onCreated,
  initial,
  onClose,
}: {
  date: string;
  tables: DiningTable[];
  fetchSuggestions: (
    pax: number,
    time: string,
    preferredTableId?: string | null,
  ) => Promise<CombinationSuggestion[]>;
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
  const [suggestions, setSuggestions] = useState<CombinationSuggestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (pax < 1) return;
      const result = await fetchSuggestions(
        pax,
        time,
        preferredTableId || null,
      );
      if (cancelled) return;
      setSuggestions(result);

      if (initial) return;

      const stillValid = result.some(
        (s) =>
          s.available &&
          s.combination.table_ids.length === tableIds.length &&
          s.combination.table_ids.every((id) => tableIds.includes(id)),
      );
      if (!stillValid) {
        const best = result.find((s) => s.available);
        setTableIds(best ? best.combination.table_ids : []);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // Intentionally exclude tableIds to avoid loops when auto-picking
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pax, time, preferredTableId, fetchSuggestions, initial]);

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
        preferred_table_id: preferredTableId || null,
        table_ids: tableIds,
        auto_assign: tableIds.length === 0,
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
          <Label>Preferencia de mesa (opcional)</Label>
          <Select
            value={preferredTableId || "__none__"}
            onValueChange={(value) =>
              setPreferredTableId(value === "__none__" ? "" : value)
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Sin preferencia" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Sin preferencia</SelectItem>
              {tables.map((table) => (
                <SelectItem key={table.id} value={table.id}>
                  Mesa {table.label} ({table.seats} pax)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
          <Sparkles className="size-4 text-[var(--brand)]" />
          Sugerencia de mesa por comensales
        </div>
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay combinaciones definidas para {pax} comensales. Crea
            combinaciones en el plano (juntar mesas) o elige mesas manualmente.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {suggestions.slice(0, 6).map((suggestion) => {
              const active =
                suggestion.combination.table_ids.length === tableIds.length &&
                suggestion.combination.table_ids.every((id) =>
                  tableIds.includes(id),
                );
              return (
                <button
                  key={suggestion.combination.id}
                  type="button"
                  disabled={!suggestion.available}
                  onClick={() =>
                    setTableIds(suggestion.combination.table_ids)
                  }
                  className={cn(
                    "flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition",
                    suggestion.available
                      ? "border-[var(--line)] bg-white hover:border-[var(--brand)]"
                      : "cursor-not-allowed border-transparent bg-black/5 opacity-60",
                    active && "border-[var(--brand)] ring-1 ring-[var(--brand)]",
                  )}
                >
                  <span>
                    <span className="font-medium">
                      {suggestion.combination.name}
                    </span>
                    <span className="ml-2 text-muted-foreground">
                      {suggestion.combination.min_pax}–
                      {suggestion.combination.max_pax} pax
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {suggestion.available
                      ? "Disponible"
                      : suggestion.reason || "No disponible"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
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
