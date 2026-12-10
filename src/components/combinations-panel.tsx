"use client";

import { useEffect, useMemo, useState } from "react";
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
  selected,
  onToggle,
  onClearSelection,
}: {
  combinations: TableCombination[];
  tables: DiningTable[];
  rooms: Room[];
  venueId?: string;
  onRefresh: () => Promise<void>;
  selected: string[];
  onToggle: (tableId: string) => void;
  onClearSelection: () => void;
}) {
  const [name, setName] = useState("");
  const [minPax, setMinPax] = useState(2);
  const [maxPax, setMaxPax] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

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

  useEffect(() => {
    if (selected.length === 0) {
      setName("");
      return;
    }
    const labels = tables
      .filter((table) => selected.includes(table.id))
      .map((table) => table.label)
      .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    setName(labels.join("+"));
  }, [selected, tables]);

  const savedCombinations = combinations.filter(
    (combo) => combo.table_ids.length >= 2,
  );

  async function create() {
    if (selected.length < 2) {
      setError("Elige al menos dos mesas");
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
    const wanted = [...selected].sort().join("\0");
    const duplicate = savedCombinations.some(
      (combo) => [...combo.table_ids].sort().join("\0") === wanted,
    );
    if (duplicate) {
      setNote(null);
      setError("Ya existe");
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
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
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        throw new Error(body.message || body.error || "No se pudo guardar");
      }
      setNote(`Añadida ${name.trim()}`);
      onClearSelection();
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
        Pon el mínimo y el máximo. Marca dos mesas en el plano, o aquí abajo, y
        pulsa Más. Los números se quedan: marca otras dos y vuelve a pulsar Más.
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
                    onClick={() => onToggle(table.id)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-sm transition",
                      active
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--brand)]",
                    )}
                  >
                    {table.label}
                    <span className="ml-1 opacity-70">
                      · {roomName.get(table.room_id) ?? "Salón"}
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
            <Label htmlFor="combo-min">Mín. comensales</Label>
            <Input
              id="combo-min"
              type="number"
              min={1}
              value={minPax}
              onChange={(e) => setMinPax(Number(e.target.value) || 1)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="combo-max">Máx. comensales</Label>
            <Input
              id="combo-max"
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
              disabled={busy || selected.length < 2}
              className="w-full gap-1.5"
            >
              <Plus className="size-4" />
              Más
            </Button>
          </div>
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {note && !error && (
          <p className="text-sm font-medium text-[var(--ink)]">{note}</p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="font-medium text-[var(--ink)]">
          Combinaciones guardadas ({savedCombinations.length})
        </h3>
        {savedCombinations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--line)] px-3 py-6 text-center text-sm text-muted-foreground">
            Todavía no hay combinaciones. Hacen falta al menos dos mesas.
          </p>
        ) : (
          savedCombinations.map((combo) => (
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
