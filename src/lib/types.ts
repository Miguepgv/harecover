export type ReservationStatus =
  | "confirmed"
  | "arrived"
  | "completed"
  | "cancelled"
  | "no_show";

export interface CustomerLookup {
  known: boolean;
  name: string | null;
  visits: number;
  no_shows: number;
}

export type TableShape = "square" | "rect" | "round";
export type TableSizePreset = "small" | "medium" | "large";
export type TableHeightPreset = "low" | "high";
export type TableOrientation = "horizontal" | "vertical";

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
  /** Solo cambia las rectangulares: horizontal es más ancha, vertical más alta. */
  orientation: TableOrientation;
  /** Posición solo para el día consultado. Null usa x/y del plano habitual. */
  daily_x?: number | null;
  daily_y?: number | null;
  /** Mesas con el mismo id están juntas ese día. */
  daily_group_id?: string | null;
  /** Giro solo de hoy. Null usa la orientación del plano habitual. */
  daily_orientation?: TableOrientation | null;
  /** Si tiene fecha, la mesa solo existe en el plano de ese día y turno. */
  service_date?: string | null;
  /** Turno de una mesa de un día concreto. Null en las mesas del plano habitual. */
  service_shift?: "day" | "night" | null;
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
  email: string | null;
  booked_by: string | null;
  source: "staff" | "online";
  guest_confirmed: boolean;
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

export type FloorFixtureKind = "wall" | "column" | "label";

export interface FloorFixture {
  id: string;
  room_id: string;
  kind: FloorFixtureKind;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloorState {
  venue: Venue;
  venues: Venue[];
  rooms: Room[];
  tables: DiningTable[];
  combinations: TableCombination[];
  fixtures: FloorFixture[];
  blocked_table_ids: string[];
  forever_blocked_ids: string[];
}

export interface CreateReservationInput {
  reservation_date: string;
  reservation_time: string;
  guest_name: string;
  phone?: string | null;
  email?: string | null;
  pax: number;
  notes?: string | null;
  booked_by?: string | null;
  source?: "staff" | "online";
  confirm_token?: string | null;
  preferred_table_id?: string | null;
  table_ids?: string[];
  auto_assign?: boolean;
  venue_id?: string;
  status?: ReservationStatus;
}

/** Default bar id used in migrations/seed */
export const DEFAULT_VENUE_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1";
