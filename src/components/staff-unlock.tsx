"use client";

import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function StaffUnlock({ onUnlocked }: { onUnlocked: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        setError("Código incorrecto");
        return;
      }
      onUnlocked();
    } catch {
      setError("No se pudo iniciar sesión");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--wash)] px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl border border-[var(--line)] bg-white/90 p-6 shadow-sm backdrop-blur"
      >
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-[var(--brand)] text-white">
          <LockKeyhole className="size-6" />
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl text-[var(--brand)]">
          MesaLista
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Introduce el código del personal para gestionar reservas.
        </p>
        <div className="mt-5 grid gap-1.5">
          <Label htmlFor="staff-code">Código de acceso</Label>
          <Input
            id="staff-code"
            type="password"
            autoComplete="current-password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Código del salón"
            required
          />
        </div>
        {error && (
          <p className="mt-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="mt-4 w-full" disabled={busy || !code}>
          {busy ? "Entrando..." : "Entrar"}
        </Button>
      </form>
    </div>
  );
}
