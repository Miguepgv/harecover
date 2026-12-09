"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link2,
  Move,
  Plus,
  Trash2,
  Unlink,
  Pencil,
  Check,
} from "lucide-react";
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
import type {
  DiningTable,
  Reservation,
  Room,
  TableCombination,
  TableHeightPreset,
  TableShape,
  TableSizePreset,
} from "@/lib/types";
import { statusTone } from "@/lib/status";
import { withPresetDimensions } from "@/lib/table-presets";
import { cn } from "@/lib/utils";

function patchTablePresets(
  table: DiningTable,
  patch: Partial<
    Pick<
      DiningTable,
      "size_preset" | "height_preset" | "shape" | "min_seats" | "seats" | "label"
    >
  >,
): DiningTable {
  const next = withPresetDimensions({
    size_preset: patch.size_preset ?? table.size_preset,
    height_preset: patch.height_preset ?? table.height_preset,
    shape: patch.shape ?? table.shape,
    min_seats: patch.min_seats ?? table.min_seats,
    seats: patch.seats ?? table.seats,
  });
  return {
    ...table,
    ...patch,
    ...next,
  };
}

type DragState = {
  tableId: string;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

export function FloorPlan({
  rooms,
  tables,
  combinations,
  reservations,
  editMode,
  onToggleEdit,
  onRefresh,
  venueId,
}: {
  rooms: Room[];
  tables: DiningTable[];
  combinations: TableCombination[];
  reservations: Reservation[];
  editMode: boolean;
  onToggleEdit: () => void;
  onRefresh: () => Promise<void>;
  venueId?: string;
}) {
  const [activeRoomId, setActiveRoomId] = useState(rooms[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [localTables, setLocalTables] = useState(tables);
  const [busy, setBusy] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  /** Positions we just saved; win over stale floor refreshes until server catches up. */
  const pendingPosRef = useRef(new Map<string, { x: number; y: number }>());

  dragRef.current = drag;

  const roomId = rooms.some((r) => r.id === activeRoomId)
    ? activeRoomId
    : rooms[0]?.id;

  const room = rooms.find((r) => r.id === roomId);
  const roomTables = useMemo(
    () => localTables.filter((t) => t.room_id === roomId),
    [localTables, roomId],
  );

  useEffect(() => {
    // Do not depend on `drag`: clearing drag must not re-apply old props.
    if (dragRef.current) return;
    setLocalTables(
      tables.map((t) => {
        const pending = pendingPosRef.current.get(t.id);
        if (!pending) return t;
        const serverX = Number(t.x);
        const serverY = Number(t.y);
        if (
          Math.abs(serverX - pending.x) < 0.5 &&
          Math.abs(serverY - pending.y) < 0.5
        ) {
          pendingPosRef.current.delete(t.id);
          return t;
        }
        return { ...t, x: pending.x, y: pending.y };
      }),
    );
  }, [tables]);

  const tableStatus = useMemo(() => {
    const map = new Map<string, Reservation>();
    for (const reservation of reservations) {
      if (
        reservation.status === "cancelled" ||
        reservation.status === "completed"
      ) {
        continue;
      }
      for (const tableId of reservation.table_ids) {
        const current = map.get(tableId);
        if (!current || reservation.status === "arrived") {
          map.set(tableId, reservation);
        }
      }
    }
    return map;
  }, [reservations]);

  const selectedCombinations = useMemo(() => {
    if (selectedIds.length === 0) return [];
    return combinations.filter((c) =>
      selectedIds.every((id) => c.table_ids.includes(id)) &&
      c.table_ids.length === selectedIds.length,
    );
  }, [combinations, selectedIds]);

  async function persistPosition(tableId: string, x: number, y: number) {
    const res = await fetch(`/api/tables/${tableId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ x, y }),
    });
    if (!res.ok) {
      throw new Error("No se pudo guardar la posición de la mesa");
    }
    return (await res.json()) as DiningTable;
  }

  function onPointerDown(
    event: React.PointerEvent,
    table: DiningTable,
  ) {
    if (!editMode) {
      setSelectedIds([table.id]);
      setEditingTableId(table.id);
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    setSelectedIds((prev) => {
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        return prev.includes(table.id)
          ? prev.filter((id) => id !== table.id)
          : [...prev, table.id];
      }
      return [table.id];
    });
    setEditingTableId(table.id);

    const start: DragState = {
      tableId: table.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: table.x,
      originY: table.y,
    };
    dragRef.current = start;
    setDrag(start);

    let latestX = table.x;
    let latestY = table.y;
    const roomWidth = room?.width ?? 900;
    const roomHeight = room?.height ?? 640;
    const pointerId = event.pointerId;
    const target = event.currentTarget;

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const scale =
        (canvasRef.current?.clientWidth ?? roomWidth) / roomWidth;
      latestX = Math.max(
        0,
        Math.min(roomWidth - 40, start.originX + (e.clientX - start.startX) / scale),
      );
      latestY = Math.max(
        0,
        Math.min(roomHeight - 40, start.originY + (e.clientY - start.startY) / scale),
      );
      setLocalTables((prev) =>
        prev.map((t) =>
          t.id === start.tableId ? { ...t, x: latestX, y: latestY } : t,
        ),
      );
    };

    const finish = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        /* already released */
      }

      const x = latestX;
      const y = latestY;
      pendingPosRef.current.set(start.tableId, { x, y });
      setLocalTables((prev) =>
        prev.map((t) =>
          t.id === start.tableId ? { ...t, x, y } : t,
        ),
      );
      dragRef.current = null;
      setDrag(null);

      void (async () => {
        try {
          const saved = await persistPosition(start.tableId, x, y);
          pendingPosRef.current.set(start.tableId, {
            x: Number(saved.x),
            y: Number(saved.y),
          });
          setLocalTables((prev) =>
            prev.map((t) =>
              t.id === start.tableId
                ? { ...t, x: Number(saved.x), y: Number(saved.y) }
                : t,
            ),
          );
        } catch (err) {
          console.error(err);
          pendingPosRef.current.delete(start.tableId);
          await onRefresh();
        }
      })();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  async function addTable() {
    if (!roomId) return;
    setBusy(true);
    try {
      await fetch("/api/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room_id: roomId,
          x: 40 + roomTables.length * 24,
          y: 40 + roomTables.length * 16,
          size_preset: "medium",
          height_preset: "low",
          shape: "square",
          min_seats: 2,
          seats: 4,
        }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function addRoom() {
    setBusy(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newRoomName || "Nuevo salón",
          venue_id: venueId,
        }),
      });
      const roomCreated = (await res.json()) as Room;
      setNewRoomName("");
      await onRefresh();
      setActiveRoomId(roomCreated.id);
    } finally {
      setBusy(false);
    }
  }

  async function removeRoom(targetId: string, label: string) {
    const ok = window.confirm(
      `¿Eliminar el salón «${label}» y todas sus mesas? Esta acción no se puede deshacer.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${targetId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo eliminar el salón");
        return;
      }
      setSelectedIds([]);
      setEditingTableId(null);
      if (activeRoomId === targetId || roomId === targetId) {
        setActiveRoomId("");
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteActiveRoom() {
    if (!roomId || !room) return;
    await removeRoom(roomId, room.name);
  }

  async function joinSelected() {
    if (selectedIds.length < 2) return;
    setBusy(true);
    try {
      await fetch("/api/combinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join",
          table_ids: selectedIds,
          venue_id: venueId,
        }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function splitSelectedCombination() {
    if (selectedCombinations.length === 0) return;
    setBusy(true);
    try {
      for (const combo of selectedCombinations) {
        if (combo.table_ids.length < 2) continue;
        await fetch(`/api/combinations/${combo.id}`, { method: "DELETE" });
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelectedTables() {
    if (selectedIds.length === 0) return;
    setBusy(true);
    try {
      for (const id of selectedIds) {
        await fetch(`/api/tables/${id}`, { method: "DELETE" });
      }
      setSelectedIds([]);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveTableEdits(table: DiningTable) {
    setBusy(true);
    try {
      await fetch(`/api/tables/${table.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: table.label,
          seats: table.seats,
          min_seats: table.min_seats,
          shape: table.shape,
          size_preset: table.size_preset,
          height_preset: table.height_preset,
        }),
      });
      setEditingTableId(null);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  const selectedTable =
    localTables.find((t) => t.id === editingTableId) ??
    roomTables.find((t) => t.id === editingTableId);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {rooms.map((r) => (
            <div
              key={r.id}
              className={cn(
                "inline-flex items-center overflow-hidden rounded-full text-sm font-medium",
                r.id === roomId
                  ? "bg-[var(--brand)] text-white"
                  : "bg-white/70 text-[var(--ink)]",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveRoomId(r.id);
                  setSelectedIds([]);
                }}
                className={cn(
                  "px-3 py-1.5 transition",
                  r.id !== roomId && "hover:bg-white",
                )}
              >
                {r.name}
              </button>
              {editMode && (
                <button
                  type="button"
                  title={`Borrar salón «${r.name}»`}
                  aria-label={`Borrar salón ${r.name}`}
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeRoom(r.id, r.name);
                  }}
                  className={cn(
                    "border-l px-2 py-1.5 transition",
                    r.id === roomId
                      ? "border-white/30 hover:bg-white/15"
                      : "border-[var(--line)] text-destructive hover:bg-red-50",
                  )}
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={editMode ? "default" : "outline"}
            size="sm"
            onClick={onToggleEdit}
            className="gap-1.5"
          >
            {editMode ? <Check className="size-4" /> : <Pencil className="size-4" />}
            {editMode ? "Listo" : "Editar plano"}
          </Button>
        </div>
      </div>

      {editMode && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--line)] bg-white/80 p-3">
          <Button type="button" size="sm" onClick={addTable} disabled={busy || !roomId}>
            <Plus className="size-4" />
            Nueva mesa
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={joinSelected}
            disabled={busy || selectedIds.length < 2}
          >
            <Link2 className="size-4" />
            Juntar mesas
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={splitSelectedCombination}
            disabled={busy || selectedCombinations.length === 0}
          >
            <Unlink className="size-4" />
            Separar combinación
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={deleteSelectedTables}
            disabled={busy || selectedIds.length === 0}
          >
            <Trash2 className="size-4" />
            Borrar mesa
          </Button>
          <div className="flex items-end gap-2">
            <div className="grid gap-1">
              <Label htmlFor="new-room" className="text-xs">
                Nuevo salón
              </Label>
              <Input
                id="new-room"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Nombre del salón"
                className="h-8 w-40"
              />
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={addRoom} disabled={busy}>
              <Plus className="size-4" />
              Crear salón
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={deleteActiveRoom}
            disabled={busy || !roomId}
            className="w-full sm:w-auto"
          >
            <Trash2 className="size-4" />
            Borrar salón actual
          </Button>
          <p className="w-full text-xs text-muted-foreground">
            Arrastra las mesas con el dedo o el ratón. Mantén pulsadas varias para juntarlas.
            En modo edición, la papelera de cada pestaña borra ese salón.
            {selectedIds.length > 0 && (
              <span className="ml-1 font-medium text-[var(--ink)]">
                Seleccionadas: {selectedIds.length}
              </span>
            )}
          </p>
        </div>
      )}

      {!room ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--line)] bg-white/50 p-8 text-center">
          <p className="text-sm font-medium text-[var(--ink)]">
            Plano en blanco
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Pulsa <strong>Editar plano</strong>, escribe el nombre del salón y
            <strong> Crear salón</strong>. Luego añade mesas y arrástralas.
          </p>
          {!editMode && (
            <Button type="button" size="sm" onClick={onToggleEdit} className="gap-1.5">
              <Pencil className="size-4" />
              Editar plano
            </Button>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--floor)] p-2 shadow-inner sm:p-3">
          <div
            ref={canvasRef}
            className="relative mx-auto origin-top touch-none"
            style={{
              width: "100%",
              maxWidth: room.width,
              aspectRatio: `${room.width} / ${room.height}`,
              backgroundImage:
                "linear-gradient(to right, color-mix(in oklab, var(--line) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--line) 55%, transparent) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
              backgroundColor: "color-mix(in oklab, white 70%, var(--floor))",
            }}
          >
            {roomTables.map((table) => {
              const reservation = tableStatus.get(table.id);
              const tone = reservation
                ? statusTone(reservation.status)
                : null;
              const selected = selectedIds.includes(table.id);
              const left = `${(table.x / room.width) * 100}%`;
              const top = `${(table.y / room.height) * 100}%`;
              const width = `${(table.width / room.width) * 100}%`;
              const height = `${(table.height / room.height) * 100}%`;

              return (
                <button
                  key={table.id}
                  type="button"
                  onPointerDown={(e) => onPointerDown(e, table)}
                  onDoubleClick={() => setEditingTableId(table.id)}
                  className={cn(
                    "absolute flex flex-col items-center justify-center border-2 text-center shadow-sm transition select-none",
                    table.shape === "round"
                      ? "rounded-full"
                      : table.shape === "square"
                        ? "rounded-xl"
                        : "rounded-lg",
                    table.height_preset === "high" &&
                      "shadow-[inset_0_0_0_2px_rgba(0,0,0,0.14)]",
                    tone
                      ? cn(tone.fill, tone.border, tone.text)
                      : "border-[var(--brand-soft)] bg-[var(--table-free)] text-[var(--ink)]",
                    selected && "ring-2 ring-[var(--brand)] ring-offset-2",
                    editMode && "cursor-grab active:cursor-grabbing",
                  )}
                  style={{ left, top, width, height }}
                >
                  <span className="text-sm font-semibold leading-none sm:text-base">
                    {table.label}
                  </span>
                  <span className="mt-0.5 text-[10px] opacity-80 sm:text-xs">
                    {table.min_seats ?? 1}-{table.seats}
                  </span>
                  {table.height_preset === "high" && (
                    <span className="text-[9px] font-medium uppercase tracking-wide opacity-70">
                      alta
                    </span>
                  )}
                  {reservation && (
                    <span className="mt-0.5 hidden max-w-[90%] truncate text-[10px] font-medium sm:block">
                      {reservation.guest_name.split(" ")[0]}
                    </span>
                  )}
                  {editMode && (
                    <Move className="pointer-events-none absolute right-1 top-1 size-3 opacity-50" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedTable && (
        <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1 sm:col-span-2 lg:col-span-4">
            <p className="text-sm font-medium text-[var(--ink)]">
              Editar mesa {selectedTable.label}
            </p>
            <p className="text-xs text-muted-foreground">
              Sin medidas: elige altura, tamaño y forma. Por defecto baja,
              mediana y cuadrada.
            </p>
          </div>
          <div className="grid gap-1">
            <Label>Etiqueta</Label>
            <Input
              value={selectedTable.label}
              onChange={(e) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? { ...t, label: e.target.value }
                      : t,
                  ),
                )
              }
            />
          </div>
          <div className="grid gap-1">
            <Label>Altura</Label>
            <Select
              value={selectedTable.height_preset ?? "low"}
              onValueChange={(value) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? patchTablePresets(t, {
                          height_preset: value as TableHeightPreset,
                        })
                      : t,
                  ),
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Baja</SelectItem>
                <SelectItem value="high">Alta</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Tamaño</Label>
            <Select
              value={selectedTable.size_preset ?? "medium"}
              onValueChange={(value) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? patchTablePresets(t, {
                          size_preset: value as TableSizePreset,
                        })
                      : t,
                  ),
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="small">Pequeña</SelectItem>
                <SelectItem value="medium">Mediana</SelectItem>
                <SelectItem value="large">Grande</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Forma</Label>
            <Select
              value={selectedTable.shape ?? "square"}
              onValueChange={(value) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? patchTablePresets(t, {
                          shape: value as TableShape,
                        })
                      : t,
                  ),
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="square">Cuadrada</SelectItem>
                <SelectItem value="rect">Rectangular</SelectItem>
                <SelectItem value="round">Redonda</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Comensales mín.</Label>
            <Input
              type="number"
              min={1}
              value={selectedTable.min_seats ?? 1}
              onChange={(e) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? patchTablePresets(t, {
                          min_seats: Number(e.target.value) || 1,
                        })
                      : t,
                  ),
                )
              }
            />
          </div>
          <div className="grid gap-1">
            <Label>Comensales máx.</Label>
            <Input
              type="number"
              min={1}
              value={selectedTable.seats}
              onChange={(e) =>
                setLocalTables((prev) =>
                  prev.map((t) =>
                    t.id === selectedTable.id
                      ? patchTablePresets(t, {
                          seats: Number(e.target.value) || 1,
                        })
                      : t,
                  ),
                )
              }
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
            <Button
              type="button"
              onClick={() => void saveTableEdits(selectedTable)}
              disabled={busy}
            >
              Guardar mesa
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditingTableId(null)}
            >
              Cerrar
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--table-free)] border border-[var(--brand-soft)]" />
          Libre
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--status-confirmed)] border border-[var(--status-confirmed-border)]" />
          Reservada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--status-arrived)] border border-[var(--status-arrived-border)]" />
          Ha llegado
        </span>
      </div>
    </div>
  );
}
