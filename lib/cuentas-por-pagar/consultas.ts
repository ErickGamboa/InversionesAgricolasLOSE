import { createClient } from "@/lib/supabase/client"
import type {
  DocumentoCxp,
  FiltrosCxp,
  LoteCxp,
  MonedaCxp,
  OrigenCxp,
  ResumenProveedorCxp,
} from "@/types/cuentas-por-pagar"

const supabase = createClient()

/**
 * PostgREST puede devolver `numeric` como string según el driver. Se normaliza
 * una sola vez acá en vez de esparcir Number() por toda la pantalla.
 */
function num(valor: unknown): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

/**
 * 42883 = la función no existe; 42703 = falta una columna. Pasa cuando la
 * migración todavía no se aplicó, y la pantalla lo avisa en vez de romperse.
 */
export function esMigracionPendiente(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const code = (error as { code?: string }).code
  return code === "42883" || code === "42P01" || code === "42703" || code === "PGRST202"
}

/** Los mismos argumentos para las tres consultas: un solo filtro, un solo WHERE. */
function argumentos(filtros: FiltrosCxp) {
  return {
    p_desde: filtros.desde,
    p_hasta: filtros.hasta,
    p_cliente_ids: filtros.clienteId ? [filtros.clienteId] : null,
    p_origen: filtros.origen,
    p_moneda: filtros.moneda,
    p_tipo_pina: filtros.tipoPina,
    p_procedencia: filtros.procedencia,
  }
}

export async function cargarResumen(filtros: FiltrosCxp): Promise<ResumenProveedorCxp[]> {
  const { data, error } = await supabase.rpc("cxp_resumen", argumentos(filtros))
  if (error) throw error

  return (data ?? []).map(
    (f: Record<string, unknown>): ResumenProveedorCxp => ({
      cliente_id: f.cliente_id === null ? null : num(f.cliente_id),
      proveedor: (f.proveedor as string) ?? "Sin proveedor",
      moneda: (f.moneda as MonedaCxp) ?? "CRC",
      documentos: num(f.documentos),
      saldo: num(f.saldo),
      fecha_mas_vieja: String(f.fecha_mas_vieja),
      dias_mas_viejo: num(f.dias_mas_viejo),
      saldo_tramo_1: num(f.saldo_tramo_1),
      saldo_tramo_2: num(f.saldo_tramo_2),
      saldo_tramo_3: num(f.saldo_tramo_3),
      saldo_tramo_4: num(f.saldo_tramo_4),
    }),
  )
}

export async function cargarDocumentos(filtros: FiltrosCxp): Promise<DocumentoCxp[]> {
  const { data, error } = await supabase.rpc("cxp_documentos", {
    ...argumentos(filtros),
    p_estado: "pendiente",
  })
  if (error) throw error

  return (data ?? []).map(
    (f: Record<string, unknown>): DocumentoCxp => ({
      origen: (f.origen as OrigenCxp) ?? "regular",
      documento_id: num(f.documento_id),
      fecha: String(f.fecha),
      cliente_id: f.cliente_id === null ? null : num(f.cliente_id),
      proveedor: (f.proveedor as string) ?? "Sin proveedor",
      numero_boleta: (f.numero_boleta as string) ?? null,
      tipo_pina: (f.tipo_pina as string) ?? null,
      kilos: num(f.kilos),
      monto: num(f.monto),
      moneda: (f.moneda as MonedaCxp) ?? "CRC",
      pagado: Boolean(f.pagado),
      fecha_pago: (f.fecha_pago as string) ?? null,
      pago_lote: (f.pago_lote as string) ?? null,
      dias: num(f.dias),
    }),
  )
}

export async function cargarLotes(filtros: FiltrosCxp): Promise<LoteCxp[]> {
  const { data, error } = await supabase.rpc("cxp_lotes", {
    p_desde: null,
    p_hasta: null,
    p_cliente_ids: filtros.clienteId ? [filtros.clienteId] : null,
  })
  if (error) throw error

  return (data ?? []).map(
    (f: Record<string, unknown>): LoteCxp => ({
      pago_lote: String(f.pago_lote),
      fecha_pago: (f.fecha_pago as string) ?? null,
      cliente_id: f.cliente_id === null ? null : num(f.cliente_id),
      proveedor: (f.proveedor as string) ?? "Sin proveedor",
      moneda: (f.moneda as MonedaCxp) ?? "CRC",
      documentos: num(f.documentos),
      total: num(f.total),
      numero_deposito: (f.numero_deposito as string) ?? null,
      fecha_primera: String(f.fecha_primera),
      fecha_ultima: String(f.fecha_ultima),
    }),
  )
}

export async function cargarProveedores(): Promise<{ id: number; nombre: string }[]> {
  const { data, error } = await supabase
    .from("clientes")
    .select("id, nombre")
    .eq("activo", true)
    .order("nombre")
  if (error) throw error
  return (data ?? []).map((c) => ({ id: Number(c.id), nombre: String(c.nombre ?? "") }))
}

export async function cargarTiposPago(): Promise<{ id: number; nombre: string }[]> {
  const { data, error } = await supabase
    .from("tipos_pago")
    .select("id, nombre")
    .eq("activo", true)
    .order("nombre")
  if (error) throw error
  return (data ?? []).map((t) => ({ id: Number(t.id), nombre: String(t.nombre ?? "") }))
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

export function monto(valor: number | null | undefined, moneda: MonedaCxp = "CRC"): string {
  if (valor === null || valor === undefined) return "—"
  if (moneda === "USD") {
    return `$${valor.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
  }
  return `₡${valor.toLocaleString("es-CR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`
}

export function kilos(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—"
  return `${valor.toLocaleString("es-CR", { maximumFractionDigits: 0 })} kg`
}

/** dd/mm/aa, que es como se leen las fechas en el resto del sistema. */
export function fechaCorta(valor: string | null | undefined): string {
  if (!valor) return "—"
  const [a, m, d] = valor.split("-")
  if (!a || !m || !d) return valor
  return `${d}/${m}/${a.slice(2)}`
}

export function fechaLarga(valor: string | null | undefined): string {
  if (!valor) return "—"
  const [a, m, d] = valor.split("-").map(Number)
  if (!a || !m || !d) return valor
  return new Date(a, m - 1, d).toLocaleDateString("es-CR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

/** Fecha local en YYYY-MM-DD. `toISOString()` devuelve UTC y adelanta el día. */
export function hoyLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`
}

/** Primer día del mes de hace `meses` meses, para el rango inicial. */
export function inicioHaceMeses(meses: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - meses, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`
}

/**
 * Tramo al que pertenece el saldo más viejo de un proveedor. Tiñe la fila: el
 * ojo llega antes que la lectura.
 */
export function tramoDe(dias: number): 1 | 2 | 3 | 4 {
  if (dias <= 15) return 1
  if (dias <= 30) return 2
  if (dias <= 60) return 3
  return 4
}
