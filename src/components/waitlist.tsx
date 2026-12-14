"use client";

import { useEffect, useState } from "react";
import { Phone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type WaitEntry = {
  id: string;
  guest_name: string;
  phone: string | null;
  pax: number;
  notes: string | null;
};

export function Waitlist({ date }: { date: string }) {
  const [entries, setEntries] = useState<WaitEntry[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pax, setPax] = useState("2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/waitlist?date=${date}`);
      const body = (await res.json()) as { entries?: WaitEntry[] };
      if (!cancelled && res.ok) setEntries(body.entries ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, guest_name: name, phone, pax: Number(pax) }),
      });
      const body = (await res.json()) as { entry?: WaitEntry; error?: string };
      if (!res.ok || !body.entry) throw new Error(body.error || "No se pudo apuntar");
      setEntries((current) => [...current, body.entry!]);
      setName("");
      setPhone("");
      setPax("2");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo apuntar");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setEntries((current) => current.filter((entry) => entry.id !== id));
    await fetch(`/api/waitlist/${id}`, { method: "DELETE" });
  }

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white/80 p-3">
      <h3 className="text-sm font-semibold text-[var(--ink)]">Lista de espera</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Quien espera mesa hoy. El teléfono llama directo.
      </p>
      <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nombre"
          required
          className="w-36"
        />
        <Input
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Teléfono"
          inputMode="tel"
          className="w-32"
        />
        <Input
          value={pax}
          onChange={(event) => setPax(event.target.value.replace(/\D/g, "").slice(0, 2))}
          inputMode="numeric"
          aria-label="Comensales"
          className="w-16"
        />
        <Button type="submit" size="sm" disabled={busy}>
          Apuntar
        </Button>
      </form>
      {error && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 grid gap-2">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nadie en espera.</p>
        ) : (
          entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-sm"
            >
              <p>
                <span className="font-medium">{entry.guest_name}</span>
                <span className="text-muted-foreground"> · {entry.pax}</span>
              </p>
              <div className="flex items-center gap-2">
                {entry.phone && (
                  <a
                    href={`tel:${entry.phone.replace(/[^\d+]/g, "")}`}
                    className="inline-flex items-center gap-1 font-medium underline"
                  >
                    <Phone className="size-3.5" />
                    {entry.phone}
                  </a>
                )}
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Quitar a ${entry.guest_name}`}
                  onClick={() => void remove(entry.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
