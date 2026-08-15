import { createClient } from "@/lib/supabase/client"
import { format, parseISO } from "date-fns"
import { es } from "date-fns/locale"
import type {
  DatosAnalisis,
  FilaCastigo,
  FilaFlujo,
  FilaPrecioCompra,
  FilaPrecioVenta,
  FilaSocio,
  FilaVolumen,
  FiltrosAnalisis,
  GranoAnalisis,
} from "@/types/analisis"

const supabase = createClient()

/**
 * PostgREST puede devolver `numeric` como string según el driver. Se normaliza
 * una sola vez aquí en vez de esparcir Number() por todos los gráficos.
 */
function num(valor: unknown): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

function numONull(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

/**
 * Postgres 42883 = la función no existe. Ocurre cuando la migración de análisis
 * todavía no se aplicó; la pantalla lo muestra como aviso en vez de romperse.
 */
export function esMigracionPendiente(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const code = (error as { code?: string }).code
  return code === "42883" || code === "42P01" || code === "PGRST202"
}

export async function cargarAnalisis(filtros: FiltrosAnalisis): Promise<DatosAnalisis> {
  const rango = { p_desde: filtros.desde, p_hasta: filtros.hasta }
  const grano = { p_grano: filtros.grano }

  const [venta, compra, volumen, castigo, flujo, socios] = await Promise.all([
    supabase.rpc("analisis_precios_venta", {
      ...rango,
      ...grano,
      p_planta_id: filtros.plantaId,
      p_tipo_pina: filtros.tipoPina,
    }),
    supabase.rpc("analisis_precios_compra", {
      ...rango,
      ...grano,
      p_cliente_id: filtros.clienteId,
      p_tipo_pina: filtros.tipoPina,
      p_procedencia: filtros.procedencia,
    }),
    supabase.rpc("analisis_volumen", { ...rango, ...grano }),
    supabase.rpc("analisis_castigo", { ...rango, ...grano, p_planta_id: filtros.plantaId }),
    supabase.rpc("analisis_flujo", { ...rango, ...grano }),
    supabase.rpc("analisis_socios", rango),
  ])

  const primerError = [venta, compra, volumen, castigo, flujo, socios].find((r) => r.error)?.error
  if (primerError) throw primerError

  return {
    preciosVenta: (venta.data ?? []).map(
      (f: Record<string, unknown>): FilaPrecioVenta => ({
        periodo: String(f.periodo),
        planta_id: numONull(f.planta_id),
        planta: (f.planta as string) ?? null,
        tipo_pina: (f.tipo_pina as string) ?? null,
        kilos: num(f.kilos),
        monto_usd: num(f.monto_usd),
        monto_crc: numONull(f.monto_crc),
        precio_usd: numONull(f.precio_usd),
        precio_crc: numONull(f.precio_crc),
        sin_tipo_cambio: num(f.sin_tipo_cambio),
      }),
    ),
    preciosCompra: (compra.data ?? []).map(
      (f: Record<string, unknown>): FilaPrecioCompra => ({
        periodo: String(f.periodo),
        tipo_pina: (f.tipo_pina as string) ?? null,
        procedencia_tipo: (f.procedencia_tipo as string) ?? null,
        kilos: num(f.kilos),
        monto_crc: numONull(f.monto_crc),
        precio_crc: numONull(f.precio_crc),
        sin_tipo_cambio: num(f.sin_tipo_cambio),
      }),
    ),
    volumen: (volumen.data ?? []).map(
      (f: Record<string, unknown>): FilaVolumen => ({
        periodo: String(f.periodo),
        kilos_comprados: num(f.kilos_comprados),
        kilos_vendidos: num(f.kilos_vendidos),
      }),
    ),
    castigo: (castigo.data ?? []).map(
      (f: Record<string, unknown>): FilaCastigo => ({
        periodo: String(f.periodo),
        planta_id: numONull(f.planta_id),
        planta: (f.planta as string) ?? null,
        kilos_reportados: num(f.kilos_reportados),
        castigo_kilos: num(f.castigo_kilos),
        pct_castigo: numONull(f.pct_castigo),
        pagado_castigo_usd: num(f.pagado_castigo_usd),
        costo_castigo_usd: num(f.costo_castigo_usd),
      }),
    ),
    flujo: (flujo.data ?? []).map(
      (f: Record<string, unknown>): FilaFlujo => ({
        periodo: String(f.periodo),
        ingreso_ventas: numONull(f.ingreso_ventas),
        ingreso_transporte: num(f.ingreso_transporte),
        egreso_compras_regulares: numONull(f.egreso_compras_regulares),
        egreso_compras_especiales: num(f.egreso_compras_especiales),
        egreso_transporte_contratado: num(f.egreso_transporte_contratado),
        egreso_diesel: num(f.egreso_diesel),
        egreso_planilla: num(f.egreso_planilla),
        sin_tipo_cambio: num(f.sin_tipo_cambio),
      }),
    ),
    socios: (socios.data ?? []).map(
      (f: Record<string, unknown>): FilaSocio => ({
        tipo: f.tipo === "planta" ? "planta" : "proveedor",
        socio_id: numONull(f.socio_id),
        nombre: (f.nombre as string) ?? "Sin nombre",
        kilos: num(f.kilos),
        monto_crc: numONull(f.monto_crc),
      }),
    ),
  }
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

export function etiquetaPeriodo(periodo: string, grano: GranoAnalisis): string {
  const fecha = parseISO(periodo)
  if (grano === "semana") return format(fecha, "'S'w · dd MMM", { locale: es })
  return format(fecha, "MMM yy", { locale: es })
}

export function etiquetaPeriodoLarga(periodo: string, grano: GranoAnalisis): string {
  const fecha = parseISO(periodo)
  if (grano === "semana") {
    return `Semana ${format(fecha, "w", { locale: es })} · ${format(fecha, "dd MMM yyyy", { locale: es })}`
  }
  return format(fecha, "MMMM yyyy", { locale: es })
}

export function colones(valor: number | null | undefined, decimales = 0): string {
  if (valor === null || valor === undefined) return "—"
  return `₡${valor.toLocaleString("es-CR", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })}`
}

export function dolares(valor: number | null | undefined, decimales = 2): string {
  if (valor === null || valor === undefined) return "—"
  return `$${valor.toLocaleString("en-US", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })}`
}

export function kilos(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—"
  return `${valor.toLocaleString("es-CR", { maximumFractionDigits: 0 })} kg`
}

export function porcentaje(valor: number | null | undefined, decimales = 1): string {
  if (valor === null || valor === undefined) return "—"
  return `${valor.toLocaleString("es-CR", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })}%`
}

/** Abreviatura para los ejes, donde no cabe el número completo. */
export function compacto(valor: number): string {
  const abs = Math.abs(valor)
  if (abs >= 1_000_000) return `${(valor / 1_000_000).toLocaleString("es-CR", { maximumFractionDigits: 1 })}M`
  if (abs >= 1_000) return `${(valor / 1_000).toLocaleString("es-CR", { maximumFractionDigits: 0 })}k`
  return valor.toLocaleString("es-CR", { maximumFractionDigits: 0 })
}

// ---------------------------------------------------------------------------
// Series
// ---------------------------------------------------------------------------

/**
 * Orden fijo de colores. Se asignan por entidad (planta, proveedor, concepto) y
 * nunca se ciclan: cuando hay más de cinco series, las sobrantes se agrupan en
 * "Otras" en vez de repetir un color, porque repetirlo hace ilegible el gráfico.
 */
export const COLORES_SERIE = [
  "var(--serie-1)",
  "var(--serie-2)",
  "var(--serie-3)",
  "var(--serie-4)",
  "var(--serie-5)",
] as const

export const MAX_SERIES = COLORES_SERIE.length

/** Clave estable para un nombre de serie dentro de un ChartConfig de shadcn. */
export function claveSerie(nombre: string): string {
  // NFD separa el acento de la letra y el filtro siguiente lo descarta, así que
  // "Piña Fría" y "Pina Fria" no colisionan en claves distintas.
  return nombre
    .normalize("NFD")
    .replace(/[^a-zA-Z0-9]/g, "_")
    .toLowerCase()
}
