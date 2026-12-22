"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

export default function ConfirmReservationPage() {
  const params = useParams<{ token: string }>();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    venue?: string;
    guest_name?: string;
    fecha?: string;
    time?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/public/confirm/${params.token}`, {
          method: "POST",
        });
        const body = (await res.json()) as {
          error?: string;
          venue?: string;
          guest_name?: string;
          fecha?: string;
          time?: string;
        };
        if (!res.ok) throw new Error(body.error || "No se pudo confirmar");
        if (!cancelled) setDone(body);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "No se pudo confirmar");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params.token]);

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
        ) : error ? (
          <p className="mt-3 text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Confirmando la reserva...</p>
        )}
      </div>
    </div>
  );
}
