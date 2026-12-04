"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DiningTable, TableCombination } from "@/lib/types";

export function CombinationsPanel({
  combinations,
  tables,
  onRefresh,
}: {
  combinations: TableCombination[];
  tables: DiningTable[];
  onRefresh: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [minPax, setMinPax] = useState(2);
  const [maxPax, setMaxPax] = useState(4);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const labelById = new Map(tables.map((t) => [t.id, t.label]));

  async function create() {
    if (selected.length === 0 || !name.trim()) return;
    setBusy(true);
    try {
      await fetch("/api/combinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          min_pax: minPax,
          max_pax: maxPax,
          table_ids: selected,
        }),
      });
      setName("");
      setSelected([]);
      await onRefresh();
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
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Define rangos de comensales por mesa o por grupo de mesas. Así, al
        crear una reserva (o en futuras reservas online), el sistema sugiere o
        asigna automáticamente la combinación adecuada.
      </p>

      <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Nombre</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. 1+2 o Mesa 5"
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
        <div className="sm:col-span-2">
          <Label className="mb-2 block">Mesas incluidas</Label>
          <div className="flex flex-wrap gap-2">
            {tables.map((table) => {
              const active = selected.includes(table.id);
              return (
                <button
                  key={table.id}
                  type="button"
                  onClick={() =>
                    setSelected((prev) =>
                      active
                        ? prev.filter((id) => id !== table.id)
                        : [...prev, table.id],
                    )
                  }
                  className={
                    active
                      ? "rounded-full bg-[var(--brand)] px-3 py-1 text-sm text-white"
                      : "rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1 text-sm"
                  }
                >
                  {table.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="sm:col-span-2">
          <Button type="button" onClick={create} disabled={busy}>
            Guardar combinación
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {combinations.map((combo) => (
          <div
            key={combo.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2"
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
            >
              Eliminar
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
