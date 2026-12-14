"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function ConfirmReservationPage() {
  const params = useParams<{ token: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    venue?: string;
    guest_name?: string;
    fecha?: string;
    time?: string;
  } | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/confirm/${params.token}`, { method: "POST" });
      const body = (await res.json()) as {
        error?: string;
        venue?: string;
        guest_name?: string;
        fecha?: string;
        time?: string;
      };
      if (!res.ok) throw new Error(body.error || "No se pudo confirmar");
      setDone(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo confirmar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--wash)] px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-white/90 p-6 shadow-sm">
        <p className="font-[family-name:var(--font-display)] text-3xl text-[var(--brand)]">
          {done?.venue || "Harecover"}
        </p>
        {done ? (
          <div className="mt-3 grid gap-2 text-sm">
            <h1 className="text-lg font-medium">Reserva confirmada</h1>
            <p>
              {done.guest_name}, el {done.fecha} a las {done.time}.
            </p>
          </div>
        ) : (
          <div className="mt-3 grid gap-3">
            <h1 className="text-lg font-medium">Confirma tu reserva</h1>
            <p className="text-sm text-muted-foreground">
              Al confirmar, en el local verán que vienes.
            </p>
            <Button type="button" onClick={() => void confirm()} disabled={busy}>
              {busy ? "Confirmando..." : "Confirmo la reserva"}
            </Button>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
