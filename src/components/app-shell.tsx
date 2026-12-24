"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Settings,
  Settings2,
  Users,
  X,
} from "lucide-react";
import { BarGate } from "@/components/bar-gate";
import { ConfigDayPicker } from "@/components/config-day-picker";
import { FloorPlan } from "@/components/floor-plan";
import { OnlineSettings } from "@/components/online-settings";
import { ReservationForm } from "@/components/reservation-form";
import { Waitlist } from "@/components/waitlist";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRestaurantData } from "@/hooks/use-restaurant-data";
import {
  currentServiceShift,
  shiftForTime,
  shiftISODate,
  todayISODate,
  type ServiceShift,
} from "@/lib/time";
import type { DiningTable, Reservation, ReservationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AppShell() {
  const [shift, setShift] = useState<ServiceShift>(currentServiceShift);
  const {
    date,
    setDate,
    venueId,
    setVenueId,
    venueReady,
    leaveVenue,
    floor,
    reservations,
    loading,
    error,
    refresh,
  } = useRestaurantData(shift);
  const originalTables = useMemo(
    () =>
      (floor?.tables ?? [])
        .filter((table) => !table.service_date)
        .map(
          (table): DiningTable => ({
            ...table,
            daily_x: null,
            daily_y: null,
            daily_group_id: null,
            daily_orientation: null,
          }),
        ),
    [floor],
  );

  const [editing, setEditing] = useState<Reservation | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingTableId, setCreatingTableId] = useState<string | null>(null);
  const [mailNotice, setMailNotice] = useState<string | null>(null);
  const [combosOpen, setCombosOpen] = useState(false);
  const [comboTables, setComboTables] = useState<string[]>([]);
  const [mainTab, setMainTab] = useState("plano");
  const [configTab, setConfigTab] = useState("plano");
  const reminded = useRef(false);

  useEffect(() => {
    setEditing(null);
    setCreating(false);
    setCreatingTableId(null);
  }, [venueId]);

  useEffect(() => {
    if (!venueId || reminded.current) return;
    reminded.current = true;
    void fetch("/api/online/reminders", { method: "POST" });
  }, [venueId]);

  if (!venueReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">
        Cargando...
      </div>
    );
  }

  if (!venueId) {
    return <BarGate onEnter={setVenueId} />;
  }

  function toggleComboTable(id: string) {
    setComboTables((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function closeCombos() {
    setCombosOpen(false);
    setComboTables([]);
  }

  const comboPick = combosOpen
    ? { selectedIds: comboTables, onToggle: toggleComboTable }
    : undefined;

  const inShift = reservations.filter(
    (reservation) => shiftForTime(reservation.reservation_time) === shift,
  );
  const coverRows: Array<{
    status: ReservationStatus;
    label: string;
    detail: string;
    tone: string;
  }> = [
    {
      status: "confirmed",
      label: "Reservados",
      detail: "Por llegar",
      tone: "bg-[var(--status-confirmed)]/80 text-[var(--status-confirmed-text)]",
    },
    {
      status: "arrived",
      label: "Han llegado",
      detail: "En sala",
      tone: "bg-[var(--status-arrived)]/80 text-[var(--status-arrived-text)]",
    },
    {
      status: "completed",
      label: "Se han ido",
      detail: "Ya salieron",
      tone: "bg-[var(--status-done)] text-[var(--status-done-text)]",
    },
    {
      status: "cancelled",
      label: "Canceladas",
      detail: "Anuladas",
      tone: "bg-[var(--status-cancelled)] text-[var(--status-cancelled-text)]",
    },
    {
      status: "no_show",
      label: "No show",
      detail: "No vinieron",
      tone: "bg-amber-100 text-amber-950",
    },
  ];
  const covers = coverRows.map((row) => {
    const rows = inShift.filter((reservation) => reservation.status === row.status);
    return {
      ...row,
      count: rows.length,
      pax: rows.reduce((sum, reservation) => sum + reservation.pax, 0),
    };
  });
  const servicePax = covers
    .filter((row) =>
      row.status === "confirmed" ||
      row.status === "arrived" ||
      row.status === "completed",
    )
    .reduce((sum, row) => sum + row.pax, 0);

  return (
    <div className="relative min-h-dvh overflow-x-hidden overflow-y-auto">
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
              {floor?.venue.name ?? "Reservas y plano del salón"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={leaveVenue}>
              Cambiar de bar
            </Button>
            <div className="flex overflow-hidden rounded-full border border-[var(--line)] bg-white text-sm">
              <button
                type="button"
                aria-pressed={shift === "day"}
                onClick={() => setShift("day")}
                className={cn(
                  "px-3 py-1.5",
                  shift === "day" ? "bg-[var(--brand)] text-white" : "text-[var(--ink)]",
                )}
              >
                Día
              </button>
              <button
                type="button"
                aria-pressed={shift === "night"}
                onClick={() => setShift("night")}
                className={cn(
                  "px-3 py-1.5",
                  shift === "night" ? "bg-[var(--brand)] text-white" : "text-[var(--ink)]",
                )}
              >
                Noche
              </button>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-[var(--line)] bg-white px-1.5 py-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Día anterior"
                onClick={() => setDate(shiftISODate(date, -1))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <CalendarDays className="size-4 text-[var(--brand)]" />
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Día siguiente"
                onClick={() => setDate(shiftISODate(date, 1))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
            <Button
              type="button"
              onClick={() => {
                setMailNotice(null);
                setCreatingTableId(null);
                setCreating(true);
              }}
              className="gap-1.5"
            >
              <Plus className="size-4" />
              Nueva reserva
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCombosOpen(true);
                setMainTab((tab) => (tab === "listado" ? "plano" : tab));
              }}
              aria-pressed={combosOpen}
              className="gap-1.5"
            >
              <Settings2 className="size-4" />
              Combinaciones
            </Button>
          </div>
        </div>
      </header>

      {mailNotice && (
        <p
          className="mx-auto w-full max-w-7xl px-4 pt-3 text-sm text-destructive sm:px-6"
          role="alert"
        >
          {mailNotice}
        </p>
      )}

      <main className="mx-auto grid w-full min-w-0 max-w-7xl gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="order-1 min-h-[70dvh] w-full min-w-0 max-w-full overflow-hidden rounded-3xl border border-[var(--line)] bg-white/75 p-3 shadow-sm backdrop-blur sm:p-4 lg:order-none lg:col-start-1 lg:row-start-1 lg:row-span-2">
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
            <Tabs value={mainTab} onValueChange={setMainTab} className="flex h-full min-h-0 w-full min-w-0 flex-col">
              <TabsList className="mb-3 grid w-full grid-cols-2 sm:grid-cols-4 sm:w-auto sm:inline-grid">
                <TabsTrigger value="plano" className="gap-1.5">
                  <LayoutGrid className="size-4" />
                  Plano
                </TabsTrigger>
                <TabsTrigger value="listado" className="gap-1.5">
                  <List className="size-4" />
                  Listado
                </TabsTrigger>
                <TabsTrigger value="espera" className="gap-1.5">
                  <Users className="size-4" />
                  Lista de espera
                </TabsTrigger>
                <TabsTrigger value="config" className="gap-1.5">
                  <Settings className="size-4" />
                  Configuración
                </TabsTrigger>
              </TabsList>
              <TabsContent value="plano" className="mt-0 min-h-0 w-full min-w-0 flex-1 data-[state=inactive]:hidden">
                <FloorPlan
                  rooms={floor.rooms}
                  tables={floor.tables}
                  fixtures={floor.fixtures}
                  reservations={reservations}
                  variant="day"
                  date={date}
                  onRefresh={refresh}
                  venueId={venueId ?? floor.venue.id}
                  comboPick={comboPick}
                  onModifyReservation={setEditing}
                  onReserveTable={(tableId) => {
                    setMailNotice(null);
                    setCreatingTableId(tableId);
                    setCreating(true);
                  }}
                  shift={shift}
                  blockedTableIds={floor.blocked_table_ids}
                  foreverBlockedIds={floor.forever_blocked_ids}
                />
              </TabsContent>
              <TabsContent value="config" className="mt-0 min-h-0 w-full min-w-0 flex-1 overflow-auto data-[state=inactive]:hidden">
                <div className="grid min-w-0 max-w-full gap-4">
                  <ConfigDayPicker
                    today={todayISODate()}
                    date={date}
                    onDateChange={setDate}
                  />
                  <Tabs value={configTab} onValueChange={setConfigTab} className="flex min-h-0 w-full min-w-0 max-w-full flex-col">
                    <TabsList className="mb-3 grid !h-auto min-h-8 w-full min-w-0 max-w-full grid-cols-2 gap-1 sm:grid-cols-4">
                      <TabsTrigger value="plano" className="h-auto min-w-0 whitespace-normal px-2 py-1.5 leading-tight">
                        Plano
                      </TabsTrigger>
                      <TabsTrigger value="dias" className="h-auto min-w-0 whitespace-normal px-2 py-1.5 leading-tight">
                        Días y turnos
                      </TabsTrigger>
                      <TabsTrigger value="corte" className="h-auto min-w-0 whitespace-normal px-2 py-1.5 leading-tight">
                        Hora máxima de reserva
                      </TabsTrigger>
                      <TabsTrigger value="online" className="h-auto min-w-0 whitespace-normal px-2 py-1.5 leading-tight">
                        Reservas online
                      </TabsTrigger>
                    </TabsList>
                    <TabsContent value="plano" className="mt-0 min-h-[68dvh] min-w-0 max-w-full data-[state=inactive]:hidden">
                      <FloorPlan
                        rooms={floor.rooms}
                        tables={originalTables}
                        fixtures={floor.fixtures}
                        reservations={reservations}
                        variant="config"
                        onRefresh={refresh}
                        venueId={venueId ?? floor.venue.id}
                        comboPick={comboPick}
                      />
                    </TabsContent>
                    <TabsContent value="dias" className="mt-0 min-w-0 max-w-full data-[state=inactive]:hidden">
                      <OnlineSettings
                        tables={originalTables}
                        foreverBlockedIds={floor.forever_blocked_ids}
                        onChanged={refresh}
                        section="days"
                        date={date}
                      />
                    </TabsContent>
                    <TabsContent value="corte" className="mt-0 min-w-0 max-w-full data-[state=inactive]:hidden">
                      <OnlineSettings
                        tables={originalTables}
                        foreverBlockedIds={floor.forever_blocked_ids}
                        onChanged={refresh}
                        section="cutoff"
                        date={date}
                      />
                    </TabsContent>
                    <TabsContent value="online" className="mt-0 min-w-0 max-w-full data-[state=inactive]:hidden">
                      <OnlineSettings
                        tables={originalTables}
                        foreverBlockedIds={floor.forever_blocked_ids}
                        onChanged={refresh}
                        section="online"
                        date={date}
                      />
                    </TabsContent>
                  </Tabs>
                </div>
              </TabsContent>
              <TabsContent value="listado" className="mt-0 min-h-0 flex-1 space-y-3 data-[state=inactive]:hidden">
                <ReservationList
                  reservations={reservations}
                  date={date}
                  onRefresh={refresh}
                  onEdit={setEditing}
                  shift={shift}
                />
              </TabsContent>
              <TabsContent value="espera" className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
                <Waitlist date={date} />
              </TabsContent>
            </Tabs>
          ) : null}
        </section>

          <div className="order-4 rounded-3xl border border-[var(--line)] bg-white/80 p-4 shadow-sm backdrop-blur lg:order-none lg:col-start-2 lg:row-start-1">
            <h2 className="font-[family-name:var(--font-display)] text-lg text-[var(--ink)]">
              Resumen del día
            </h2>
            <p className="text-xs text-muted-foreground">
              {shift === "night" ? "Noche" : "Día"} · comensales
            </p>
            <div className="mt-3 space-y-1.5">
              {covers.map((row) => (
                <div
                  key={row.status}
                  className={cn(
                    "flex items-center justify-between rounded-2xl px-3 py-2",
                    row.tone,
                  )}
                >
                  <div>
                    <div className="text-sm font-medium">{row.label}</div>
                    <div className="text-[11px] opacity-80">
                      {row.detail} · {row.count}{" "}
                      {row.count === 1 ? "reserva" : "reservas"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-semibold leading-none">
                      {row.pax}
                    </div>
                    <div className="text-[10px]">comensales</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-[var(--ink)]">
              <span className="text-lg font-semibold">{servicePax}</span>{" "}
              comensales en este turno: por llegar, en sala y los que ya se han
              ido.
            </p>
          </div>

      </main>

      <Dialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);
          if (!open) setCreatingTableId(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nueva reserva</DialogTitle>
          </DialogHeader>
          {floor && creating && (
            <ReservationForm
              date={date}
              tables={floor.tables}
              combinations={floor.combinations}
              venueId={venueId ?? floor.venue.id}
              onCreated={async (info) => {
                setMailNotice(info?.mailWarning ?? null);
                await refresh();
              }}
              onClose={() => {
                setCreating(false);
                setCreatingTableId(null);
              }}
              reservations={reservations}
              serviceShift={shift}
              onTimeChange={(value) => {
                setShift(shiftForTime(value));
              }}
              blockedTableIds={floor.blocked_table_ids}
              defaultTableIds={creatingTableId ? [creatingTableId] : undefined}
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
              combinations={floor.combinations}
              venueId={venueId ?? floor.venue.id}
              onCreated={async () => {
                await refresh();
              }}
              initial={editing}
              onClose={() => setEditing(null)}
              reservations={reservations}
            />
          )}
        </DialogContent>
      </Dialog>

      {combosOpen && floor && (
        <aside className="fixed inset-y-0 right-0 z-40 flex h-dvh w-[min(92vw,28rem)] flex-col overflow-y-auto overscroll-contain border-l border-[var(--line)] bg-white p-4 shadow-xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 className="font-[family-name:var(--font-display)] text-lg text-[var(--ink)]">
              Combinaciones
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={closeCombos}
              aria-label="Cerrar combinaciones"
            >
              <X className="size-4" />
            </Button>
          </div>
          <CombinationsPanel
            combinations={floor.combinations}
            tables={originalTables}
            rooms={floor.rooms}
            venueId={venueId ?? floor.venue.id}
            onRefresh={refresh}
            selected={comboTables}
            onToggle={toggleComboTable}
            onClearSelection={() => setComboTables([])}
          />
        </aside>
      )}
    </div>
  );
}
