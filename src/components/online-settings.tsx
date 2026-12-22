"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CalendarDay, OnlineMailPublic } from "@/lib/online-data";
import {
  formatSpanishDate,
  isoWeekday,
  slotsInWindow,
  WEEKDAYS,
  type OnlineScope,
  type OnlineShiftRule,
} from "@/lib/online";
import type { DiningTable } from "@/lib/types";
import type { ServiceShift } from "@/lib/time";
import { cn } from "@/lib/utils";

export type OnlineSettingsSection = "days" | "cutoff" | "online";

const SCOPES: Array<{ id: OnlineScope; label: string }> = [
  { id: "week", label: "Esta semana" },
  { id: "month", label: "Este mes" },
  { id: "year", label: "Este año" },
  { id: "forever", label: "Para siempre" },
];

function currentMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "2026";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function cutoffTimes(shift: ServiceShift) {
  const start = shift === "day" ? 9 * 60 : 17 * 60;
  const end = shift === "day" ? 16 * 60 + 30 : 23 * 60 + 30;
  const options: string[] = [];
  for (let minute = start; minute <= end; minute += 30) {
    const hour = Math.floor(minute / 60);
    const rest = minute % 60;
    options.push(`${String(hour).padStart(2, "0")}:${String(rest).padStart(2, "0")}`);
  }
  return options;
}

function timesFor(shift: ServiceShift) {
  const start = shift === "day" ? 0 : 17 * 60;
  const end = shift === "day" ? 16 * 60 + 30 : 23 * 60 + 30;
  const options: string[] = [];
  for (let minute = start; minute <= end; minute += 30) {
    const hour = Math.floor(minute / 60);
    const rest = minute % 60;
    options.push(`${String(hour).padStart(2, "0")}:${String(rest).padStart(2, "0")}`);
  }
  return options;
}

function windowOf(
  rules: OnlineShiftRule[],
  shift: ServiceShift,
  weekday: number,
) {
  return (
    rules.find((rule) => rule.shift === shift && rule.weekday === weekday) ?? {
      opens_at: shift === "day" ? "13:00" : "20:00",
      closes_at: shift === "day" ? "16:30" : "23:00",
      slots: [] as string[],
    }
  );
}

export function OnlineSettings({
  tables,
  foreverBlockedIds = [],
  onChanged,
  section,
  date,
}: {
  tables: DiningTable[];
  foreverBlockedIds?: string[];
  onChanged: () => Promise<void>;
  section: OnlineSettingsSection;
  date: string;
}) {
  const selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : `${currentMonth()}-01`;
  const [rules, setRules] = useState<OnlineShiftRule[]>([]);
  const [month, setMonth] = useState(selectedDate.slice(0, 7) || currentMonth);
  const [days, setDays] = useState<CalendarDay[]>([]);
  const [mail, setMail] = useState<OnlineMailPublic | null>(null);
  const [dayCutoff, setDayCutoff] = useState("");
  const [nightCutoff, setNightCutoff] = useState("");
  const [password, setPassword] = useState("");
  const [slug, setSlug] = useState("");
  const [blocked, setBlocked] = useState<string[]>([]);
  const [forever, setForever] = useState<string[]>(foreverBlockedIds);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForever(foreverBlockedIds);
  }, [foreverBlockedIds]);

  useEffect(() => {
    const nextMonth = selectedDate.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(nextMonth)) setMonth(nextMonth);
  }, [selectedDate]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/online?month=${month}`);
        const body = (await res.json()) as {
          slug?: string;
          shifts?: OnlineShiftRule[];
          mail?: OnlineMailPublic;
          days?: CalendarDay[];
          cutoff?: { day?: string; night?: string };
          error?: string;
        };
        if (!res.ok) throw new Error(body.error || "No se pudo cargar");
        if (cancelled) return;
        setSlug(body.slug ?? "");
        setRules(body.shifts ?? []);
        setMail(body.mail ?? null);
        setDays(body.days ?? []);
        setDayCutoff(body.cutoff?.day ?? "");
        setNightCutoff(body.cutoff?.night ?? "");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No se pudo cargar");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month]);

  const sortedTables = useMemo(
    () =>
      tables
        .filter((table) => !table.service_date)
        .sort((a, b) => a.label.localeCompare(b.label, "es", { numeric: true })),
    [tables],
  );

  const selectedWeekday = isoWeekday(selectedDate);

  function setWindow(shift: ServiceShift, opens: string, closes: string) {
    const possible = slotsInWindow(opens, closes, shift);
    setRules((current) =>
      current.map((rule) => {
        if (rule.shift !== shift || rule.weekday !== selectedWeekday) return rule;
        return {
          ...rule,
          opens_at: opens,
          closes_at: closes,
          slots: rule.slots.filter((slot) => possible.includes(slot)),
        };
      }),
    );
  }

  function toggleSlot(shift: ServiceShift, slot: string) {
    setRules((current) =>
      current.map((rule) => {
        if (rule.shift !== shift || rule.weekday !== selectedWeekday) return rule;
        const slots = rule.slots.includes(slot)
          ? rule.slots.filter((item) => item !== slot)
          : [...rule.slots, slot];
        return { ...rule, slots };
      }),
    );
  }

  async function saveWeekdayHours() {
    setBusy("weekday-hours");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "forever", shifts: rules }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo guardar");
      const label =
        WEEKDAYS.find((item) => item.weekday === selectedWeekday)?.label ??
        "este día";
      setMessage(`Horario de ${label.toLowerCase()} guardado para siempre.`);
      const refreshed = await fetch(`/api/online?month=${month}`);
      const next = (await refreshed.json()) as {
        days?: CalendarDay[];
        shifts?: OnlineShiftRule[];
      };
      if (refreshed.ok) {
        setDays(next.days ?? []);
        setRules(next.shifts ?? rules);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(null);
    }
  }

  async function setDateOpen(
    date: string,
    shift: "day" | "night",
    isOpen: boolean,
    label: string,
  ) {
    setBusy(`${date}-${shift}`);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, shift, is_open: isOpen }),
      });
      const body = (await res.json()) as { days?: CalendarDay[]; error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo guardar el día");
      setDays(body.days ?? []);
      setMessage(
        isOpen
          ? `${label}: ${shift === "day" ? "día" : "noche"} abierto.`
          : `${label}: ${shift === "day" ? "día" : "noche"} cerrado.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el día");
    } finally {
      setBusy(null);
    }
  }

  async function toggleDateSlot(day: CalendarDay, shift: "day" | "night", slot: string) {
    const current = shift === "day" ? day.day : day.night;
    const slots = current.slots.includes(slot)
      ? current.slots.filter((item) => item !== slot)
      : [...current.slots, slot];
    setBusy(`${day.date}-${shift}-slots`);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: day.date, shift, slots }),
      });
      const body = (await res.json()) as { days?: CalendarDay[]; error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo guardar la hora");
      setDays(body.days ?? []);
      setMessage(`${day.label}: horas de ${shift === "day" ? "mediodía" : "noche"} guardadas solo para ese día.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la hora");
    } finally {
      setBusy(null);
    }
  }

  async function clearDate(date: string, label: string) {
    setBusy(`clear-${date}`);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, clear: true }),
      });
      const body = (await res.json()) as { days?: CalendarDay[]; error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo quitar el cambio");
      setDays(body.days ?? []);
      setMessage(`${label} vuelve al horario de siempre.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar el cambio");
    } finally {
      setBusy(null);
    }
  }

  function scheduleForAllDays(): OnlineShiftRule[] {
    const day =
      rules.find((rule) => rule.weekday === selectedWeekday && rule.shift === "day") ?? {
        weekday: selectedWeekday,
        shift: "day" as const,
        is_open: false,
        opens_at: "13:00",
        closes_at: "16:30",
        slots: slotsInWindow("13:00", "16:30", "day"),
      };
    const night =
      rules.find((rule) => rule.weekday === selectedWeekday && rule.shift === "night") ?? {
        weekday: selectedWeekday,
        shift: "night" as const,
        is_open: false,
        opens_at: "20:00",
        closes_at: "23:00",
        slots: slotsInWindow("20:00", "23:00", "night"),
      };
    return WEEKDAYS.flatMap((item) => [
      { ...day, weekday: item.weekday, shift: "day" as const },
      { ...night, weekday: item.weekday, shift: "night" as const },
    ]);
  }

  async function copySchedule(scope: OnlineScope) {
    setBusy(scope);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, shifts: scheduleForAllDays() }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo copiar");
      const label = SCOPES.find((item) => item.id === scope)?.label.toLowerCase();
      setMessage(
        scope === "forever"
          ? "Horario copiado para siempre. Un día cerrado a mano sigue cerrado."
          : `Horario copiado a ${label}. Los días que ya habías cambiado siguen igual.`,
      );
      const refreshed = await fetch(`/api/online?month=${month}`);
      const next = (await refreshed.json()) as {
        days?: CalendarDay[];
        shifts?: OnlineShiftRule[];
      };
      if (refreshed.ok) {
        setDays(next.days ?? []);
        if (next.shifts) setRules(next.shifts);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo copiar");
    } finally {
      setBusy(null);
    }
  }

  async function copyWeekdayFromHere() {
    setBusy("weekday");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/weekday", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: selectedDate }),
      });
      const body = (await res.json()) as { days?: CalendarDay[]; error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo copiar");
      setDays(body.days ?? []);
      const weekday = isoWeekday(selectedDate);
      const label =
        WEEKDAYS.find((item) => item.weekday === weekday)?.label.toLowerCase() ??
        "días";
      setMessage(`Horario copiado a todos los ${label} de aquí en adelante.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo copiar");
    } finally {
      setBusy(null);
    }
  }

  async function copyBlocks(scope: OnlineScope | "clear-forever") {
    setBusy(`blocks-${scope}`);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table_ids: blocked, scope }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo bloquear");
      if (scope === "forever") setForever((current) => [...new Set([...current, ...blocked])]);
      if (scope === "clear-forever") {
        setForever((current) => current.filter((id) => !blocked.includes(id)));
      }
      await onChanged();
      const label =
        scope === "clear-forever"
          ? "Bloqueo permanente quitado."
          : `Mesas bloqueadas para ${SCOPES.find((item) => item.id === scope)?.label.toLowerCase()}.`;
      setMessage(label);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo bloquear");
    } finally {
      setBusy(null);
    }
  }

  async function saveCutoff(event: React.FormEvent) {
    event.preventDefault();
    setBusy("cutoff");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/cutoff", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: dayCutoff, night: nightCutoff }),
      });
      const body = (await res.json()) as {
        cutoff?: { day?: string; night?: string };
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || "No se pudo guardar");
      setDayCutoff(body.cutoff?.day ?? "");
      setNightCutoff(body.cutoff?.night ?? "");
      setMessage("Hora límite guardada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(null);
    }
  }

  async function saveMail(event: React.FormEvent) {
    event.preventDefault();
    if (!mail) return;
    setBusy("mail");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mail: { ...mail, smtp_password: password } }),
      });
      const body = (await res.json()) as { mail?: OnlineMailPublic; error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo guardar el correo");
      if (body.mail) setMail(body.mail);
      setPassword("");
      setMessage("Correo guardado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el correo");
    } finally {
      setBusy(null);
    }
  }

  async function sendMailTest() {
    setBusy("mail-test");
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/online/mail-test", { method: "POST" });
      const body = (await res.json()) as { sent?: boolean; to?: string; error?: string };
      if (!res.ok || !body.sent) {
        throw new Error(body.error || "No se pudo enviar la prueba");
      }
      setMessage(`Prueba enviada a ${body.to}. Revisa esa bandeja, también spam.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar la prueba");
    } finally {
      setBusy(null);
    }
  }

  const publicUrl = slug ? `${typeof window !== "undefined" ? window.location.origin : ""}/reservar/${slug}` : "";
  const selectedDay = days.find((day) => day.date === selectedDate) ?? null;
  const weekdayLabel =
    WEEKDAYS.find((item) => item.weekday === selectedWeekday)?.label ?? "este día";
  const weekdayPlural = weekdayLabel.toLowerCase();

  return (
    <section className="grid gap-4">
      {section === "cutoff" && (
        <form
          onSubmit={saveCutoff}
          className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm"
        >
          <h3 className="text-base font-medium">Hora máxima de reserva</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Mediodía y noche por separado. Si pones las 13:00 en mediodía, a partir de esa hora ya no se puede reservar online para el turno de hoy. Otro día sigue abierto.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(
              [
                ["day", "Mediodía", dayCutoff, setDayCutoff],
                ["night", "Noche", nightCutoff, setNightCutoff],
              ] as const
            ).map(([shift, label, value, setValue]) => (
              <div key={shift} className="grid gap-1.5">
                <Label htmlFor={`cutoff-${shift}`}>{label}</Label>
                <select
                  id={`cutoff-${shift}`}
                  className="h-9 rounded-lg border border-input bg-transparent px-2"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                >
                  <option value="">Sin límite</option>
                  {cutoffTimes(shift).map((hour) => (
                    <option key={hour} value={hour}>
                      {hour}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <Button className="mt-3" type="submit" disabled={busy !== null}>
            {busy === "cutoff" ? "Guardando..." : "Guardar hora máxima"}
          </Button>
        </form>
      )}

      {section === "days" && (
        <div className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm">
          <h3 className="text-base font-medium">Días y turnos</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Este día es {weekdayPlural}. Puedes abrir o cerrar el mediodía y la noche, y marcar las horas de {formatSpanishDate(selectedDate)}.
          </p>
          {!selectedDay ? (
            <p className="mt-3 text-sm text-muted-foreground">Cargando el día...</p>
          ) : (
            <div className="mt-3 grid gap-4">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                {(["day", "night"] as const).map((shift) => {
                  const open = shift === "day" ? selectedDay.day.is_open : selectedDay.night.is_open;
                  return (
                    <label key={shift} className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={open}
                        disabled={busy !== null}
                        onChange={(event) =>
                          void setDateOpen(
                            selectedDay.date,
                            shift,
                            event.target.checked,
                            selectedDay.label,
                          )
                        }
                      />
                      {shift === "day" ? "Día" : "Noche"}
                    </label>
                  );
                })}
              </div>
              {(["day", "night"] as const).map((shift) => {
                const info = shift === "day" ? selectedDay.day : selectedDay.night;
                const choices = slotsInWindow(info.opens_at, info.closes_at, shift);
                return (
                  <div key={shift}>
                    <p className="text-xs font-medium text-muted-foreground">
                      {shift === "day" ? "Mediodía" : "Noche"}
                      {!info.is_open ? " · turno cerrado" : ""}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {choices.map((slot) => {
                        const on = info.slots.includes(slot);
                        return (
                          <button
                            key={slot}
                            type="button"
                            aria-pressed={on}
                            disabled={busy !== null}
                            onClick={() => void toggleDateSlot(selectedDay, shift, slot)}
                            className={cn(
                              "rounded-full border px-3 py-1 text-sm",
                              on
                                ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                                : "border-[var(--line)] bg-white line-through text-muted-foreground",
                            )}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {(selectedDay.day.custom || selectedDay.night.custom) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Cambiado solo este día.</span>
                  <button
                    type="button"
                    className="underline"
                    disabled={busy !== null}
                    onClick={() => void clearDate(selectedDay.date, selectedDay.label)}
                  >
                    Volver al horario de siempre
                  </button>
                </div>
              )}
            </div>
          )}

          {(["day", "night"] as const).map((shift) => {
            const current = windowOf(rules, shift, selectedWeekday);
            const options = timesFor(shift);
            const choices = slotsInWindow(current.opens_at, current.closes_at, shift);
            const selected = new Set(
              rules.find((rule) => rule.shift === shift && rule.weekday === selectedWeekday)
                ?.slots ?? [],
            );
            return (
              <div key={shift} className="mt-4 border-t border-[var(--line)] pt-4">
                <h4 className="text-sm font-medium">
                  {shift === "day"
                    ? `Horario de siempre, ${weekdayPlural}, día`
                    : `Horario de siempre, ${weekdayPlural}, noche`}
                </h4>
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <label className="grid gap-1 text-sm">
                    Abre
                    <select
                      className="h-9 rounded-lg border border-input bg-transparent px-2"
                      value={current.opens_at}
                      onChange={(event) =>
                        setWindow(shift, event.target.value, current.closes_at)
                      }
                    >
                      {options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    Cierra
                    <select
                      className="h-9 rounded-lg border border-input bg-transparent px-2"
                      value={
                        options.includes(current.closes_at)
                          ? current.closes_at
                          : options[options.length - 1]
                      }
                      onChange={(event) =>
                        setWindow(shift, current.opens_at, event.target.value)
                      }
                    >
                      {options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Cada 30 minutos. Deja marcadas solo las horas a las que se puede reservar. En un doble turno, por ejemplo, 13:30 y 15:30.
                </p>
                {choices.length > 0 && selected.size === 0 && (
                  <p className="mt-2 text-sm text-amber-800">
                    No hay ninguna hora marcada. Márcalas y guarda el horario de este día de la semana.
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {choices.map((slot) => {
                    const on = selected.has(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleSlot(shift, slot)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-sm",
                          on
                            ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                            : "border-[var(--line)] bg-white",
                        )}
                      >
                        {slot}
                      </button>
                    );
                  })}
                  {choices.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Entre esas horas no hay cuartos de este turno.
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void saveWeekdayHours()}
            >
              {busy === "weekday-hours"
                ? "Guardando..."
                : `Guardar horario de los ${weekdayPlural}`}
            </Button>
            <Button
              type="button"
              disabled={busy !== null}
              onClick={() => void copyWeekdayFromHere()}
            >
              {busy === "weekday"
                ? "Copiando..."
                : `Copiar a todos los ${weekdayPlural} de aquí en adelante`}
            </Button>
            {SCOPES.map((scope) => (
              <Button
                key={scope.id}
                type="button"
                variant={scope.id === "forever" ? "default" : "outline"}
                disabled={busy !== null}
                onClick={() => void copySchedule(scope.id)}
              >
                {busy === scope.id
                  ? "Copiando..."
                  : `Copiar a ${scope.label.toLowerCase()}`}
              </Button>
            ))}
          </div>
        </div>
      )}

      {section === "online" && (
        <>
          <div className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm">
            <h2 className="font-[family-name:var(--font-display)] text-xl text-[var(--ink)]">
              Reservas online
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              El cliente entra en el enlace, elige hora y comensales, y el local le da una mesa libre. Primero una mesa sola. Si no hay, una combinación.
            </p>
            {publicUrl && (
              <p className="mt-3 break-all text-sm">
                Enlace para los clientes:{" "}
                <a className="font-medium text-[var(--brand)] underline" href={publicUrl}>
                  {publicUrl}
                </a>
              </p>
            )}
          </div>

          <div className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm">
            <h3 className="text-base font-medium">Bloquear mesas</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Marca las mesas y copia el bloqueo. En el plano del día también se puede cerrar una mesa solo para esa fecha.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {sortedTables.map((table) => {
                const on = blocked.includes(table.id);
                return (
                  <button
                    key={table.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setBlocked((current) =>
                        current.includes(table.id)
                          ? current.filter((id) => id !== table.id)
                          : [...current, table.id],
                      )
                    }
                    className={cn(
                      "rounded-full border px-3 py-1 text-sm",
                      on
                        ? "border-slate-700 bg-slate-700 text-white"
                        : forever.includes(table.id)
                          ? "border-slate-500 bg-slate-200"
                          : "border-[var(--line)] bg-white",
                    )}
                  >
                    {table.label}
                    {forever.includes(table.id) ? " · siempre" : ""}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {SCOPES.map((scope) => (
                <Button
                  key={scope.id}
                  type="button"
                  variant="outline"
                  disabled={busy !== null || blocked.length === 0}
                  onClick={() => void copyBlocks(scope.id)}
                >
                  Bloquear {scope.label.toLowerCase()}
                </Button>
              ))}
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null || blocked.length === 0}
                onClick={() => void copyBlocks("clear-forever")}
              >
                Quitar para siempre
              </Button>
            </div>
          </div>

          {mail && (
            <form onSubmit={saveMail} className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm">
              <h3 className="text-base font-medium">Correo a los clientes</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Cada local usa su propio correo. Para Gmail, el servidor es smtp.gmail.com, el puerto 587 y la contraseña es una clave de aplicación, no la contraseña normal de Gmail. El usuario suele ser el mismo correo de envío. Puedes usar {"{nombre}"} {"{fecha}"} {"{hora}"} {"{comensales}"} {"{mesas}"} {"{local}"} {"{confirmar}"} {"{valorar}"}.
              </p>
              <p className="mt-2 text-sm">
                {mail.smtp_password_set
                  ? "La contraseña ya está guardada."
                  : "Falta la contraseña del correo. Sin ella no se envía nada."}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="from-name">Nombre que verán</Label>
                  <Input
                    id="from-name"
                    value={mail.from_name}
                    onChange={(event) => setMail({ ...mail, from_name: event.target.value })}
                    placeholder="La Liebre"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="from-email">Correo de envío</Label>
                  <Input
                    id="from-email"
                    type="email"
                    value={mail.from_email}
                    onChange={(event) => setMail({ ...mail, from_email: event.target.value })}
                    placeholder="reservaslaliebre@gmail.com"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="smtp-host">Servidor</Label>
                  <Input
                    id="smtp-host"
                    value={mail.smtp_host}
                    onChange={(event) => setMail({ ...mail, smtp_host: event.target.value })}
                    placeholder="smtp.gmail.com"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="smtp-port">Puerto</Label>
                  <Input
                    id="smtp-port"
                    inputMode="numeric"
                    value={String(mail.smtp_port || 587)}
                    onChange={(event) =>
                      setMail({ ...mail, smtp_port: Number(event.target.value) || 587 })
                    }
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="smtp-user">Usuario</Label>
                  <Input
                    id="smtp-user"
                    value={mail.smtp_user}
                    onChange={(event) => setMail({ ...mail, smtp_user: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="smtp-pass">Contraseña del correo</Label>
                  <Input
                    id="smtp-pass"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mail.smtp_password_set ? "Guardada. Escribe solo si la cambias" : "Contraseña o clave de aplicación"}
                    autoComplete="new-password"
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="confirm-subject">Asunto al reservar</Label>
                  <Input
                    id="confirm-subject"
                    value={mail.confirm_subject}
                    onChange={(event) => setMail({ ...mail, confirm_subject: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="confirm-body">Texto al reservar</Label>
                  <Textarea
                    id="confirm-body"
                    rows={6}
                    value={mail.confirm_body}
                    onChange={(event) => setMail({ ...mail, confirm_body: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="day-subject">Asunto el día de la reserva</Label>
                  <Input
                    id="day-subject"
                    value={mail.day_subject}
                    onChange={(event) => setMail({ ...mail, day_subject: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="day-body">Texto el día de la reserva</Label>
                  <Textarea
                    id="day-body"
                    rows={6}
                    value={mail.day_body}
                    onChange={(event) => setMail({ ...mail, day_body: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="review-url">Enlace de Google para valorar</Label>
                  <Input
                    id="review-url"
                    value={mail.review_url}
                    onChange={(event) => setMail({ ...mail, review_url: event.target.value })}
                    placeholder="https://search.google.com/local/writereview?placeid=..."
                  />
                  <p className="text-xs text-muted-foreground">
                    Tiene que ser el enlace para escribir la reseña, no el de la ficha ni el de la lista de reseñas. El cliente elige las estrellas en Google.
                  </p>
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="review-subject">Asunto de la valoración</Label>
                  <Input
                    id="review-subject"
                    value={mail.review_subject}
                    onChange={(event) => setMail({ ...mail, review_subject: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="review-body">Texto de la valoración</Label>
                  <Textarea
                    id="review-body"
                    rows={5}
                    value={mail.review_body}
                    onChange={(event) => setMail({ ...mail, review_body: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="privacy-text">Política de privacidad</Label>
                  <Textarea
                    id="privacy-text"
                    rows={3}
                    value={mail.privacy_text}
                    onChange={(event) => setMail({ ...mail, privacy_text: event.target.value })}
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="submit" disabled={busy !== null}>
                  {busy === "mail" ? "Guardando..." : "Guardar correo"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => void sendMailTest()}
                >
                  {busy === "mail-test" ? "Enviando prueba..." : "Enviar correo de prueba"}
                </Button>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                La prueba sale al correo de envío de este local, no a un cliente.
              </p>
            </form>
          )}
        </>
      )}

      {message && <p className="text-sm text-[var(--ink)]">{message}</p>}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
