import type {
  DiningTable,
  TableHeightPreset,
  TableOrientation,
  TableShape,
  TableSizePreset,
} from "@/lib/types";

const SIZE_PX: Record<TableSizePreset, number> = {
  small: 64,
  medium: 88,
  large: 120,
};

export const DEFAULT_TABLE_PRESETS = {
  size_preset: "medium" as TableSizePreset,
  height_preset: "low" as TableHeightPreset,
  shape: "square" as TableShape,
  min_seats: 2,
  seats: 4,
};

export function dimensionsForPreset(
  size: TableSizePreset,
  shape: TableShape,
  orientation: TableOrientation = "horizontal",
): { width: number; height: number } {
  const base = SIZE_PX[size] ?? SIZE_PX.medium;
  if (shape === "rect") {
    const long = Math.round(base * 1.4);
    return orientation === "vertical"
      ? { width: base, height: long }
      : { width: long, height: base };
  }
  return { width: base, height: base };
}

export function calendarDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const yyyy = value.getFullYear();
    const mm = String(value.getMonth() + 1).padStart(2, "0");
    const dd = String(value.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  const text = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

export function inferSizePreset(width: number, height: number): TableSizePreset {
  const base = Math.min(width, height);
  if (base < 76) return "small";
  if (base > 104) return "large";
  return "medium";
}

export function normalizeTableRow(row: {
  id: string;
  room_id: string;
  label: string;
  x: number | string;
  y: number | string;
  width: number | string;
  height: number | string;
  seats: number | string;
  min_seats?: number | string | null;
  shape: string;
  size_preset?: string | null;
  height_preset?: string | null;
  orientation?: string | null;
  service_date?: unknown;
  service_shift?: unknown;
}): DiningTable {
  const rawShape = String(row.shape);
  const shape = (["square", "rect", "round"].includes(rawShape)
    ? rawShape
    : "square") as TableShape;
  const size_preset = (
    ["small", "medium", "large"].includes(String(row.size_preset ?? ""))
      ? row.size_preset
      : inferSizePreset(Number(row.width), Number(row.height))
  ) as TableSizePreset;
  const height_preset = (
    ["low", "high"].includes(String(row.height_preset ?? ""))
      ? row.height_preset
      : "low"
  ) as TableHeightPreset;
  const orientation = (
    row.orientation === "vertical" ? "vertical" : "horizontal"
  ) as TableOrientation;
  const seats = Number(row.seats) || 4;
  const min_seats = Math.max(
    1,
    Math.min(seats, Number(row.min_seats) || 1),
  );
  const dims = dimensionsForPreset(size_preset, shape, orientation);
  const service_date = calendarDate(row.service_date);
  const service_shift = service_date
    ? row.service_shift === "night"
      ? "night"
      : "day"
    : null;

  return {
    id: String(row.id),
    room_id: String(row.room_id),
    label: String(row.label),
    x: Number(row.x),
    y: Number(row.y),
    width: dims.width,
    height: dims.height,
    seats,
    min_seats,
    shape,
    size_preset,
    height_preset,
    orientation,
    service_date,
    service_shift,
  };
}

export function withPresetDimensions(
  table: Pick<
    DiningTable,
    "size_preset" | "shape" | "height_preset" | "min_seats" | "seats"
  > &
    Partial<DiningTable>,
): Pick<
  DiningTable,
  | "width"
  | "height"
  | "size_preset"
  | "shape"
  | "height_preset"
  | "orientation"
  | "min_seats"
  | "seats"
> {
  const size_preset = table.size_preset ?? "medium";
  const shape = table.shape ?? "square";
  const orientation = table.orientation === "vertical" ? "vertical" : "horizontal";
  const dims = dimensionsForPreset(size_preset, shape, orientation);
  const seats = Math.max(1, table.seats ?? 4);
  const min_seats = Math.max(1, Math.min(seats, table.min_seats ?? 1));
  return {
    ...dims,
    size_preset,
    shape,
    height_preset: table.height_preset ?? "low",
    orientation,
    min_seats,
    seats,
  };
}
