"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Venue } from "@/lib/types";

type VenueGate = Venue & { has_password: boolean };

export function BarGate({ onEnter }: { onEnter: (venueId: string) => void }) {
  const [venues, setVenues] = useState<VenueGate[]>([]);
  const [picked, setPicked] = useState<VenueGate | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/venues");
        const body = (await res.json()) as { venues?: VenueGate[]; error?: string };
        if (!res.ok) throw new Error(body.error || "No se pudieron cargar los bares");
        if (!cancelled) setVenues(body.venues ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No se pudieron cargar los bares");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enterBar(event: React.FormEvent) {
    event.preventDefault();
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venue_id: picked.id, password }),
      });
      const body = (await res.json()) as Venue & { error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo entrar");
      onEnter(body.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo entrar");
      setBusy(false);
    }
  }

  async function createBar(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password }),
      });
      const body = (await res.json()) as Venue & { error?: string };
      if (!res.ok) throw new Error(body.error || "No se pudo crear el bar");
      onEnter(body.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el bar");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--wash)] px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-white/90 p-6 shadow-sm backdrop-blur">
        <p className="font-[family-name:var(--font-display)] text-3xl text-[var(--brand)]">
          Harecover
        </p>
        {picked ? (
          <form onSubmit={enterBar} className="mt-4 grid gap-3">
            <h1 className="text-lg font-medium text-[var(--ink)]">{picked.name}</h1>
            <p className="text-sm text-muted-foreground">
              {picked.has_password
                ? "Escribe la contraseña de este bar."
                : "Elige la contraseña de este bar. A partir de ahora hará falta para entrar."}
            </p>
            <div className="grid gap-2">
              <Label htmlFor="clave-bar">Contraseña</Label>
              <Input
                id="clave-bar"
                type="password"
                autoComplete={picked.has_password ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={4}
                maxLength={80}
                required
              />
            </div>
            <Button type="submit" disabled={busy || password.trim().length < 4}>
              {busy
                ? "Entrando..."
                : picked.has_password
                  ? "Entrar"
                  : "Guardar y entrar"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPicked(null);
                setPassword("");
                setError(null);
              }}
            >
              Volver
            </Button>
          </form>
        ) : (
          <>
            <h1 className="mt-2 text-lg font-medium text-[var(--ink)]">Elige el bar</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Cada bar se abre con su contraseña. Dentro solo se ve su plano, sus reservas y sus combinaciones.
            </p>
            {loading ? (
              <p className="mt-6 text-sm text-muted-foreground">Cargando bares...</p>
            ) : (
              <div className="mt-5 grid gap-2">
                {venues.map((venue) => (
                  <Button
                    key={venue.id}
                    type="button"
                    variant="outline"
                    className="h-11 justify-start rounded-2xl"
                    onClick={() => {
                      setPicked(venue);
                      setPassword("");
                      setError(null);
                    }}
                  >
                    {venue.name}
                  </Button>
                ))}
              </div>
            )}
            <form onSubmit={createBar} className="mt-6 grid gap-2 border-t border-[var(--line)] pt-5">
              <Label htmlFor="nuevo-bar">Nuevo bar</Label>
              <Input
                id="nuevo-bar"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nombre del bar"
                maxLength={80}
              />
              <Label htmlFor="clave-nueva">Contraseña del bar</Label>
              <Input
                id="clave-nueva"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 4 caracteres"
                minLength={4}
                maxLength={80}
              />
              <Button
                type="submit"
                disabled={busy || !name.trim() || password.trim().length < 4}
              >
                {busy ? "Creando..." : "Crear y entrar"}
              </Button>
            </form>
          </>
        )}
        {error && (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
