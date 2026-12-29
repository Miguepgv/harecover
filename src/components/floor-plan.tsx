"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Link2,
  ListChecks,
  Lock,
  Minus,
  Move,
  NotebookText,
  Plus,
  RotateCw,
  Square,
  Trash2,
  Type,
  Unlink,
} from "lucide-react";
import { ReservationActions } from "@/components/reservation-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  FloorFixture,
  FloorFixtureKind,
  Reservation,
  ReservationStatus,
  Room,
  TableHeightPreset,
  TableShape,
  TableSizePreset,
} from "@/lib/types";
import { guestDisplayName, STATUS_LABEL, statusTone } from "@/lib/status";
import { formatTimeDisplay, shiftForTime, timesConflict, type ServiceShift } from "@/lib/time";
import { turnGapMessage } from "@/lib/turn-gap";
import { dimensionsForPreset, withPresetDimensions } from "@/lib/table-presets";
import { cn } from "@/lib/utils";

const SEAT_OPTIONS = Array.from({ length: 20 }, (_, index) => String(index + 1));

function numbersForQuery(query: string) {
  if (!query) {
    return Array.from({ length: 99 }, (_, index) => String(index + 1));
  }
  const century = Number(query[0]);
  if (!century) return [];
  const block = Array.from({ length: 100 }, (_, index) =>
    String(century * 100 + index),
  );
  if (query.length === 1) return block;
  return block.filter((number) => number.startsWith(query));
}

function seatChoices(current: number | null) {
  if (current == null) return SEAT_OPTIONS;
  const value = String(current);
  return SEAT_OPTIONS.includes(value) ? SEAT_OPTIONS : [value, ...SEAT_OPTIONS];
}

function patchTablePresets(
  table: DiningTable,
  patch: Partial<
    Pick<
      DiningTable,
      | "size_preset"
      | "height_preset"
      | "shape"
      | "orientation"
      | "min_seats"
      | "seats"
      | "label"
    >
  >,
): DiningTable {
  const next = withPresetDimensions({
    size_preset: patch.size_preset ?? table.size_preset,
    height_preset: patch.height_preset ?? table.height_preset,
    shape: patch.shape ?? table.shape,
    orientation: patch.orientation ?? table.orientation,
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

function formatDay(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "este día";
  const [, month, day] = iso.split("-");
  return `${Number(day)}/${Number(month)}`;
}

function rotateSoloPlacement(
  table: DiningTable,
  room: { width: number; height: number },
) {
  const orientation =
    table.shape === "rect"
      ? table.orientation === "vertical"
        ? "horizontal"
        : "vertical"
      : table.orientation;
  const dims = dimensionsForPreset(table.size_preset, table.shape, orientation);
  const centerX = table.x + table.width / 2;
  const centerY = table.y + table.height / 2;
  let x = centerX - dims.width / 2;
  let y = centerY - dims.height / 2;
  x = Math.max(0, Math.min(room.width - dims.width, x));
  y = Math.max(0, Math.min(room.height - dims.height, y));
  return {
    id: table.id,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    width: dims.width,
    height: dims.height,
    orientation: table.shape === "rect" ? orientation : null,
  };
}

function rotateJoinedPlacement(
  members: DiningTable[],
  room: { width: number; height: number },
) {
  const minX = Math.min(...members.map((table) => table.x));
  const minY = Math.min(...members.map((table) => table.y));
  const maxX = Math.max(...members.map((table) => table.x + table.width));
  const maxY = Math.max(...members.map((table) => table.y + table.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const next = members.map((table) => {
    const orientation =
      table.shape === "rect"
        ? table.orientation === "vertical"
          ? "horizontal"
          : "vertical"
        : table.orientation;
    const dims = dimensionsForPreset(table.size_preset, table.shape, orientation);
    const tableCenterX = table.x + table.width / 2;
    const tableCenterY = table.y + table.height / 2;
    const nextCenterX = centerX + (tableCenterY - centerY);
    const nextCenterY = centerY - (tableCenterX - centerX);
    return {
      id: table.id,
      x: nextCenterX - dims.width / 2,
      y: nextCenterY - dims.height / 2,
      width: dims.width,
      height: dims.height,
      orientation: table.shape === "rect" ? orientation : null,
    };
  });
  const boxMinX = Math.min(...next.map((table) => table.x));
  const boxMinY = Math.min(...next.map((table) => table.y));
  const boxMaxX = Math.max(...next.map((table) => table.x + table.width));
  const boxMaxY = Math.max(...next.map((table) => table.y + table.height));
  let shiftX = 0;
  let shiftY = 0;
  if (boxMinX < 0) shiftX = -boxMinX;
  else if (boxMaxX > room.width) shiftX = room.width - boxMaxX;
  if (boxMinY < 0) shiftY = -boxMinY;
  else if (boxMaxY > room.height) shiftY = room.height - boxMaxY;
  return next.map((table) => ({
    ...table,
    x: Math.round((table.x + shiftX) * 10) / 10,
    y: Math.round((table.y + shiftY) * 10) / 10,
  }));
}

export function FloorPlan({
  rooms,
  tables,
  fixtures,
  reservations,
  variant,
  date,
  onRefresh,
  venueId,
  comboPick,
  highlightTableIds,
  onModifyReservation,
  onReserveTable,
  shift,
  blockedTableIds = [],
  foreverBlockedIds = [],
  bookingTime,
}: {
  rooms: Room[];
  tables: DiningTable[];
  fixtures: FloorFixture[];
  reservations: Reservation[];
  variant: "day" | "config";
  date?: string;
  onRefresh: () => Promise<void>;
  venueId?: string;
  comboPick?: {
    selectedIds: string[];
    onToggle: (tableId: string) => void;
  };
  highlightTableIds?: string[];
  onModifyReservation?: (reservation: Reservation) => void;
  onReserveTable?: (tableId: string) => void;
  shift?: ServiceShift;
  blockedTableIds?: string[];
  foreverBlockedIds?: string[];
  bookingTime?: string;
}) {
  const [activeRoomId, setActiveRoomId] = useState(rooms[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [multiSelect, setMultiSelect] = useState(false);
  const [layoutMode, setLayoutMode] = useState(false);
  const [blockMode, setBlockMode] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [localTables, setLocalTables] = useState(tables);
  const [localFixtures, setLocalFixtures] = useState(fixtures);
  const [busy, setBusy] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [actionTableId, setActionTableId] = useState<string | null>(null);
  const [hourFilter, setHourFilter] = useState("all");
  const [hoverReservationId, setHoverReservationId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [moving, setMoving] = useState<Reservation | null>(null);
  const [moveTableIds, setMoveTableIds] = useState<string[]>([]);
  const [moveFromTableId, setMoveFromTableId] = useState<string | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInPax, setWalkInPax] = useState("4");

  function gapOn(tableId: string) {
    if (!bookingTime || !date) return null;
    if (highlightTableIds?.includes(tableId)) return null;
    return turnGapMessage({
      reservations,
      date,
      time: bookingTime,
      tableIds: [tableId],
    });
  }
  const [moveError, setMoveError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [numberQuery, setNumberQuery] = useState("");
  const [dayName, setDayName] = useState("");
  const canvasRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [floorFit, setFloorFit] = useState(1);
  const dragRef = useRef<DragState | null>(null);
  /** Positions we just saved; win over stale floor refreshes until server catches up. */
  const pendingPosRef = useRef(new Map<string, { x: number; y: number }>());
  const saveGeneration = useRef(0);
  const pendingFixtureRef = useRef(new Map<string, { x: number; y: number }>());

  dragRef.current = drag;

  const editMode = variant === "config";
  const roomId = rooms.some((r) => r.id === activeRoomId)
    ? activeRoomId
    : rooms[0]?.id;

  const room = rooms.find((r) => r.id === roomId);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || !room) return;
    const update = () => {
      const styles = getComputedStyle(el);
      const pad =
        (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
      const available = el.clientWidth - pad;
      const width = Number(room.width);
      if (available <= 0 || width <= 0) return;
      const next =
        available < 720 && available < width ? available / width : 1;
      setFloorFit((current) => (Math.abs(current - next) < 0.01 ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [room]);
  const placedTables = useMemo(
    () =>
      localTables.map((table) => {
        if (variant !== "day") {
          return {
            ...table,
            x: Number(table.x),
            y: Number(table.y),
            daily_x: null,
            daily_y: null,
            daily_group_id: null,
            daily_orientation: null,
          };
        }
        const orientation = table.daily_orientation ?? table.orientation;
        const dims = table.daily_orientation
          ? dimensionsForPreset(table.size_preset, table.shape, orientation)
          : { width: table.width, height: table.height };
        return {
          ...table,
          x: table.daily_x == null ? table.x : Number(table.daily_x),
          y: table.daily_y == null ? table.y : Number(table.daily_y),
          width: dims.width,
          height: dims.height,
          orientation,
        };
      }),
    [localTables, variant],
  );
  const roomTables = useMemo(
    () =>
      placedTables.filter((table) => {
        if (table.room_id !== roomId) return false;
        if (editMode && table.service_date) return false;
        return true;
      }),
    [placedTables, roomId, editMode],
  );
  const selectedJoinSize = useMemo(() => {
    const seed = roomTables.find(
      (table) => selectedIds.includes(table.id) && table.daily_group_id,
    );
    if (!seed?.daily_group_id) return 0;
    return roomTables.filter((table) => table.daily_group_id === seed.daily_group_id)
      .length;
  }, [roomTables, selectedIds]);
  const roomFixtures = useMemo(
    () => localFixtures.filter((fixture) => fixture.room_id === roomId),
    [localFixtures, roomId],
  );
  const joinedGroups = useMemo(() => {
    if (!room || variant !== "day") return [];
    const byGroup = new Map<string, DiningTable[]>();
    for (const table of roomTables) {
      if (!table.daily_group_id) continue;
      const list = byGroup.get(table.daily_group_id) ?? [];
      list.push(table);
      byGroup.set(table.daily_group_id, list);
    }
    const pad = 8;
    return [...byGroup.entries()]
      .filter(([, members]) => members.length >= 2)
      .map(([id, members]) => {
        const minX = Math.min(...members.map((table) => table.x)) - pad;
        const minY = Math.min(...members.map((table) => table.y)) - pad;
        const maxX = Math.max(...members.map((table) => table.x + table.width)) + pad;
        const maxY = Math.max(...members.map((table) => table.y + table.height)) + pad;
        return {
          id,
          left: `${(minX / room.width) * 100}%`,
          top: `${(minY / room.height) * 100}%`,
          width: `${((maxX - minX) / room.width) * 100}%`,
          height: `${((maxY - minY) / room.height) * 100}%`,
        };
      });
  }, [room, roomTables, variant]);

  useEffect(() => {
    pendingPosRef.current.clear();
  }, [shift, date]);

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

  useEffect(() => {
    setLocalFixtures(
      fixtures.map((fixture) => {
        const pending = pendingFixtureRef.current.get(fixture.id);
        if (!pending) return fixture;
        if (
          Math.abs(Number(fixture.x) - pending.x) < 0.5 &&
          Math.abs(Number(fixture.y) - pending.y) < 0.5
        ) {
          pendingFixtureRef.current.delete(fixture.id);
          return fixture;
        }
        return { ...fixture, x: pending.x, y: pending.y };
      }),
    );
  }, [fixtures]);

  const floorHours = useMemo(() => {
    const values = new Set<string>();
    for (const reservation of reservations) {
      if (
        reservation.status === "cancelled" ||
        reservation.status === "completed" ||
        reservation.status === "no_show"
      ) {
        continue;
      }
      if (shift && shiftForTime(reservation.reservation_time) !== shift) continue;
      values.add(formatTimeDisplay(reservation.reservation_time));
    }
    return [...values].sort();
  }, [reservations, shift]);
  const activeHour = floorHours.includes(hourFilter) ? hourFilter : "all";

  const hoveredTableIds = useMemo(() => {
    if (!hoverReservationId) return new Set<string>();
    const reservation = reservations.find((item) => item.id === hoverReservationId);
    return new Set(reservation?.table_ids ?? []);
  }, [hoverReservationId, reservations]);

  const tableStatus = useMemo(() => {
    const map = new Map<string, Reservation>();
    const bookings = new Map<string, Reservation[]>();
    const counts = new Map<string, number>();
    for (const reservation of reservations) {
      if (
        reservation.status === "cancelled" ||
        reservation.status === "completed" ||
        reservation.status === "no_show"
      ) {
        continue;
      }
      if (shift && shiftForTime(reservation.reservation_time) !== shift) continue;
      if (
        activeHour !== "all" &&
        formatTimeDisplay(reservation.reservation_time) !== activeHour
      ) {
        continue;
      }
      for (const tableId of reservation.table_ids) {
        counts.set(tableId, (counts.get(tableId) ?? 0) + 1);
        const list = bookings.get(tableId) ?? [];
        list.push(reservation);
        bookings.set(tableId, list);
        const current = map.get(tableId);
        if (!current || reservation.status === "arrived") {
          map.set(tableId, reservation);
        }
      }
    }
    return { map, bookings, counts };
  }, [reservations, shift, activeHour]);

  const unassigned = useMemo(() => {
    if (variant !== "day") return [];
    return reservations.filter((reservation) => {
      if (reservation.table_ids.length > 0) return false;
      if (
        reservation.status === "cancelled" ||
        reservation.status === "completed" ||
        reservation.status === "no_show"
      ) {
        return false;
      }
      if (shift && shiftForTime(reservation.reservation_time) !== shift) return false;
      if (
        activeHour !== "all" &&
        formatTimeDisplay(reservation.reservation_time) !== activeHour
      ) {
        return false;
      }
      return true;
    });
  }, [reservations, shift, variant, activeHour]);

  const dayNotes = useMemo(() => {
    if (variant !== "day") return [];
    return reservations
      .filter((reservation) => Boolean(reservation.notes?.trim()))
      .filter(
        (reservation) =>
          reservation.status !== "cancelled" && reservation.status !== "no_show",
      )
      .sort((a, b) => a.reservation_time.localeCompare(b.reservation_time));
  }, [reservations, variant]);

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

  function chooseTable(tableId: string) {
    setSelectedIds((prev) => {
      if (multiSelect) {
        return prev.includes(tableId)
          ? prev.filter((id) => id !== tableId)
          : [...prev, tableId];
      }
      return prev.length === 1 && prev[0] === tableId ? [] : [tableId];
    });
  }

  function toggleMultiSelect() {
    setMultiSelect((on) => {
      if (on) {
        setSelectedIds((prev) => (prev.length > 1 ? prev.slice(-1) : prev));
      }
      return !on;
    });
  }

  function onPointerDown(
    event: React.PointerEvent,
    table: DiningTable,
  ) {
    if (comboPick) return;

    if (!editMode) {
      setEditingTableId(null);
      setSelectedFixtureId(null);
      if (blockMode) return;
      if (layoutMode && !comboPick && !moving && room) {
        const groupId = table.daily_group_id;
        const grouped = groupId
          ? roomTables.filter((item) => item.daily_group_id === groupId)
          : [];
        const movingGroup = grouped.length >= 2;
        const members = movingGroup ? grouped : [table];
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setActionTableId(null);
        setSelectedIds(members.map((item) => item.id));
        const origins = new Map(
          members.map((item) => [
            item.id,
            { x: item.x, y: item.y, width: item.width, height: item.height },
          ]),
        );
        const minX = Math.min(...[...origins.values()].map((item) => item.x));
        const minY = Math.min(...[...origins.values()].map((item) => item.y));
        const maxX = Math.max(
          ...[...origins.values()].map((item) => item.x + item.width),
        );
        const maxY = Math.max(
          ...[...origins.values()].map((item) => item.y + item.height),
        );
        const roomWidth = Number(room.width);
        const roomHeight = Number(room.height);
        const pointerId = event.pointerId;
        const target = event.currentTarget;
        const startX = event.clientX;
        const startY = event.clientY;
        let moved = false;
        let shiftX = 0;
        let shiftY = 0;
        const dragMark: DragState = {
          tableId: table.id,
          startX,
          startY,
          originX: table.x,
          originY: table.y,
        };

        const onMove = (e: PointerEvent) => {
          if (e.pointerId !== pointerId) return;
          e.preventDefault();
          const distance = Math.hypot(e.clientX - startX, e.clientY - startY);
          if (!moved && distance < 5) return;
          if (!moved) {
            moved = true;
            dragRef.current = dragMark;
            setDrag(dragMark);
          }
          const scale = (canvasRef.current?.clientWidth ?? roomWidth) / roomWidth;
          const rawX = (e.clientX - startX) / scale;
          const rawY = (e.clientY - startY) / scale;
          shiftX = Math.max(-minX, Math.min(roomWidth - maxX, rawX));
          shiftY = Math.max(-minY, Math.min(roomHeight - maxY, rawY));
          setLocalTables((prev) =>
            prev.map((item) => {
              const origin = origins.get(item.id);
              if (!origin) return item;
              return {
                ...item,
                daily_x: Math.round((origin.x + shiftX) * 10) / 10,
                daily_y: Math.round((origin.y + shiftY) * 10) / 10,
              };
            }),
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
          dragRef.current = null;
          setDrag(null);
          if (!moved) return;
          const placed = members.map((item) => {
            const origin = origins.get(item.id)!;
            return {
              id: item.id,
              x: Math.round((origin.x + shiftX) * 10) / 10,
              y: Math.round((origin.y + shiftY) * 10) / 10,
              orientation:
                item.shape === "rect" ? (item.daily_orientation ?? null) : null,
            };
          });
          if (movingGroup && groupId) void saveDailyPlaces(groupId, placed);
          else if (placed[0]) void saveSoloPlace(placed[0]);
        };

        window.addEventListener("pointermove", onMove, { passive: false });
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
        return;
      }
      if (moving) return;
      if (tableStatus.map.get(table.id)) return;
      chooseTable(table.id);
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    setSelectedFixtureId(null);

    const start: DragState = {
      tableId: table.id,
      startX: event.clientX,
      startY: event.clientY,
      originX: table.x,
      originY: table.y,
    };

    let moved = false;
    let latestX = table.x;
    let latestY = table.y;
    const roomWidth = room?.width ?? 900;
    const roomHeight = room?.height ?? 640;
    const pointerId = event.pointerId;
    const target = event.currentTarget;

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      const distance = Math.hypot(
        e.clientX - start.startX,
        e.clientY - start.startY,
      );
      if (!moved && distance < 5) return;
      if (!moved) {
        moved = true;
        dragRef.current = start;
        setDrag(start);
        setSelectedIds([table.id]);
        setEditingTableId(table.id);
      }
      const scale =
        (canvasRef.current?.clientWidth ?? roomWidth) / roomWidth;
      latestX = Math.max(
        0,
        Math.min(
          roomWidth - table.width,
          start.originX + (e.clientX - start.startX) / scale,
        ),
      );
      latestY = Math.max(
        0,
        Math.min(
          roomHeight - table.height,
          start.originY + (e.clientY - start.startY) / scale,
        ),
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

      if (!moved) {
        chooseTable(table.id);
        setEditingTableId(table.id);
        return;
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

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  const roomLimit = useMemo(() => {
    const pad = 24;
    let width = 480;
    let height = 360;
    for (const table of roomTables) {
      width = Math.max(width, table.x + table.width + pad);
      height = Math.max(height, table.y + table.height + pad);
    }
    for (const fixture of roomFixtures) {
      width = Math.max(width, fixture.x + fixture.width + pad);
      height = Math.max(height, fixture.y + fixture.height + pad);
    }
    return { width: Math.ceil(width), height: Math.ceil(height) };
  }, [roomTables, roomFixtures]);

  async function resizeRoom(axis: "width" | "height", delta: number) {
    if (!room) return;
    const currentWidth = Number(room.width);
    const currentHeight = Number(room.height);
    const width =
      axis === "width"
        ? Math.min(2400, Math.max(roomLimit.width, currentWidth + delta))
        : currentWidth;
    const height =
      axis === "height"
        ? Math.min(1800, Math.max(roomLimit.height, currentHeight + delta))
        : currentHeight;
    if (width === currentWidth && height === currentHeight) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ width, height }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo cambiar el tamaño del plano");
        return;
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function addTable(serviceDate?: string) {
    if (!roomId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/tables", {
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
          ...(serviceDate
            ? {
                service_date: serviceDate,
                service_shift: shift === "day" ? "day" : "night",
              }
            : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo crear la mesa");
        return;
      }
      const created = (await res.json()) as DiningTable;
      if (serviceDate) {
        setLayoutMode(true);
        setMoving(null);
        setActionTableId(null);
        setSelectedIds([created.id]);
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function addFixture(kind: FloorFixtureKind) {
    if (!roomId) return;
    setBusy(true);
    try {
      const offset = roomFixtures.length * 24;
      const res = await fetch("/api/fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room_id: roomId,
          kind,
          x: 72 + offset,
          y: kind === "label" ? 200 + offset : 72 + (kind === "column" ? 36 : 0),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo crear la pieza");
        return;
      }
      const created = (await res.json()) as FloorFixture;
      setSelectedFixtureId(created.id);
      setEditingTableId(null);
      setSelectedIds([]);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  function onFixturePointerDown(
    event: React.PointerEvent,
    fixture: FloorFixture,
  ) {
    if (!editMode) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedFixtureId(fixture.id);
    setEditingTableId(null);
    setSelectedIds([]);

    const startX = event.clientX;
    const startY = event.clientY;
    const originX = fixture.x;
    const originY = fixture.y;
    const roomWidth = room?.width ?? 900;
    const roomHeight = room?.height ?? 640;
    const pointerId = event.pointerId;
    const target = event.currentTarget;
    let latestX = originX;
    let latestY = originY;

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      const scale = (canvasRef.current?.clientWidth ?? roomWidth) / roomWidth;
      latestX = Math.max(
        0,
        Math.min(
          roomWidth - fixture.width,
          originX + (e.clientX - startX) / scale,
        ),
      );
      latestY = Math.max(
        0,
        Math.min(
          roomHeight - fixture.height,
          originY + (e.clientY - startY) / scale,
        ),
      );
      setLocalFixtures((prev) =>
        prev.map((item) =>
          item.id === fixture.id ? { ...item, x: latestX, y: latestY } : item,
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
      pendingFixtureRef.current.set(fixture.id, { x: latestX, y: latestY });
      void (async () => {
        try {
          const res = await fetch(`/api/fixtures/${fixture.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ x: latestX, y: latestY }),
          });
          if (!res.ok) throw new Error("No se pudo guardar la pieza");
          const saved = (await res.json()) as FloorFixture;
          pendingFixtureRef.current.set(fixture.id, {
            x: Number(saved.x),
            y: Number(saved.y),
          });
          setLocalFixtures((prev) =>
            prev.map((item) =>
              item.id === fixture.id
                ? { ...item, x: Number(saved.x), y: Number(saved.y) }
                : item,
            ),
          );
        } catch (err) {
          console.error(err);
          pendingFixtureRef.current.delete(fixture.id);
          await onRefresh();
        }
      })();
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  async function rotateFixture(fixture: FloorFixture) {
    setBusy(true);
    try {
      const res = await fetch(`/api/fixtures/${fixture.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          width: fixture.height,
          height: fixture.width,
        }),
      });
      if (!res.ok) return;
      const saved = (await res.json()) as FloorFixture;
      setLocalFixtures((prev) =>
        prev.map((item) => (item.id === fixture.id ? saved : item)),
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveFixtureText(fixture: FloorFixture, text: string) {
    const res = await fetch(`/api/fixtures/${fixture.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return;
    const saved = (await res.json()) as FloorFixture;
    setLocalFixtures((prev) =>
      prev.map((item) => (item.id === fixture.id ? { ...item, text: saved.text } : item)),
    );
  }

  async function deleteFixture(fixture: FloorFixture) {
    setBusy(true);
    try {
      await fetch(`/api/fixtures/${fixture.id}`, { method: "DELETE" });
      setSelectedFixtureId(null);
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

  async function saveSoloPlace(table: {
    id: string;
    x: number;
    y: number;
    orientation: DiningTable["orientation"] | null;
  }) {
    if (!date) return;
    setBusy(true);
    try {
      const res = await fetch("/api/daily-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "move",
          date,
          shift: shift === "day" ? "day" : "night",
          table_id: table.id,
          x: table.x,
          y: table.y,
          orientation: table.orientation,
          venue_id: venueId,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo mover la mesa");
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteDayTables() {
    const extras = roomTables.filter(
      (table) => selectedIds.includes(table.id) && table.service_date,
    );
    if (extras.length === 0) return;
    const names = extras.map((table) => table.label).join(", ");
    const ok = window.confirm(
      extras.length === 1
        ? `¿Quitar la mesa ${names} de este turno? El otro turno y el plano habitual no cambian.`
        : `¿Quitar las mesas ${names} de este turno? El otro turno y el plano habitual no cambian.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      for (const table of extras) {
        const res = await fetch(`/api/tables/${table.id}`, { method: "DELETE" });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          window.alert(body.error || "No se pudo quitar la mesa");
          return;
        }
      }
      setSelectedIds((prev) =>
        prev.filter((id) => !extras.some((table) => table.id === id)),
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveDailyPlaces(
    groupId: string,
    tables: Array<{
      id: string;
      x: number;
      y: number;
      orientation: DiningTable["orientation"] | null;
    }>,
  ) {
    if (!date) return;
    setBusy(true);
    try {
      const res = await fetch("/api/daily-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "place",
          date,
          shift: shift === "day" ? "day" : "night",
          group_id: groupId,
          tables,
          venue_id: venueId,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudo mover el grupo");
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function rotateSelectedGroup() {
    if (!room || !date) return;
    const seed = roomTables.find(
      (table) => selectedIds.includes(table.id) && table.daily_group_id,
    );
    if (!seed?.daily_group_id) return;
    const members = roomTables.filter(
      (table) => table.daily_group_id === seed.daily_group_id,
    );
    if (members.length < 2) return;
    const placed = rotateJoinedPlacement(members, {
      width: Number(room.width),
      height: Number(room.height),
    });
    setLocalTables((prev) =>
      prev.map((table) => {
        const next = placed.find((item) => item.id === table.id);
        if (!next) return table;
        return {
          ...table,
          daily_x: next.x,
          daily_y: next.y,
          daily_orientation: next.orientation ?? table.daily_orientation ?? null,
        };
      }),
    );
    await saveDailyPlaces(seed.daily_group_id, placed);
  }

  async function rotateSelectedTables() {
    if (!room || !date) return;
    if (selectedJoinSize >= 2) {
      await rotateSelectedGroup();
      return;
    }
    const targets = roomTables.filter((table) => selectedIds.includes(table.id));
    if (targets.length === 0) return;
    const roomBox = { width: Number(room.width), height: Number(room.height) };
    for (const table of targets) {
      const next = rotateSoloPlacement(table, roomBox);
      setLocalTables((prev) =>
        prev.map((item) =>
          item.id === table.id
            ? {
                ...item,
                daily_x: next.x,
                daily_y: next.y,
                daily_orientation: next.orientation,
              }
            : item,
        ),
      );
      await saveSoloPlace({
        id: next.id,
        x: next.x,
        y: next.y,
        orientation: next.orientation,
      });
    }
  }

  async function joinSelectedForDay() {
    if (!date || selectedIds.length < 2) return;
    setBusy(true);
    try {
      const res = await fetch("/api/daily-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "join",
          date,
          shift: shift === "day" ? "day" : "night",
          table_ids: selectedIds,
          venue_id: venueId,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudieron juntar las mesas");
        return;
      }
      setLayoutMode(true);
      setMoving(null);
      setActionTableId(null);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function splitSelectedForDay() {
    if (!date || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const res = await fetch("/api/daily-layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "split",
          date,
          shift: shift === "day" ? "day" : "night",
          table_ids: selectedIds,
          venue_id: venueId,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        window.alert(body.error || "No se pudieron separar las mesas");
        return;
      }
      setSelectedIds([]);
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

  async function applyTablePatch(
    patch: Partial<
      Pick<
        DiningTable,
        | "size_preset"
        | "height_preset"
        | "shape"
        | "min_seats"
        | "seats"
        | "label"
      >
    > & { orientation?: DiningTable["orientation"] | "toggle" },
  ) {
    const ids = new Set(selectedIds);
    if (patch.label) {
      const taken = localTables.some(
        (table) => !ids.has(table.id) && table.label === patch.label,
      );
      if (taken) {
        const message = `El nombre ${patch.label} ya lo tiene otra mesa. Elige otro.`;
        setTableError(message);
        window.alert(message);
        return;
      }
    }

    const generation = ++saveGeneration.current;
    const nextTables = localTables.map((table) => {
      if (!ids.has(table.id)) return table;
      if (patch.orientation === "toggle" && table.shape !== "rect") return table;
      const nextPatch = { ...patch };
      if (patch.orientation === "toggle") {
        nextPatch.orientation =
          table.orientation === "vertical" ? "horizontal" : "vertical";
      }
      const maxSeats = nextPatch.seats ?? table.seats;
      if (nextPatch.min_seats != null && nextPatch.min_seats > maxSeats) {
        nextPatch.seats = nextPatch.min_seats;
      }
      const updated = patchTablePresets(table, {
        ...nextPatch,
        orientation:
          nextPatch.orientation === "toggle" ? table.orientation : nextPatch.orientation,
      });
      if (updated.orientation === table.orientation) return updated;
      return {
        ...updated,
        x: Math.max(0, table.x + (table.width - updated.width) / 2),
        y: Math.max(0, table.y + (table.height - updated.height) / 2),
      };
    });
    const changed = nextTables.filter((table) => ids.has(table.id));
    setTableError(null);
    setLocalTables(nextTables);

    try {
      await Promise.all(
        changed.map(async (table) => {
          const res = await fetch(`/api/tables/${table.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              label: table.label,
              seats: table.seats,
              min_seats: table.min_seats,
              shape: table.shape,
              size_preset: table.size_preset,
              height_preset: table.height_preset,
              orientation: table.orientation,
              x: table.x,
              y: table.y,
            }),
          });
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) {
            throw new Error(body.error || "No se pudo guardar la mesa");
          }
        }),
      );
      if (generation === saveGeneration.current) {
        await onRefresh();
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "No se pudo guardar la mesa";
      setTableError(message);
      window.alert(message);
      await onRefresh();
    }
  }

  const selectedTables = localTables.filter(
    (table) => selectedIds.includes(table.id) && table.room_id === roomId,
  );
  const selectedTable = selectedTables.length === 1 ? selectedTables[0] : null;
  const selectedDayTable =
    variant === "day" && selectedTable?.service_date ? selectedTable : null;

  useEffect(() => {
    setDayName(selectedDayTable?.label ?? "");
  }, [selectedDayTable?.id, selectedDayTable?.label]);
  function sharedTableValue<T>(pick: (table: DiningTable) => T): T | null {
    if (selectedTables.length === 0) return null;
    const first = pick(selectedTables[0]);
    return selectedTables.every((table) => pick(table) === first) ? first : null;
  }
  const selectedFixture =
    localFixtures.find((fixture) => fixture.id === selectedFixtureId) ?? null;
  async function setReservationStatus(id: string, status: ReservationStatus) {
    setActionBusy(true);
    setReviewNotice(null);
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
        setReviewNotice(
          `Marcada como se ha ido, pero el correo de valoración no se envió. ${body.reviewMail.reason ?? ""}`.trim(),
        );
      }
      const freesTable =
        status === "cancelled" || status === "no_show" || status === "completed";
      if (freesTable && actionTableId) {
        const stillOpen = reservations.some(
          (reservation) =>
            reservation.id !== id &&
            reservation.table_ids.includes(actionTableId) &&
            reservation.status !== "cancelled" &&
            reservation.status !== "completed" &&
            reservation.status !== "no_show" &&
            (!shift || shiftForTime(reservation.reservation_time) === shift),
        );
        if (!stillOpen) setActionTableId(null);
      }
      await onRefresh();
    } finally {
      setActionBusy(false);
    }
  }

  function startMove(reservation: Reservation) {
    setLayoutMode(false);
    setMoving(reservation);
    setMoveTableIds([]);
    setMoveFromTableId(actionTableId);
    setMoveError(null);
    setActionTableId(null);
  }

  function conflictOnTable(tableId: string, reservation: Reservation) {
    return (
      reservations.find(
        (item) =>
          item.id !== reservation.id &&
          item.table_ids.includes(tableId) &&
          item.status !== "cancelled" &&
          item.status !== "completed" &&
          item.status !== "no_show" &&
          item.reservation_date.slice(0, 10) === reservation.reservation_date.slice(0, 10) &&
          timesConflict(item.reservation_time, reservation.reservation_time),
      ) ?? null
    );
  }

  function toggleMoveTable(tableId: string) {
    setMoveTableIds((prev) =>
      prev.includes(tableId)
        ? prev.filter((id) => id !== tableId)
        : [...prev, tableId],
    );
  }

  async function toggleDayBlock(tableId: string) {
    if (!date || !venueId) return;
    setBusy(true);
    setTableError(null);
    try {
      const res = await fetch("/api/online/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          table_id: tableId,
          blocked: !blockedTableIds.includes(tableId),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo bloquear la mesa");
      }
      await onRefresh();
    } catch (error) {
      setTableError(
        error instanceof Error ? error.message : "No se pudo bloquear la mesa",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveMove() {
    if (!moving || moveTableIds.length === 0) return;
    setActionBusy(true);
    setMoveError(null);
    try {
      const res = await fetch(`/api/reservations/${moving.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table_ids: moveTableIds,
          preferred_table_id: moveTableIds[0],
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo cambiar la mesa");
      }
      setMoving(null);
      setMoveTableIds([]);
      setMoveFromTableId(null);
      await onRefresh();
    } catch (error) {
      setMoveError(
        error instanceof Error ? error.message : "No se pudo cambiar la mesa",
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function saveSwap() {
    if (!moving || !moveFromTableId || moveTableIds.length !== 1) return;
    setActionBusy(true);
    setMoveError(null);
    try {
      const res = await fetch("/api/reservations/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservation_id: moving.id,
          from_table_id: moveFromTableId,
          to_table_id: moveTableIds[0],
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo intercambiar las mesas");
      }
      setMoving(null);
      setMoveTableIds([]);
      setMoveFromTableId(null);
      await onRefresh();
    } catch (error) {
      setMoveError(
        error instanceof Error ? error.message : "No se pudo intercambiar las mesas",
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function saveWalkIn(tableId: string) {
    if (!date) return;
    const pax = Number(walkInPax);
    if (!Number.isInteger(pax) || pax < 1) {
      setTableError("Di cuántos comensales son");
      return;
    }
    setActionBusy(true);
    setTableError(null);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walk_in: true,
          reservation_date: date,
          pax,
          table_ids: [tableId],
          preferred_table_id: tableId,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        throw new Error(data.error || data.message || "No se pudo sentar el walk-in");
      }
      setWalkInOpen(false);
      setWalkInPax("4");
      setActionTableId(null);
      await onRefresh();
    } catch (error) {
      setTableError(
        error instanceof Error ? error.message : "No se pudo sentar el walk-in",
      );
    } finally {
      setActionBusy(false);
    }
  }

  const moveTargetId = moveTableIds.length === 1 ? moveTableIds[0] : null;
  const moveConflict =
    moving && moveTargetId ? conflictOnTable(moveTargetId, moving) : null;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-3">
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
                  setSelectedFixtureId(null);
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
          {variant === "day" ? (
            <>
              <Button
                type="button"
                size="sm"
                variant={multiSelect ? "default" : "outline"}
                aria-pressed={multiSelect}
                onClick={toggleMultiSelect}
              >
                <ListChecks className="size-4" />
                Seleccionar varias
              </Button>
              <Button
                type="button"
                size="sm"
                variant={layoutMode ? "default" : "outline"}
                aria-pressed={layoutMode}
                onClick={() => {
                  setLayoutMode((on) => {
                    if (!on) {
                      setMoving(null);
                      setActionTableId(null);
                    }
                    return !on;
                  });
                }}
              >
                <Move className="size-4" />
                Mover mesas
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void addTable(date)}
                disabled={busy || !roomId || !date}
              >
                <Plus className="size-4" />
                Nueva mesa
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setNotesOpen(true)}
              >
                <NotebookText className="size-4" />
                Notas del día
              </Button>
              {selectedDayTable && (
                <div className="flex items-center gap-2">
                  <Input
                    aria-label="Nombre o número de la mesa de este turno"
                    value={dayName}
                    maxLength={24}
                    placeholder="Nombre"
                    onChange={(event) => setDayName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      const name = dayName.trim();
                      if (!name || name === selectedDayTable.label) return;
                      void applyTablePatch({ label: name });
                    }}
                    className="h-8 w-28"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      busy ||
                      !dayName.trim() ||
                      dayName.trim() === selectedDayTable.label
                    }
                    onClick={() => void applyTablePatch({ label: dayName.trim() })}
                  >
                    Guardar nombre
                  </Button>
                </div>
              )}
              {roomTables.some(
                (table) => selectedIds.includes(table.id) && table.service_date,
              ) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void deleteDayTables()}
                  disabled={busy}
                >
                  <Trash2 className="size-4" />
                  Quitar del turno
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant={blockMode ? "default" : "outline"}
                aria-pressed={blockMode}
                onClick={() => {
                  setBlockMode((on) => !on);
                  setLayoutMode(false);
                  setMoving(null);
                  setActionTableId(null);
                }}
              >
                <Lock className="size-4" />
                Bloquear mesas
              </Button>
              <Select value={activeHour} onValueChange={setHourFilter}>
                <SelectTrigger className="h-8 w-36" aria-label="Filtrar por hora">
                  <SelectValue placeholder="Hora" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las horas</SelectItem>
                  {floorHours.map((hour) => (
                    <SelectItem key={hour} value={hour}>
                      {hour}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void rotateSelectedTables()}
                disabled={busy || !layoutMode || selectedIds.length === 0}
              >
                <RotateCw className="size-4" />
                Girar
              </Button>
              <p className="max-w-xs text-sm text-muted-foreground">
                {layoutMode
                  ? `Mover mesas del ${formatDay(date)}, ${shift === "night" ? "noche" : "mediodía"}. Arrastra cualquiera. Pulsa una mesa y Girar para darle la vuelta. Las que están juntas se mueven y giran a la vez. El otro turno no cambia.`
                  : blockMode
                    ? `Bloquear mesas del ${formatDay(date)}. Pulsa una mesa para cerrarla o abrirla solo ese día.`
                    : `Plano del ${formatDay(date)}, ${shift === "night" ? "noche" : "mediodía"}. Nueva mesa y los movimientos solo valen para este turno.`}
                {tableError && !editMode && (
                  <span className="mt-1 block text-sm text-destructive" role="alert">
                    {tableError}
                  </span>
                )}
                {selectedIds.length > 0 && (
                  <span className="ml-1 font-medium text-[var(--ink)]">
                    Seleccionadas: {selectedIds.length}
                  </span>
                )}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void joinSelectedForDay()}
                disabled={busy || selectedIds.length < 2}
              >
                <Link2 className="size-4" />
                Juntar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void splitSelectedForDay()}
                disabled={busy || selectedJoinSize < 2}
              >
                <Unlink className="size-4" />
                Separar
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Plano habitual. Vale para todos los días que no juntes.
            </p>
          )}
        </div>
      </div>

      {editMode && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--line)] bg-white/80 p-3">
          <Button type="button" size="sm" onClick={() => void addTable()} disabled={busy || !roomId}>
            <Plus className="size-4" />
            Nueva mesa
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void addFixture("wall")}
            disabled={busy || !roomId}
          >
            <Minus className="size-4" />
            Palo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void addFixture("column")}
            disabled={busy || !roomId}
          >
            <Square className="size-4" />
            Columna
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void addFixture("label")}
            disabled={busy || !roomId}
          >
            <Type className="size-4" />
            Texto
          </Button>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void resizeRoom("width", -200)}
              disabled={busy || !room || Number(room.width) <= roomLimit.width}
            >
              Menos ancho
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void resizeRoom("width", 200)}
              disabled={busy || !room || Number(room.width) >= 2400}
            >
              Más ancho
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void resizeRoom("height", -200)}
              disabled={busy || !room || Number(room.height) <= roomLimit.height}
            >
              Menos alto
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void resizeRoom("height", 200)}
              disabled={busy || !room || Number(room.height) >= 1800}
            >
              Más alto
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant={multiSelect ? "default" : "outline"}
            aria-pressed={multiSelect}
            onClick={toggleMultiSelect}
          >
            <ListChecks className="size-4" />
            Seleccionar varias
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
            Pulsa una mesa para cambiarla. Arrastra una mesa si solo quieres
            moverla. Para juntarlas un día, hazlo en Plano. Las combinaciones
            se crean con el botón Combinaciones.
            {selectedIds.length > 0 && (
              <span className="ml-1 font-medium text-[var(--ink)]">
                Seleccionadas: {selectedIds.length}
              </span>
            )}
          </p>
        </div>
      )}

      {reviewNotice && (
        <p className="mb-2 text-sm text-destructive" role="alert">
          {reviewNotice}
        </p>
      )}

      {comboPick && room && (
        <p className="mb-2 text-sm text-muted-foreground">
          Marca en el plano las mesas de esta combinación.
        </p>
      )}

      {unassigned.length > 0 && (
        <div className="mb-2 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-950">
          <p className="font-medium">
            {unassigned.length === 1
              ? "Esta reserva no tiene mesa, por eso no sale pintada en el plano."
              : "Estas reservas no tienen mesa, por eso no salen pintadas en el plano."}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {unassigned.map((reservation) => (
              <button
                key={reservation.id}
                type="button"
                onClick={() => onModifyReservation?.(reservation)}
                className="rounded-full border border-orange-800 bg-white px-2.5 py-1 text-left text-sm font-medium text-orange-950"
              >
                {guestDisplayName(reservation.guest_name)} · {formatTimeDisplay(reservation.reservation_time)} ·{" "}
                {reservation.pax} pax
              </button>
            ))}
          </div>
        </div>
      )}

      {!room ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--line)] bg-white/50 p-8 text-center">
          <p className="text-sm font-medium text-[var(--ink)]">
            Plano en blanco
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {variant === "day"
              ? "El plano habitual se prepara en Configuración: crea el salón y las mesas."
              : "Escribe el nombre del salón y pulsa Crear salón. Luego añade mesas y arrástralas."}
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 w-full min-w-0 flex-1 items-stretch gap-2">
        <div
          ref={scrollerRef}
          className={cn(
            "min-h-0 min-w-0 flex-1 overflow-auto overscroll-x-contain rounded-2xl border border-[var(--line)] bg-[var(--floor)] p-2 shadow-inner sm:p-3",
            (editMode || layoutMode) && "touch-none",
          )}
        >
          <div
            ref={canvasRef}
            className={cn(
              "relative origin-top",
              (editMode || layoutMode) && "touch-none",
            )}
            style={{
              width: Number(room.width) * floorFit,
              height: Number(room.height) * floorFit,
              backgroundImage:
                "linear-gradient(to right, color-mix(in oklab, var(--line) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--line) 55%, transparent) 1px, transparent 1px)",
              backgroundSize: "28px 28px",
              backgroundColor: "color-mix(in oklab, white 70%, var(--floor))",
            }}
          >
            {room &&
              roomFixtures.map((fixture) => {
                const selected = selectedFixtureId === fixture.id;
                const style = {
                  left: `${(fixture.x / room.width) * 100}%`,
                  top: `${(fixture.y / room.height) * 100}%`,
                  width: `${(fixture.width / room.width) * 100}%`,
                  height: `${(fixture.height / room.height) * 100}%`,
                };
                const look = cn(
                  "absolute z-[1] select-none",
                  fixture.kind === "wall" && "rounded-sm bg-zinc-800",
                  fixture.kind === "column" &&
                    "rounded-md bg-zinc-900 shadow-[inset_0_0_0_3px_rgba(255,255,255,0.08)]",
                  fixture.kind === "label" &&
                    "flex items-center justify-center rounded-md bg-white/85 px-1 text-center text-xs font-semibold text-zinc-800",
                  editMode && "cursor-grab active:cursor-grabbing",
                  editMode && selected && "ring-2 ring-[var(--brand)] ring-offset-2",
                  !editMode && "pointer-events-none",
                );
                if (!editMode) {
                  return (
                    <div key={fixture.id} className={look} style={style}>
                      {fixture.kind === "label" ? fixture.text || "Texto" : null}
                    </div>
                  );
                }
                return (
                  <button
                    key={fixture.id}
                    type="button"
                    className={look}
                    style={style}
                    onPointerDown={(event) => onFixturePointerDown(event, fixture)}
                  >
                    {fixture.kind === "label" ? fixture.text || "Texto" : null}
                  </button>
                );
              })}
            {joinedGroups.map((group) => (
              <div
                key={group.id}
                className={cn(
                  "pointer-events-none absolute rounded-3xl border-2 bg-[var(--brand)]/10",
                  layoutMode
                    ? "border-solid border-[var(--brand)]"
                    : "border-dashed border-[var(--brand)]",
                )}
                style={{
                  left: group.left,
                  top: group.top,
                  width: group.width,
                  height: group.height,
                }}
              />
            ))}
            {roomTables.map((table) => {
              const reservation = tableStatus.map.get(table.id);
              const bookings = tableStatus.bookings.get(table.id) ?? [];
              const bookingCount = tableStatus.counts.get(table.id) ?? 0;
              const tone = reservation
                ? statusTone(reservation.status)
                : null;
              const selected = comboPick
                ? comboPick.selectedIds.includes(table.id)
                : selectedIds.includes(table.id);
              const chosenForReservation =
                !moving &&
                !comboPick &&
                (highlightTableIds?.includes(table.id) ?? false);
              const moveTarget = moving ? moveTableIds.includes(table.id) : false;
              const doubled = bookingCount >= 2;
              const takenInShift = bookingCount >= 1;
              const blocked = blockedTableIds.includes(table.id);
              const linked = hoveredTableIds.has(table.id);
              const turns = [...bookings].sort((a, b) =>
                a.reservation_time.localeCompare(b.reservation_time),
              );
              const left = `${(table.x / room.width) * 100}%`;
              const top = `${(table.y / room.height) * 100}%`;
              const width = `${(table.width / room.width) * 100}%`;
              const height = `${(table.height / room.height) * 100}%`;

              return (
                <button
                  key={table.id}
                  type="button"
                  onPointerDown={(e) => onPointerDown(e, table)}
                  onMouseEnter={() => {
                    if (turns.length === 1) setHoverReservationId(turns[0].id);
                  }}
                  onMouseLeave={() => setHoverReservationId(null)}
                  onClick={() => {
                    if (comboPick) {
                      if (!table.service_date) comboPick.onToggle(table.id);
                      return;
                    }
                    if (editMode) return;
                    if (blockMode) {
                      void toggleDayBlock(table.id);
                      return;
                    }
                    if (layoutMode) return;
                    if (moving) {
                      toggleMoveTable(table.id);
                      return;
                    }
                    const booking = tableStatus.map.get(table.id);
                    if (blockedTableIds.includes(table.id)) {
                      setTableError(null);
                      setActionTableId(table.id);
                      return;
                    }
                    setActionTableId(table.id);
                  }}
                  onDoubleClick={() => {
                    if (editMode && !comboPick) setEditingTableId(table.id);
                  }}
                  className={cn(
                    "absolute z-10 flex flex-col items-center justify-center overflow-hidden border-2 text-center shadow-sm transition select-none",
                    table.shape === "round"
                      ? "rounded-full"
                      : table.shape === "square"
                        ? "rounded-xl"
                        : "rounded-lg",
                    table.height_preset === "high" &&
                      "shadow-[inset_0_0_0_2px_rgba(0,0,0,0.14)]",
                    chosenForReservation && takenInShift
                      ? "border-orange-950 bg-orange-500 text-white"
                      : chosenForReservation
                        ? "border-orange-700 bg-orange-300 text-orange-950"
                        : doubled
                          ? "items-stretch justify-start border-orange-950 bg-orange-200 p-0 text-orange-950"
                          : tone
                            ? cn(tone.fill, tone.border, tone.text)
                            : blocked
                              ? "border-slate-600 bg-slate-300 text-slate-800"
                              : "border-[var(--brand-soft)] bg-[var(--table-free)] text-[var(--ink)]",
                    selected && "ring-2 ring-[var(--brand)] ring-offset-2",
                    linked && "z-20 ring-2 ring-sky-700 ring-offset-2",
                    moveTarget && "ring-4 ring-sky-700 ring-offset-2",
                    (comboPick ||
                      moving ||
                      blocked ||
                      (!editMode && !layoutMode && variant === "day")) &&
                      "cursor-pointer",
                    ((editMode && !comboPick) || layoutMode) &&
                      "cursor-grab touch-none active:cursor-grabbing",
                  )}
                  style={{
                    left,
                    top,
                    width,
                    height,
                    touchAction: editMode || layoutMode ? "none" : undefined,
                  }}
                >
                  {chosenForReservation && takenInShift && (
                    <span className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-orange-950" />
                  )}
                  {doubled ? (
                    <span className="flex h-full w-full flex-col">
                      <span className="flex h-3.5 shrink-0 items-center justify-center bg-white text-[11px] font-bold leading-none text-[var(--ink)]">
                        {table.label}
                      </span>
                      {turns.map((booking, index) => {
                        const seated = booking.status === "arrived";
                        return (
                          <span
                            key={booking.id}
                            onMouseEnter={(event) => {
                              event.stopPropagation();
                              setHoverReservationId(booking.id);
                            }}
                            className={cn(
                              "flex min-h-0 items-center justify-between gap-1 px-1 font-semibold leading-none",
                              index === 0 ? "flex-[3] text-[12px]" : "flex-[1.4] text-[10px]",
                              seated
                                ? "bg-[var(--status-arrived)] text-[var(--status-arrived-text)]"
                                : "bg-orange-300 text-orange-950",
                            )}
                          >
                            <span className="min-w-0 truncate">
                              {booking.guest_name.trim()
                                ? booking.guest_name.split(" ")[0]
                                : booking.pax}
                            </span>
                            <span className="shrink-0 tabular-nums">{booking.pax}</span>
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <>
                      <span className="text-sm font-semibold leading-none sm:text-base">
                        {table.label}
                      </span>
                      {table.service_date && (
                        <span className="text-[9px] font-medium uppercase tracking-wide opacity-70">
                          {table.service_shift === "night" ? "noche" : "día"}
                        </span>
                      )}
                      {table.height_preset === "high" && (
                        <span className="text-[9px] font-medium uppercase tracking-wide opacity-70">
                          alta
                        </span>
                      )}
                      {reservation && (
                        <span className="mt-0.5 max-w-[90%] truncate text-[10px] font-medium">
                          {reservation.guest_name.trim()
                            ? `${reservation.guest_name.split(" ")[0]} · ${reservation.pax}`
                            : `${reservation.pax} pax`}
                        </span>
                      )}
                      {reservation?.status === "arrived" && (
                        <span className="text-[9px] font-bold uppercase tracking-wide">
                          Sentada
                        </span>
                      )}
                    </>
                  )}
                  {editMode && (
                    <Move className="pointer-events-none absolute right-1 top-1 size-3 opacity-50" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {(moving || actionTableId) && variant === "day" && !comboPick && (
          <aside className="max-h-[70dvh] w-[min(16rem,46vw)] shrink-0 overflow-auto rounded-2xl border border-[var(--line)] bg-white p-3 shadow-sm">
            {moving ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-[var(--ink)]">
                  {guestDisplayName(moving.guest_name)} está en la mesa{" "}
                  {moving.table_labels.join("+") || "sin asignar"}. Pulsa la mesa
                  nueva. Si está libre, puedes pasarlos. Si está cogida, puedes
                  intercambiar las dos.
                </p>
                <p className="text-sm text-muted-foreground">
                  {moveTableIds.length === 0
                    ? "Todavía no has marcado la mesa nueva."
                    : moveConflict
                      ? `La mesa ${localTables.find((table) => table.id === moveTargetId)?.label} está cogida por ${guestDisplayName(moveConflict.guest_name)}.`
                      : `Nueva mesa: ${localTables
                          .filter((table) => moveTableIds.includes(table.id))
                          .map((table) => table.label)
                          .sort((a, b) => a.localeCompare(b, "es", { numeric: true }))
                          .join("+")}. Está libre.`}
                </p>
                {moveError && (
                  <p className="text-sm text-destructive" role="alert">
                    {moveError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {moveConflict ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={actionBusy || moveTableIds.length !== 1 || !moveFromTableId}
                      onClick={() => void saveSwap()}
                    >
                      {actionBusy ? "Guardando..." : "Intercambiar"}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={actionBusy || moveTableIds.length === 0}
                      onClick={() => void saveMove()}
                    >
                      {actionBusy ? "Guardando..." : "Sentar aquí"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={actionBusy}
                    onClick={() => {
                      setMoving(null);
                      setMoveTableIds([]);
                      setMoveFromTableId(null);
                      setMoveError(null);
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : actionTableId ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">
                      Mesa{" "}
                      {localTables.find((table) => table.id === actionTableId)?.label}
                    </p>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground underline"
                      onClick={() => {
                        setActionTableId(null);
                        setWalkInOpen(false);
                        setWalkInPax("4");
                        setTableError(null);
                      }}
                    >
                      Cerrar
                    </button>
                  </div>
                  {!blockedTableIds.includes(actionTableId) &&
                    !tableStatus.map.get(actionTableId) && (
                      <div className="grid gap-2">
                        <p className="text-sm text-muted-foreground">
                          Esta mesa está libre.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void toggleDayBlock(actionTableId)}
                        >
                          Bloquear para hoy
                        </Button>
                        {onReserveTable && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const tableId = actionTableId;
                              setActionTableId(null);
                              onReserveTable(tableId);
                            }}
                          >
                            Nueva reserva
                          </Button>
                        )}
                        {!walkInOpen ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={actionBusy}
                            onClick={() => {
                              setWalkInOpen(true);
                              setWalkInPax("4");
                              setTableError(null);
                            }}
                          >
                            Walk-in
                          </Button>
                        ) : (
                          <div className="grid gap-2 rounded-xl border border-[var(--line)] p-2">
                            <Label htmlFor="walk-in-pax">Comensales</Label>
                            <Input
                              id="walk-in-pax"
                              type="number"
                              min={1}
                              max={30}
                              value={walkInPax}
                              onChange={(event) => setWalkInPax(event.target.value)}
                            />
                            {tableError && (
                              <p className="text-sm text-destructive" role="alert">
                                {tableError}
                              </p>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              disabled={actionBusy}
                              onClick={() => void saveWalkIn(actionTableId)}
                            >
                              {actionBusy ? "Sentando..." : "Sentar"}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  {blockedTableIds.includes(actionTableId) && (
                    <div className="rounded-xl bg-slate-100 px-2 py-2">
                      <p className="text-sm font-medium text-[var(--ink)]">
                        Mesa{" "}
                        {localTables.find((table) => table.id === actionTableId)?.label}{" "}
                        bloqueada este día.
                      </p>
                      {foreverBlockedIds.includes(actionTableId) && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          El resto de días sigue cerrada. Aquí solo se abre hoy.
                        </p>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        className="mt-2"
                        disabled={busy}
                        onClick={() => void toggleDayBlock(actionTableId)}
                      >
                        Abrir este día
                      </Button>
                    </div>
                  )}
                  {onModifyReservation && (tableStatus.map.get(actionTableId)
                    ? reservations.filter(
                        (reservation) =>
                          reservation.table_ids.includes(actionTableId) &&
                          reservation.status !== "cancelled" &&
                          reservation.status !== "completed" &&
                          reservation.status !== "no_show" &&
                          (!shift || shiftForTime(reservation.reservation_time) === shift),
                      )
                    : []
                  ).map((reservation) => (
                    <div key={reservation.id}>
                      <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--ink)]">
                        <span>
                          Mesa {reservation.table_labels.join("+") || "sin asignar"} ·{" "}
                          {guestDisplayName(reservation.guest_name)} ·{" "}
                          {formatTimeDisplay(reservation.reservation_time)} · {reservation.pax}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            statusTone(reservation.status).chip,
                          )}
                        >
                          {STATUS_LABEL[reservation.status]}
                        </span>
                      </p>
                      {reservation.notes?.trim() ? (
                        <p className="mb-2 whitespace-pre-wrap text-sm text-[var(--ink)]">
                          {reservation.notes.trim()}
                        </p>
                      ) : null}
                      <ReservationActions
                        reservation={reservation}
                        busy={actionBusy}
                        onStatus={(id, status) => void setReservationStatus(id, status)}
                        onEdit={(item) => {
                          setActionTableId(null);
                          onModifyReservation(item);
                        }}
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={actionBusy}
                          onClick={() => startMove(reservation)}
                        >
                          Cambiar de mesa
                        </Button>
                        {!blockedTableIds.includes(actionTableId) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void toggleDayBlock(actionTableId)}
                          >
                            Bloquear este día
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
            ) : null}
          </aside>
        )}
        </div>
      )}

      {editMode && selectedTables.length > 0 && (
        <div className="grid gap-3 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1 sm:col-span-2 lg:col-span-4">
            <p className="text-sm font-medium text-[var(--ink)]">
              {selectedTables.length === 1
                ? `Editar mesa ${selectedTables[0].label}`
                : `Editar ${selectedTables.length} mesas`}
            </p>
            <p className="text-xs text-muted-foreground">
              {selectedTables.length === 1
                ? "Cada cambio se guarda solo. Del 1 al 99 se ven directo; escribe 1 para las 100 y 2 para las 200. El número no se puede repetir."
                : "Lo que elijas aquí se aplica a todas las mesas marcadas y se guarda solo."}
            </p>
            {tableError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-destructive" role="alert">
                {tableError}
              </p>
            )}
          </div>
          {selectedTable && (
            <div className="grid gap-1">
              <Label>Número</Label>
              <Select
                value={selectedTable.label}
                onOpenChange={(open) => {
                  if (!open) setNumberQuery("");
                }}
                onValueChange={(value) => {
                  void applyTablePatch({ label: value });
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" className="max-h-72">
                  <div
                    className="sticky top-0 z-10 bg-popover p-1"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <Input
                      value={numberQuery}
                      inputMode="numeric"
                      placeholder="1 = 100, 2 = 200…"
                      onChange={(event) =>
                        setNumberQuery(
                          event.target.value.replace(/\D/g, "").slice(0, 3),
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key !== "Escape") event.stopPropagation();
                      }}
                    />
                  </div>
                  {(() => {
                    const visible = numbersForQuery(numberQuery.trim());
                    const options = visible.includes(selectedTable.label)
                      ? visible
                      : [selectedTable.label, ...visible];
                    return (
                      <>
                        {numberQuery.trim() && visible.length === 0 && (
                          <p className="px-2 py-2 text-sm text-muted-foreground">
                            Ningún número
                          </p>
                        )}
                        {options.map((number) => (
                          <SelectItem
                            key={number}
                            value={number}
                            className={
                              visible.includes(number) ? undefined : "hidden"
                            }
                          >
                            {number}
                          </SelectItem>
                        ))}
                      </>
                    );
                  })()}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-1">
            <Label>Altura</Label>
            <Select
              value={sharedTableValue((table) => table.height_preset) ?? "mixed"}
              onValueChange={(value) => {
                if (value === "mixed") return;
                void applyTablePatch({
                  height_preset: value as TableHeightPreset,
                });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sharedTableValue((table) => table.height_preset) == null && (
                  <SelectItem value="mixed">Varias</SelectItem>
                )}
                <SelectItem value="low">Baja</SelectItem>
                <SelectItem value="high">Alta</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Tamaño</Label>
            <Select
              value={sharedTableValue((table) => table.size_preset) ?? "mixed"}
              onValueChange={(value) => {
                if (value === "mixed") return;
                void applyTablePatch({
                  size_preset: value as TableSizePreset,
                });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sharedTableValue((table) => table.size_preset) == null && (
                  <SelectItem value="mixed">Varias</SelectItem>
                )}
                <SelectItem value="small">Pequeña</SelectItem>
                <SelectItem value="medium">Mediana</SelectItem>
                <SelectItem value="large">Grande</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Forma</Label>
            <Select
              value={sharedTableValue((table) => table.shape) ?? "mixed"}
              onValueChange={(value) => {
                if (value === "mixed") return;
                void applyTablePatch({ shape: value as TableShape });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sharedTableValue((table) => table.shape) == null && (
                  <SelectItem value="mixed">Varias</SelectItem>
                )}
                <SelectItem value="square">Cuadrada</SelectItem>
                <SelectItem value="rect">Rectangular</SelectItem>
                <SelectItem value="round">Redonda</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {selectedTables.some((table) => table.shape === "rect") && (
            <div className="grid gap-1">
              <Label>Orientación</Label>
              <Button
                type="button"
                variant="outline"
                onClick={() => void applyTablePatch({ orientation: "toggle" })}
              >
                <RotateCw className="size-4" />
                Girar
              </Button>
            </div>
          )}
          <div className="grid gap-1">
            <Label>Comensales mín.</Label>
            <Select
              value={
                sharedTableValue((table) => table.min_seats)?.toString() ??
                "mixed"
              }
              onValueChange={(value) => {
                if (value === "mixed") return;
                void applyTablePatch({ min_seats: Number(value) });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sharedTableValue((table) => table.min_seats) == null && (
                  <SelectItem value="mixed">Varios</SelectItem>
                )}
                {seatChoices(sharedTableValue((table) => table.min_seats)).map(
                  (option) => (
                    <SelectItem key={`min-${option}`} value={option}>
                      {option}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label>Comensales máx.</Label>
            <Select
              value={
                sharedTableValue((table) => table.seats)?.toString() ?? "mixed"
              }
              onValueChange={(value) => {
                if (value === "mixed") return;
                void applyTablePatch({ seats: Number(value) });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sharedTableValue((table) => table.seats) == null && (
                  <SelectItem value="mixed">Varios</SelectItem>
                )}
                {seatChoices(sharedTableValue((table) => table.seats)).map(
                  (option) => (
                    <SelectItem key={`max-${option}`} value={option}>
                      {option}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditingTableId(null);
                setSelectedIds([]);
              }}
            >
              Cerrar
            </Button>
          </div>
        </div>
      )}

      {editMode && selectedFixture && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[var(--line)] bg-white p-3">
          <div className="grid gap-1">
            <p className="text-sm font-medium text-[var(--ink)]">
              {selectedFixture.kind === "wall"
                ? "Palo"
                : selectedFixture.kind === "column"
                  ? "Columna"
                  : "Texto"}
            </p>
            <p className="text-xs text-muted-foreground">
              {selectedFixture.kind === "wall"
                ? "Arrástralo para hacer una pared. Gíralo si la quieres en vertical."
                : selectedFixture.kind === "column"
                  ? "Cuadrado oscuro para marcar una columna."
                  : "Escribe el nombre del espacio, por ejemplo Barra."}
            </p>
          </div>
          {selectedFixture.kind === "label" && (
            <div className="grid gap-1">
              <Label htmlFor="fixture-text">Texto</Label>
              <Input
                id="fixture-text"
                value={selectedFixture.text}
                onChange={(event) => {
                  const text = event.target.value;
                  setLocalFixtures((prev) =>
                    prev.map((item) =>
                      item.id === selectedFixture.id ? { ...item, text } : item,
                    ),
                  );
                  void saveFixtureText(selectedFixture, text);
                }}
                className="h-8 w-48"
              />
            </div>
          )}
          {selectedFixture.kind === "wall" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void rotateFixture(selectedFixture)}
            >
              Girar
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => void deleteFixture(selectedFixture)}
          >
            <Trash2 className="size-4" />
            Borrar
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--table-free)] border border-[var(--brand-soft)]" />
          Libre
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm border border-slate-600 bg-slate-300" />
          Bloqueada
        </span>
        {highlightTableIds && highlightTableIds.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-sm border border-orange-700 bg-orange-300" />
            Elegida
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--status-confirmed)] border border-[var(--status-confirmed-border)]" />
          Reservada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-3 w-4 flex-col overflow-hidden rounded-sm border border-orange-950">
            <span className="h-1 bg-white" />
            <span className="flex-1 bg-orange-300" />
            <span className="flex-1 bg-[var(--status-arrived)]" />
          </span>
          Doble turno
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-sm bg-[var(--status-arrived)] border border-[var(--status-arrived-border)]" />
          Sentada
        </span>
      </div>

      <Dialog open={notesOpen} onOpenChange={setNotesOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Notas del día</DialogTitle>
          </DialogHeader>
          {dayNotes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Hoy no hay anotaciones en las reservas.
            </p>
          ) : (
            <ul className="grid gap-2">
              {dayNotes.map((reservation) => {
                const table =
                  reservation.table_labels.length > 0
                    ? `mesa ${reservation.table_labels.join("+")}`
                    : "sin mesa";
                const line = [
                  guestDisplayName(reservation.guest_name),
                  table,
                  reservation.notes?.trim(),
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li
                    key={reservation.id}
                    className="rounded-xl border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink)]"
                  >
                    {line}
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
