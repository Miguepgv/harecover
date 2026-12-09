# Harecover

Gestión de reservas de restaurante: plano editable, combinaciones de mesas por comensales y listado del día.

## Stack recomendado

| Pieza | Uso |
| --- | --- |
| **Supabase** | Postgres persistente (móvil + ordenador) |
| **GitHub** | Código fuente |
| **Vercel** | Hosting de la app Next.js |

En local, sin `DATABASE_URL`, usa una base en memoria (PGlite) con plano en blanco (creas salones y mesas tú).

## 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Pulsa el botón **Connect** (arriba en el dashboard) o ve a **Project Settings → Database**.
3. Copia la URI del **Connection pooling** (modo *Transaction*, puerto `6543`).
4. Añade `?pgbouncer=true` al final si no viene.

Aplica el esquema:

```bash
export DATABASE_URL="postgresql://...pooler.supabase.com:6543/postgres?pgbouncer=true"
npm run migrate
npm run seed   # opcional: salón de ejemplo
```

En producción, la app también aplica migraciones pendientes al arrancar (si `DATABASE_URL` está en Vercel).

Si el plano no carga o falta multi-bar, pega en el **SQL Editor** de Supabase (en orden) y pulsa **Run**:

1. `migrations/001_init.sql`
2. `migrations/002_venues.sql`

## 2. GitHub + Vercel

1. Sube este repo a GitHub.
2. En [vercel.com](https://vercel.com) → **Add New Project** → importa el repo.
3. Framework: **Next.js**.
4. En **Environment Variables** añade:

| Variable | Valor |
| --- | --- |
| `DATABASE_URL` | URI de Supabase (pooler) |
| `STAFF_ACCESS_CODE` | Código/PIN del personal |
| `AUTH_COOKIE_SECRET` | (opcional) cadena larga aleatoria |

5. Deploy. Abre la URL de Vercel e introduce el código de acceso.

## 3. Desarrollo local

```bash
npm install
cp .env.example .env.local
# Rellena DATABASE_URL y STAFF_ACCESS_CODE para probar contra Supabase.
npm run dev
```

Abre [http://127.0.0.1:3847](http://127.0.0.1:3847).

`npm run dev` deja el servidor en marcha y hace `git pull` cada ~8 s
cuando no tienes cambios locales sin commit, así los pushes del agente
recargan solos. Sin auto-pull: `npm run dev:plain`. Actualizar a mano:
`npm run actualizar` o doble clic en `actualizar.cmd`.

## Funciones

- Reservas: nombre, hora, teléfono, pax, preferencia de mesa, anotaciones
- Plano multi-salón: crear/mover mesas, juntar/separar combinaciones
- Sugerencia y asignación automática por número de comensales
- Pestañas **Plano** / **Listado** con filtros y orden
- Estado **Ha llegado** (cambia color en plano y listado)
- Pantalla de acceso con `STAFF_ACCESS_CODE` en producción

## Scripts

```bash
npm run dev         # desarrollo + pull automático desde GitHub
npm run dev:plain   # desarrollo sin auto-pull
npm run actualizar  # solo git pull
npm run build       # build + migrate
npm run migrate     # solo migraciones (necesita DATABASE_URL)
npm run seed        # datos de ejemplo en Supabase vacío
```
