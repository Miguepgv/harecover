"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { todayISODate } from "@/lib/time";
import { cn } from "@/lib/utils";

type Slot = {
  time: string;
  shift: "day" | "night";
  available: boolean;
  reason?: "open" | "busy" | "capacity" | "phone";
};

function spanishDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const label = new Date(year, month - 1, day).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function PublicReservePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [venue, setVenue] = useState("");
  const [date, setDate] = useState(todayISODate());
  const [pax, setPax] = useState(2);
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    when: string;
    time: string;
    pax: number;
    sameDay: boolean;
    mailSent: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/public/${encodeURIComponent(slug)}/availability?date=${date}&pax=${pax}`,
        );
        const body = (await res.json()) as {
          venue?: string;
          slots?: Slot[];
          notices?: string[];
          error?: string;
        };
        if (!res.ok) throw new Error(body.error || "No se pudo consultar");
        if (cancelled) return;
        setVenue(body.venue ?? "");
        const next = body.slots ?? [];
        setSlots(next);
        setNotices(body.notices ?? []);
        setTime((current) =>
          next.some((slot) => slot.time === current && slot.available)
            ? current
            : (next.find((slot) => slot.available)?.time ?? ""),
        );
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "No se pudo consultar");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, date, pax]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/${encodeURIComponent(slug)}/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservation_date: date,
          reservation_time: time,
          guest_name: name,
          phone,
          email,
          pax,
          notes,
        }),
      });
      const body = (await res.json()) as { error?: string; mailSent?: boolean };
      if (!res.ok) throw new Error(body.error || "No se pudo reservar");
      setDone({
        when: spanishDate(date),
        time,
        pax,
        sameDay: date === todayISODate(),
        mailSent: body.mailSent === true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo reservar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-start justify-center bg-[var(--wash)] px-4 py-8">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--line)] bg-white/90 p-6 shadow-sm">
        <p className="font-[family-name:var(--font-display)] text-3xl text-[var(--brand)]">
          {venue || "Reserva"}
        </p>
        <h1 className="mt-2 text-lg font-medium">Reserva online</h1>
        {done ? (
          <div className="mt-6 grid gap-3">
            <p className="text-base font-medium">
              Gracias. Su reserva se ha realizado correctamente.
            </p>
            <p className="text-sm text-muted-foreground">
              {done.when}, a las {done.time}, para {done.pax}{" "}
              {done.pax === 1 ? "comensal" : "comensales"}.
            </p>
            <p className="text-sm">
              {done.mailSent
                ? done.sameDay
                  ? "Le enviamos un correo con la reserva confirmada."
                  : "Le enviamos un correo con los datos de la reserva. El día de la reserva le escribiremos para confirmarla."
                : "La reserva queda guardada. Si no le llega un correo, el local ya tiene sus datos."}
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="fecha">Fecha</Label>
                <Input
                  id="fecha"
                  type="date"
                  required
                  min={todayISODate()}
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pax">Comensales</Label>
                <select
                  id="pax"
                  className="h-9 rounded-lg border border-input bg-transparent px-2"
                  value={pax}
                  onChange={(event) => setPax(Number(event.target.value))}
                >
                  {Array.from({ length: 20 }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">Hora</p>
              {loading ? (
                <p className="text-sm text-muted-foreground">Buscando horas...</p>
              ) : slots.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Este día el local no admite reserva online.
                </p>
              ) : (
                <div className="grid gap-2">
                  {slots.every((slot) => slot.reason === "capacity") && (
                    <p className="text-sm text-muted-foreground">
                      No hay mesas para {pax} {pax === 1 ? "comensal" : "comensales"}. Las horas siguen a la vista, pero no se puede reservar.
                    </p>
                  )}
                  {notices.map((notice) => (
                    <p key={notice} className="text-sm text-[var(--ink)]">
                      {notice}
                    </p>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    {slots.map((slot) => (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!slot.available}
                        aria-pressed={time === slot.time}
                        title={
                          slot.reason === "capacity"
                            ? "No hay mesa para esa capacidad"
                            : slot.reason === "busy"
                              ? "Esa hora ya no tiene mesa libre"
                              : slot.reason === "phone"
                                ? "Solo por teléfono"
                                : slot.time
                        }
                        onClick={() => setTime(slot.time)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-sm",
                          time === slot.time && slot.available
                            ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                            : "border-[var(--line)] bg-white",
                          !slot.available && "cursor-not-allowed border-dashed text-muted-foreground",
                        )}
                      >
                        {slot.time}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nombre">Nombre</Label>
              <Input id="nombre" required value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="telefono">Teléfono</Label>
                <Input id="telefono" value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="correo">Correo</Label>
                <Input
                  id="correo"
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="notas">Anotaciones</Label>
              <Textarea id="notas" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </div>
            <Button type="submit" disabled={busy || !time}>
              {busy ? "Reservando..." : "Reservar"}
            </Button>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
