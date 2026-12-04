export type ReservationStatus =
  | "confirmed"
  | "arrived"
  | "completed"
  | "cancelled";

export type TableShape = "rect" | "round";

export interface Room {
  id: string;
  name: string;
  width: number;
  height: number;
  sort_order: number;
}

export interface DiningTable {
  id: string;
  room_id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  seats: number;
  shape: TableShape;
}

export interface TableCombination {
  id: string;
  name: string;
  min_pax: number;
  max_pax: number;
  priority: number;
  table_ids: string[];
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
  created_at?: string;
}

export interface CombinationSuggestion {
  combination: TableCombination;
  available: boolean;
  reason?: string;
}

export interface FloorState {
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
}
