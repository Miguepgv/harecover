export type ReservationStatus =
  | "confirmed"
  | "arrived"
  | "completed"
  | "cancelled";

export type TableShape = "square" | "rect" | "round";
export type TableSizePreset = "small" | "medium" | "large";
export type TableHeightPreset = "low" | "high";

export interface Venue {
  id: string;
  name: string;
  slug: string;
}

export interface Room {
  id: string;
  name: string;
  width: number;
  height: number;
  sort_order: number;
  venue_id?: string;
}

export interface DiningTable {
  id: string;
  room_id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Capacidad máxima de comensales */
  seats: number;
  /** Capacidad mínima de comensales */
  min_seats: number;
  shape: TableShape;
  size_preset: TableSizePreset;
  height_preset: TableHeightPreset;
}

export interface TableCombination {
  id: string;
  name: string;
  min_pax: number;
  max_pax: number;
  priority: number;
  table_ids: string[];
  venue_id?: string;
}

export interface Reservation {
  id: string;
  reservation_date: string;
  reservation_time: string;
  guest_name: string;
  phone: string | null;
  pax: number;
  notes: string | null;
  preferred_table_id: string | null;
  status: ReservationStatus;
  table_ids: string[];
  table_labels: string[];
  venue_id?: string;
  created_at?: string;
}

export interface CombinationSuggestion {
  combination: TableCombination;
  available: boolean;
  reason?: string;
}

export interface FloorState {
  venue: Venue;
  venues: Venue[];
  rooms: Room[];
  tables: DiningTable[];
  combinations: TableCombination[];
}

export interface CreateReservationInput {
  reservation_date: string;
  reservation_time: string;
  guest_name: string;
  phone?: string | null;
  pax: number;
  notes?: string | null;
  preferred_table_id?: string | null;
  table_ids?: string[];
  auto_assign?: boolean;
  venue_id?: string;
}

/** Default bar id used in migrations/seed */
export const DEFAULT_VENUE_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1";
