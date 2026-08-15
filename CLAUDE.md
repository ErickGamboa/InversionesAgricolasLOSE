# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start development server
npm run build    # Build for production
npm run lint     # Run ESLint
```

No test suite is configured.

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
```

Optional, only for the exchange-rate cron (`/api/tipos-cambio/sync`):

```
SUPABASE_SERVICE_ROLE_KEY   # required by the cron: it runs without a user session,
                            # so it cannot pass the admin-only RLS write policy
CRON_SECRET                 # Vercel sends it as `Authorization: Bearer <value>`
BCCR_EMAIL                  # registered at the BCCR; enables historical backfill
BCCR_TOKEN
BCCR_NOMBRE                 # optional, defaults to the company name
```

Without `BCCR_EMAIL`/`BCCR_TOKEN` the sync falls back to Hacienda's public
endpoint, which only returns the current day — enough for the daily cron, not
enough to backfill.

## Architecture

**Stack**: Next.js 16 (App Router), React 19, TypeScript, Supabase, Tailwind CSS v4, shadcn/ui, SWR.

This is a pineapple operations management system for an agricultural company in Costa Rica. The UI language is Spanish and numbers are formatted in `es-CR` locale (Costa Rican colones, CRC).

### Supabase Clients

Two separate clients must be used depending on context:
- `lib/supabase/server.ts` — for Server Components and Server Actions (uses `cookies()`)
- `lib/supabase/client.ts` — for Client Components (browser client)

Never put the server client in a global variable; always instantiate it inside the function.

### Auth & Session

`middleware.ts` calls `updateSession` (`lib/supabase/proxy.ts`) on every request to refresh the Supabase session cookie. It also redirects unauthenticated users from `/dashboard/*` to `/auth/login`. `app/dashboard/layout.tsx` performs a secondary server-side auth check and redirects as well.

### Role System

Three roles: `admin`, `operario` and `chofer`. The role is stored in the `perfiles` table (column `rol`) linked to the Supabase auth user by `id`.

`lib/permissions.ts` is the **single source of truth**: `MODULE_ROLES` (module → allowed roles), `ROLE_HOME` (each role's landing page, used by every redirect), `ROLE_LABELS`, and the `hasAccess`/`homeForRole` helpers. When you add a module, add it to `MODULE_ROLES` first — the sidebar and every guard read from it.

- `hooks/use-user-role.ts` — fetches the role client-side; exposes `{ role, loading, isAdmin, isOperario, isChofer }`
- `hooks/use-role-guard.ts` — `useRoleGuard(allowedRoles)` → `{ allowed, loading, role }`; redirects to `ROLE_HOME[role]` when not allowed. Use it in Client Component pages and gate data fetching on `allowed` (SWR key `allowed ? key : null`).
- `hooks/use-admin-frontend-guard.ts` — thin wrapper over `useRoleGuard(["admin"])`, kept for the admin-only transaction pages
- `lib/supabase/roles.ts` — `getUserRole()` and `requireRole(allowedRoles)` for Server Components. Call `requireRole` **before** fetching, so data never reaches the RSC payload.
- `components/dashboard/route-guard.tsx` — renders "Acceso denegado" instead of redirecting; available but currently unused
- `components/dashboard/breadcrumb-home.tsx` — breadcrumb root; points to the current role's `ROLE_HOME` (`/dashboard` is admin-only)

**Access rules (all derived from `MODULE_ROLES`):**
- `admin`: all sections, and the only role with Análisis and Tipo de Cambio
- `operario`: "Operaciones en planta" (Recepción de Fruta, Boletas de Recepción) and all of "Mantenimiento"
- `chofer`: Transporte Interno + Mantenimiento limited to Clientes, Choferes and Placas

The `perfiles.rol` domain is widened by `migrations/20260812_rol_chofer.sql`, which handles both the CHECK-constraint and enum shapes of the column.

### Module Structure

Each functional area follows one of two patterns:

**Maintenance modules** (`/dashboard/mantenimiento/*`): Server Components fetch data, pass it to `MaintenanceTable` (`components/dashboard/maintenance-table.tsx`), a generic client component that handles create/edit/delete via a `fields` config array.

**Transaction modules** (`/dashboard/compras-regulares`, `ventas-plantas`, etc.): Client Components use `useSWR` for data fetching. Pattern: SWR fetch → dedicated table component (`components/dashboard/tables/*`) → `Dialog` with a dedicated form component (`components/dashboard/forms/*`) for create/edit. Forms use `react-hook-form` + `zod` (`@hookform/resolvers`). Admin guard is applied at the top of the page with `useAdminFrontendGuard`. The browser Supabase client is typically instantiated once at module level (`const supabase = createClient()`).

There are **two data-access paths** within transaction modules:
- Most modules (compras, ventas, transporte) read/write Supabase **directly** from the client via the browser client.
- `planillas` and `tareas-diarias` go through **Next.js Route Handlers** in `app/api/*` (SWR fetches `/api/...`). These routes validate with `zod`, compute derived fields server-side (e.g. planilla `salario_bruto`, `neto`, `rebajos`, `numero_semana`), and defensively handle a missing table (code `42P01`) so the UI degrades gracefully before a migration is applied.

**Análisis module** (`/dashboard/analisis`, admin only): the one module that does
**not** query tables directly. All aggregation lives in Postgres functions created
by `migrations/20260815_analisis_funciones.sql` (`analisis_precios_venta`,
`analisis_precios_compra`, `analisis_volumen`, `analisis_castigo`, `analisis_flujo`,
`analisis_socios`), called from `lib/analisis/consultas.ts` via `supabase.rpc()`.
Add aggregation there, not in the client — the charts cover whole years and the
raw tables are far too large to sum in the browser.

Currency is the module's one sharp edge: `ventas_plantas` is in USD with no
currency flag and `compras_regulares` has `pago_dolares` per row, so the functions
convert through `public.tipo_cambio_en()` and count unconvertible rows in a
`sin_tipo_cambio` column. Every chart surfaces that count as a warning instead of
showing an incomplete total as if it were correct.

Charts use `recharts` through `components/ui/chart.tsx`. Series colors come from
`--serie-1..5` in `globals.css` — **not** the older `--chart-*` tokens, which fail
contrast against the light surface (`--chart-2`/`--chart-4`) and read as gray
(`--chart-5`). Assign the five in fixed order and never cycle them; when there are
more entities than colors, the components cap the series and say so in a warning.

**Recepción module** (`/dashboard/recepcion`): Card-based UI with two tabs ("En Patio" / "Histórico"). `recepciones` links to `recepcion_bines` (individual bins). State machine: `pendiente` → `finalizado`.

### Key Tables

| Table | Purpose |
|---|---|
| `perfiles` | User roles (linked to Supabase auth) |
| `configuracion` | System settings (e.g. `titulo_sistema` shown in sidebar) |
| `clientes`, `choferes`, `plantas`, `placas`, `tipos_pago` | Lookup/maintenance catalogs |
| `recepciones`, `recepcion_bines` | Fruit reception and individual bins |
| `boletas_recepcion` | Reception vouchers (PDF-exportable) |
| `compras_regulares`, `compras_especiales` | Pineapple purchase records |
| `ventas_plantas`, `transporte_contratado`, `transporte_interno` | Sales and transport records |
| `empleados`, `planillas`, `planillas_historial` | Payroll |
| `tareas_diarias`, `tareas_diarias_estado` | Daily task tracking |
| `tipos_cambio` | Daily USD→CRC rate (`fecha` is the PK). Read through `public.tipo_cambio_en(fecha, tipo)`, never by exact date — there is no rate on weekends or holidays. The helper returns the nearest available rate: the last one published on or before the date, or, when the date predates every row, the oldest one. That second branch is deliberate — without BCCR history, past months are valued at today's rate so the charts still render; load the real history and the same function starts using it with no code change. |

All tables have RLS enabled, but the policies are **not uniform** — do not assume `USING (true)`:

- `clientes`, `choferes`, `placas` have a single `*_access` policy gated on `obtener_rol()` (a `public` SQL function returning the caller's `perfiles.rol`). Adding a role means adding a policy for it — see `migrations/20260812_rls_rol_chofer.sql`.
- `transporte_interno`, `configuracion`, `recepciones`, `recepcion_bines`, `planillas`, `tareas_diarias`, `tipos_cambio` allow any `authenticated` user with no role condition.

Most of these policies were created outside the repo, so `migrations/` is not a complete picture. Query `pg_policy` before assuming what a role can read.

**Symptom to recognize:** when a role lacks a SELECT policy, reads return **zero rows without raising an error** — a module looks empty rather than broken. Writes do fail loudly. Policies are combined with OR when `PERMISSIVE` (the default), so granting a new role access is additive and safe; a `RESTRICTIVE` policy would instead need editing.

### Database Migrations

Migration files live in `migrations/`. Apply them via the Supabase MCP tool (`mcp__supabase__apply_migration`) or the Supabase SQL editor. They follow the format `YYYYMMDD_description.sql` and use `BEGIN`/`COMMIT` transactions.

### UI Conventions

- All shadcn/ui components are in `components/ui/`
- Toast notifications: newer code uses `toast` from `sonner` directly; older pages use `useToast` from `hooks/use-toast.ts`. Prefer `sonner` for new code.
- Types for domain objects live in `types/` (`recepcion.ts`, `boleta.ts`, `planilla.ts`, `tareas-diarias.ts`)
- Shared table helpers live in `components/dashboard/tables/table-utils.tsx`: `DebouncedInput` (search), `ColumnToggle` (column visibility), and `ExportActions` (PDF + Excel export).
- PDF export uses `jspdf` + `jspdf-autotable`; Excel export uses `xlsx` (`XLSX.writeFile`)
- `decimal.js` is available for precise monetary calculations
