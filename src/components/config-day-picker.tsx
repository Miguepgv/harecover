"use client";

import { Button } from "@/components/ui/button";
import { formatSpanishDate, isoWeekday, WEEKDAYS } from "@/lib/online";
import { todayISODate } from "@/lib/time";
import { cn } from "@/lib/utils";

const WEEK_HEADERS = ["L", "M", "X", "J", "V", "S", "D"];

function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });
}

function shiftMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function daysInMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber, 0).getDate();
}

export function ConfigDayPicker({
  today,
  date,
  onDateChange,
}: {
  today: string;
  date: string;
  onDateChange: (date: string) => void;
}) {
  const month = date.slice(0, 7);
  const firstWeekday = isoWeekday(`${month}-01`);
  const total = daysInMonth(month);
  const blanks = firstWeekday - 1;
  const weekdayLabel =
    WEEKDAYS.find((item) => item.weekday === isoWeekday(date))?.label ?? "";

  return (
    <div className="min-w-0 max-w-full rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">Hoy</p>
      <p className="font-[family-name:var(--font-display)] text-xl capitalize text-[var(--ink)]">
        {formatSpanishDate(today)}
      </p>
      <p className="mt-2 text-sm text-[var(--ink)]">
        Día elegido: <span className="capitalize font-medium">{formatSpanishDate(date)}</span>
        {weekdayLabel ? ` · ${weekdayLabel}` : ""}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const nextMonth = shiftMonth(month, -1);
            const day = Math.min(Number(date.slice(8, 10)), daysInMonth(nextMonth));
            onDateChange(`${nextMonth}-${String(day).padStart(2, "0")}`);
          }}
        >
          Mes anterior
        </Button>
        <p className="text-sm font-medium capitalize">{monthLabel(month)}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const nextMonth = shiftMonth(month, 1);
            const day = Math.min(Number(date.slice(8, 10)), daysInMonth(nextMonth));
            onDateChange(`${nextMonth}-${String(day).padStart(2, "0")}`);
          }}
        >
          Mes siguiente
        </Button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {WEEK_HEADERS.map((label) => (
          <span key={label} className="py-1 font-medium">
            {label}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, index) => (
          <span key={`blank-${index}`} />
        ))}
        {Array.from({ length: total }, (_, index) => {
          const day = index + 1;
          const iso = `${month}-${String(day).padStart(2, "0")}`;
          const selected = iso === date;
          const isToday = iso === today;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onDateChange(iso)}
              className={cn(
                "rounded-lg py-1.5 text-sm",
                selected
                  ? "bg-[var(--brand)] text-white"
                  : isToday
                    ? "border border-[var(--brand)] bg-white text-[var(--ink)]"
                    : "bg-white text-[var(--ink)] hover:bg-[var(--panel)]",
              )}
            >
              {day}
            </button>
          );
        })}
      </div>
      {date !== todayISODate() && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => onDateChange(today)}
        >
          Volver a hoy
        </Button>
      )}
    </div>
  );
}
