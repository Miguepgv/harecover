import type { ReservationStatus } from "@/lib/types";

export function guestDisplayName(name: string | null | undefined) {
  const clean = name?.trim() ?? "";
  return clean || "Sin nombre";
}

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  confirmed: "Pendiente",
  arrived: "Sentada",
  completed: "Se ha ido",
  cancelled: "Cancelada",
  no_show: "No show",
};

export function statusTone(status: ReservationStatus): {
  fill: string;
  border: string;
  text: string;
  chip: string;
} {
  switch (status) {
    case "arrived":
      return {
        fill: "bg-[var(--status-arrived)]",
        border: "border-[var(--status-arrived-border)]",
        text: "text-[var(--status-arrived-text)]",
        chip: "bg-[var(--status-arrived)] text-[var(--status-arrived-text)] border-[var(--status-arrived-border)]",
      };
    case "completed":
      return {
        fill: "bg-[var(--status-done)]",
        border: "border-[var(--status-done-border)]",
        text: "text-[var(--status-done-text)]",
        chip: "bg-[var(--status-done)] text-[var(--status-done-text)] border-[var(--status-done-border)]",
      };
    case "cancelled":
      return {
        fill: "bg-[var(--status-cancelled)]",
        border: "border-[var(--status-cancelled-border)]",
        text: "text-[var(--status-cancelled-text)]",
        chip: "bg-[var(--status-cancelled)] text-[var(--status-cancelled-text)] border-[var(--status-cancelled-border)]",
      };
    case "no_show":
      return {
        fill: "bg-amber-100",
        border: "border-amber-700",
        text: "text-amber-950",
        chip: "bg-amber-100 text-amber-950 border-amber-700",
      };
    default:
      return {
        fill: "bg-[var(--status-confirmed)]",
        border: "border-[var(--status-confirmed-border)]",
        text: "text-[var(--status-confirmed-text)]",
        chip: "bg-[var(--status-confirmed)] text-[var(--status-confirmed-text)] border-[var(--status-confirmed-border)]",
      };
  }
}
