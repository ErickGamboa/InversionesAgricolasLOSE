import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient, tieneServiceRole } from "@/lib/supabase/admin"
import { getUserRole } from "@/lib/supabase/roles"
import {
  bccrConfigurado,
  fechaCR,
  obtenerDeBCCR,
  obtenerDeHacienda,
} from "@/lib/tipos-cambio/fuentes"
import type { TipoCambioDia } from "@/types/tipo-cambio"

/**
 * Sincroniza el tipo de cambio contra la fuente externa.
 *
 * Dos formas de llamarlo, con clientes de Supabase distintos porque el cron no
 * tiene sesión de usuario:
 *
 *   1. Cron de Vercel — manda `Authorization: Bearer $CRON_SECRET`.
 *      Escribe con la service role key, que se salta RLS.
 *   2. Botón de la pantalla de mantenimiento — sesión de admin.
 *      Escribe con el cliente normal; la policy `tipos_cambio_escritura_admin`
 *      ya lo permite.
 *
 * Parámetros opcionales `desde` y `hasta` (YYYY-MM-DD) para cargar histórico.
 * Solo el BCCR soporta rangos; Hacienda devuelve únicamente el día de hoy.
 */

const RANGO_POR_DEFECTO_DIAS = 7
const MAX_DIAS = 800

function esTablaFaltante(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const code = (error as { code?: string }).code
  if (code === "42P01") return true
  const message = (error as { message?: string }).message
  return typeof message === "string" && message.toLowerCase().includes("tipos_cambio")
}

function mensajeError(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return "Error desconocido"
}

function parsearFecha(valor: string | null): Date | null {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null
  const [año, mes, dia] = valor.split("-").map(Number)
  const fecha = new Date(año, mes - 1, dia)
  return Number.isNaN(fecha.getTime()) ? null : fecha
}

export async function GET(req: NextRequest) {
  try {
    // --- Autenticación -----------------------------------------------------
    const cronSecret = process.env.CRON_SECRET
    const authHeader = req.headers.get("authorization")
    const esCron = Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`

    let usarAdmin = false

    if (esCron) {
      if (!tieneServiceRole()) {
        return NextResponse.json(
          { error: "Falta SUPABASE_SERVICE_ROLE_KEY; el cron no puede escribir." },
          { status: 500 },
        )
      }
      usarAdmin = true
    } else {
      const rol = await getUserRole()
      if (rol !== "admin") {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 })
      }
    }

    // --- Rango de fechas ---------------------------------------------------
    const hoy = new Date()
    const hasta = parsearFecha(req.nextUrl.searchParams.get("hasta")) ?? hoy
    const desdePorDefecto = new Date(hasta)
    desdePorDefecto.setDate(desdePorDefecto.getDate() - RANGO_POR_DEFECTO_DIAS)
    const desde = parsearFecha(req.nextUrl.searchParams.get("desde")) ?? desdePorDefecto

    if (desde > hasta) {
      return NextResponse.json({ error: "La fecha inicial es posterior a la final" }, { status: 400 })
    }

    const dias = Math.round((hasta.getTime() - desde.getTime()) / 86400000)
    if (dias > MAX_DIAS) {
      return NextResponse.json(
        { error: `El rango no puede superar ${MAX_DIAS} días. Cárguelo por partes.` },
        { status: 400 },
      )
    }

    // --- Consulta a la fuente ---------------------------------------------
    let valores: TipoCambioDia[]
    let fuente: "BCCR" | "Hacienda"

    if (bccrConfigurado()) {
      fuente = "BCCR"
      valores = await obtenerDeBCCR(desde, hasta)
    } else {
      fuente = "Hacienda"
      if (dias > 1) {
        // Se avisa en vez de fallar: el cron diario sigue funcionando aunque el
        // BCCR no esté configurado, solo que no puede rellenar hacia atrás.
        valores = await obtenerDeHacienda()
        const guardados = await guardar(valores, usarAdmin)
        return NextResponse.json({
          fuente,
          dias: guardados,
          desde: valores[0]?.fecha ?? null,
          hasta: valores[valores.length - 1]?.fecha ?? null,
          mensaje:
            "Solo se guardó el tipo de cambio de hoy. Para cargar histórico configure BCCR_EMAIL y BCCR_TOKEN.",
        })
      }
      valores = await obtenerDeHacienda()
    }

    if (valores.length === 0) {
      return NextResponse.json({
        fuente,
        dias: 0,
        desde: null,
        hasta: null,
        mensaje: "La fuente no devolvió días nuevos para ese rango.",
      })
    }

    const guardados = await guardar(valores, usarAdmin)

    return NextResponse.json({
      fuente,
      dias: guardados,
      desde: valores[0].fecha,
      hasta: valores[valores.length - 1].fecha,
      mensaje:
        guardados === valores.length
          ? `Se guardaron ${guardados} días desde ${fuente}.`
          : `Se guardaron ${guardados} de ${valores.length} días. Los omitidos ya tenían un valor digitado a mano.`,
    })
  } catch (error) {
    if (esTablaFaltante(error)) {
      return NextResponse.json(
        { error: "La tabla tipos_cambio no existe. Ejecute migrations/20260815_tipos_cambio.sql." },
        { status: 501 },
      )
    }
    return NextResponse.json({ error: mensajeError(error) }, { status: 500 })
  }
}

/**
 * Guarda los días consultados, respetando las correcciones manuales: si alguien
 * digitó un valor a mano para una fecha, el automático no lo pisa. Sin esto,
 * cada corrida del cron desharía las correcciones de los últimos días.
 */
async function guardar(valores: TipoCambioDia[], usarAdmin: boolean): Promise<number> {
  const supabase = usarAdmin ? createAdminClient() : await createClient()

  const fechas = valores.map((v) => v.fecha)

  const { data: manuales, error: errorManuales } = await supabase
    .from("tipos_cambio")
    .select("fecha")
    .eq("fuente", "manual")
    .in("fecha", fechas)

  if (errorManuales) throw errorManuales

  const protegidas = new Set((manuales ?? []).map((m) => m.fecha as string))
  const aGuardar = valores.filter((v) => !protegidas.has(v.fecha))

  if (aGuardar.length === 0) return 0

  const { error } = await supabase.from("tipos_cambio").upsert(
    aGuardar.map((v) => ({
      fecha: v.fecha,
      compra: v.compra,
      venta: v.venta,
      fuente: v.fuente,
      actualizado_en: new Date().toISOString(),
    })),
    { onConflict: "fecha" },
  )

  if (error) throw error

  return aGuardar.length
}
