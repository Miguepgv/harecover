"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DiningTable, Room, TableCombination } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CombinationsPanel({
  combinations,
  tables,
  rooms,
  venueId,
  onRefresh,
}: {
  combinations: TableCombination[];
  tables: DiningTable[];
  rooms: Room[];
  venueId?: string;
  onRefresh: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [minPax, setMinPax] = useState(2);
  const [maxPax, setMaxPax] = useState(4);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roomName = useMemo(
    () => new Map(rooms.map((r) => [r.id, r.name])),
    [rooms],
  );
  const labelById = useMemo(
    () => new Map(tables.map((t) => [t.id, t.label])),
    [tables],
  );

  const sortedTables = useMemo(
    () =>
      [...tables].sort((a, b) => {
        const roomCmp = (roomName.get(a.room_id) ?? "").localeCompare(
          roomName.get(b.room_id) ?? "",
          "es",
        );
        if (roomCmp !== 0) return roomCmp;
        return a.label.localeCompare(b.label, "es", { numeric: true });
      }),
    [tables, roomName],
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      if (next.length > 0) {
        const seats = tables
          .filter((t) => next.includes(t.id))
          .reduce((sum, t) => sum + t.seats, 0);
        const labels = tables
          .filter((t) => next.includes(t.id))
          .map((t) => t.label)
          .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
        setName(labels.join("+"));
        setMinPax(Math.max(1, Math.ceil(seats * 0.6)));
        setMaxPax(seats);
      }
      return next;
    });
  }

  async function create() {
    if (selected.length === 0) {
      setError("Elige al menos una mesa");
      return;
    }
    if (!name.trim()) {
      setError("Pon un nombre a la combinación");
      return;
    }
    if (maxPax < minPax) {
      setError("El máximo de pax debe ser ≥ al mínimo");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/combinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          min_pax: minPax,
          max_pax: maxPax,
          table_ids: selected,
          venue_id: venueId,
        }),
      });
      if (!res.ok) {
        throw new Error("No se pudo guardar");
      }
      setName("");
      setSelected([]);
      setMinPax(2);
      setMaxPax(4);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/combinations/${id}`, { method: "DELETE" });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <p className="text-sm text-muted-foreground">
        Las combinaciones se guardan en Supabase (tablas{" "}
        <code className="text-xs">table_combinations</code> y{" "}
        <code className="text-xs">table_combination_members</code>) y permanecen
        para siempre hasta que las borres.
      </p>

      <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-white p-4">
        <h3 className="font-medium text-[var(--ink)]">Nueva combinación</h3>

        <div>
          <Label className="mb-2 block">Mesas creadas</Label>
          {sortedTables.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay mesas. Crea alguna en el plano (Editar plano → Nueva mesa).
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {sortedTables.map((table) => {
                const active = selected.includes(table.id);
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => toggle(table.id)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-sm transition",
                      active
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--brand)]",
                    )}
                  >
                    {table.label}
                    <span className="ml-1 opacity-70">
                      · {roomName.get(table.room_id) ?? "Salón"} · {table.seats}{" "}
                      pax
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5 sm:col-span-3">
            <Label>Nombre</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. 1+2"
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Mín. pax</Label>
            <Input
              type="number"
              min={1}
              value={minPax}
              onChange={(e) => setMinPax(Number(e.target.value) || 1)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Máx. pax</Label>
            <Input
              type="number"
              min={1}
              value={maxPax}
              onChange={(e) => setMaxPax(Number(e.target.value) || 1)}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              onClick={() => void create()}
              disabled={busy || selected.length === 0}
              className="w-full gap-1.5"
            >
              <Plus className="size-4" />
              Añadir
            </Button>
          </div>
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="font-medium text-[var(--ink)]">
          Combinaciones guardadas ({combinations.length})
        </h3>
        {combinations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--line)] px-3 py-6 text-center text-sm text-muted-foreground">
            Todavía no hay combinaciones.
          </p>
        ) : (
          combinations.map((combo) => (
            <div
              key={combo.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2.5"
            >
              <div>
                <div className="font-medium">{combo.name}</div>
                <div className="text-sm text-muted-foreground">
                  {combo.min_pax}–{combo.max_pax} pax · Mesas{" "}
                  {combo.table_ids
                    .map((id) => labelById.get(id) ?? "?")
                    .join("+")}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void remove(combo.id)}
                className="gap-1 text-destructive"
              >
                <Trash2 className="size-3.5" />
                Eliminar
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
