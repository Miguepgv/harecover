"use client";

import { useState } from "react";
import { CalendarDays, LayoutGrid, List, Plus, Settings2 } from "lucide-react";
import { FloorPlan } from "@/components/floor-plan";
import { ReservationForm } from "@/components/reservation-form";
import { ReservationList } from "@/components/reservation-list";
import { CombinationsPanel } from "@/components/combinations-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRestaurantData } from "@/hooks/use-restaurant-data";
import type { Reservation } from "@/lib/types";

export function AppShell() {
  const {
    date,
    setDate,
    venueId,
    setVenueId,
    venues,
    floor,
    reservations,
    loading,
    error,
    refresh,
  } = useRestaurantData();

  const [editMode, setEditMode] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<Reservation | null>(null);
  const [combosOpen, setCombosOpen] = useState(false);
  const [mainTab, setMainTab] = useState("plano");

  const arrivedCount = reservations.filter((r) => r.status === "arrived").length;
  const confirmedCount = reservations.filter(
    (r) => r.status === "confirmed",
  ).length;

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[var(--wash)]" />
        <div className="absolute -left-24 top-0 h-72 w-72 rounded-full bg-[var(--blob-a)] blur-3xl" />
        <div className="absolute right-0 top-40 h-80 w-80 rounded-full bg-[var(--blob-b)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--ink) 12%, transparent) 1px, transparent 0)",
            backgroundSize: "22px 22px",
          }}
        />
      </div>

      <header className="border-b border-[var(--line)]/80 bg-white/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="font-[family-name:var(--font-display)] text-2xl tracking-tight text-[var(--brand)] sm:text-3xl">
              Harecover
            </p>
            <p className="text-sm text-muted-foreground">
              Reservas y plano del salón
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {venues.length > 0 && (
              <select
                value={venueId ?? floor?.venue.id ?? ""}
                onChange={(e) => setVenueId(e.target.value)}
                className="h-9 rounded-full border border-[var(--line)] bg-white px-3 text-sm"
                aria-label="Bar"
              >
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white px-3 py-1.5">
              <CalendarDays className="size-4 text-[var(--brand)]" />
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              />
            </div>
            <Button type="button" onClick={() => setNewOpen(true)} className="gap-1.5">
              <Plus className="size-4" />
              Nueva reserva
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCombosOpen(true)}
              className="gap-1.5"
            >
              <Settings2 className="size-4" />
              Combinaciones
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[1fr_300px]">
        <section className="min-h-[70dvh] rounded-3xl border border-[var(--line)] bg-white/75 p-3 shadow-sm backdrop-blur sm:p-4">
          {loading && !floor ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              Cargando salón y reservas...
            </div>
          ) : error ? (
            <div className="flex h-64 flex-col items-center justify-center gap-3 px-4 text-center text-sm">
              <p className="max-w-lg text-destructive">{error}</p>
              <Button type="button" onClick={() => void refresh()}>
                Reintentar
              </Button>
            </div>
          ) : floor ? (
            <Tabs value={mainTab} onValueChange={setMainTab} className="flex h-full min-h-0 flex-col">
              <TabsList className="mb-3 grid w-full grid-cols-2 sm:w-auto sm:inline-grid">
                <TabsTrigger value="plano" className="gap-1.5">
                  <LayoutGrid className="size-4" />
                  Plano
                </TabsTrigger>
                <TabsTrigger value="listado" className="gap-1.5">
                  <List className="size-4" />
                  Listado
                </TabsTrigger>
              </TabsList>
              <TabsContent value="plano" className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
                <FloorPlan
                  rooms={floor.rooms}
                  tables={floor.tables}
                  combinations={floor.combinations}
                  reservations={reservations}
                  editMode={editMode}
                  onToggleEdit={() => setEditMode((v) => !v)}
                  onRefresh={refresh}
                  venueId={venueId ?? floor.venue.id}
                />
              </TabsContent>
              <TabsContent value="listado" className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
                <ReservationList
                  reservations={reservations}
                  onRefresh={refresh}
                  onEdit={setEditing}
                />
              </TabsContent>
            </Tabs>
          ) : null}
        </section>

        <aside className="space-y-4">
          <div className="rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm backdrop-blur">
            <h2 className="font-[family-name:var(--font-display)] text-lg text-[var(--ink)]">
              Resumen del día
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-[var(--status-confirmed)]/70 p-3">
                <div className="text-2xl font-semibold text-[var(--status-confirmed-text)]">
                  {confirmedCount}
                </div>
                <div className="text-xs text-[var(--status-confirmed-text)]">
                  Por llegar
                </div>
              </div>
              <div className="rounded-2xl bg-[var(--status-arrived)]/70 p-3">
                <div className="text-2xl font-semibold text-[var(--status-arrived-text)]">
                  {arrivedCount}
                </div>
                <div className="text-xs text-[var(--status-arrived-text)]">
                  En sala
                </div>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              Al marcar <strong>Ha llegado</strong>, la reserva cambia de color
              en el listado y en el plano.
            </p>
          </div>

          <div className="hidden rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm backdrop-blur lg:block">
            <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg">
              Nueva reserva rápida
            </h2>
            {floor && (
              <ReservationForm
                date={date}
                tables={floor.tables}
                venueId={venueId ?? floor.venue.id}
                onCreated={refresh}
              />
            )}
          </div>
        </aside>
      </main>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva reserva</DialogTitle>
          </DialogHeader>
          {floor && (
            <ReservationForm
              date={date}
              tables={floor.tables}
              venueId={venueId ?? floor.venue.id}
              onCreated={refresh}
              onClose={() => setNewOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Editar reserva</DialogTitle>
          </DialogHeader>
          {floor && editing && (
            <ReservationForm
              date={date}
              tables={floor.tables}
              venueId={venueId ?? floor.venue.id}
              onCreated={refresh}
              initial={editing}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Sheet open={combosOpen} onOpenChange={setCombosOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Configuración de combinaciones</SheetTitle>
          </SheetHeader>
          <div className="mt-4">
            {floor && (
              <CombinationsPanel
                combinations={floor.combinations}
                tables={floor.tables}
                rooms={floor.rooms}
                venueId={venueId ?? floor.venue.id}
                onRefresh={refresh}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
