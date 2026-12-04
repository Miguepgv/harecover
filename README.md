# MesaLista

Gestión de reservas de restaurante: plano editable, combinaciones de mesas por comensales y listado del día.

## Stack recomendado

| Pieza | Uso |
| --- | --- |
| **Supabase** | Postgres persistente (móvil + ordenador) |
| **GitHub** | Código fuente |
| **Vercel** | Hosting de la app Next.js |

En local, sin `DATABASE_URL`, usa una base en memoria (PGlite) con datos de ejemplo.

## 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Ve a **Project Settings → Database**.
3. Copia la URI del **Connection pooling** (modo *Transaction*, puerto `6543`).
4. Añade `?pgbouncer=true` al final si no viene.

Aplica el esquema:

```bash
export DATABASE_URL="postgresql://...pooler.supabase.com:6543/postgres?pgbouncer=true"
npm run migrate
npm run seed   # opcional: salón de ejemplo
```

## 2. GitHub + Vercel

1. Sube este repo a GitHub (o conecta el remoto que ya tengas).
2. En [vercel.com](https://vercel.com) → **Add New Project** → importa el repo.
3. Framework: **Next.js** (autodetectado).
4. En **Environment Variables** añade:

| Variable | Valor |
| --- | --- |
| `DATABASE_URL` | URI de Supabase (pooler) |
| `STAFF_ACCESS_CODE` | Código/PIN del personal (ej. el del salón) |
| `AUTH_COOKIE_SECRET` | (opcional) cadena larga aleatoria |

5. Deploy. Abre la URL de Vercel, introduce el código de acceso y listo.

Las migraciones se ejecutan en el `build` (`npm run build` → `node scripts/migrate.mjs`).

## 3. Desarrollo local

```bash
npm install
cp .env.example .env.local
# Rellena DATABASE_URL y STAFF_ACCESS_CODE si quieres probar contra Supabase.
# Si dejas DATABASE_URL vacío, arranca con datos de ejemplo en memoria.
npm run dev
```

Abre [http://127.0.0.1:3847](http://127.0.0.1:3847).

## Funciones

- Reservas: nombre, hora, teléfono, pax, preferencia de mesa, anotaciones
- Plano multi-salón: crear/mover mesas, juntar/separar combinaciones
- Sugerencia y asignación automática por número de comensales
- Pestañas **Plano** / **Listado** con filtros y orden
- Estado **Ha llegado** (cambia color en plano y listado)
- Pantalla de acceso con `STAFF_ACCESS_CODE` en producción

## Scripts

```bash
npm run dev       # desarrollo
npm run build     # build + migrate
npm run migrate   # solo migraciones (necesita DATABASE_URL)
npm run seed      # datos de ejemplo en Supabase vacío
```
