import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { getUserRole } from "@/lib/supabase/roles"

/**
 * Mantenimiento manual de `tipos_cambio`.
 *
 * La lectura queda abierta a cualquier usuario autenticado (igual que la policy
 * de la tabla) porque los montos convertidos se muestran en varios módulos.
 * La escritura se corta aquí con un 403 explícito en vez de dejar que RLS
 * devuelva un error críptico de Postgres.
 */

const fechaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener el formato YYYY-MM-DD")

const tipoCambioSchema = z
  .object({
    fecha: fechaSchema,
    compra: z.number({ invalid_type_error: "El tipo de cambio de compra debe ser un número" }).positive("El tipo de cambio de compra debe ser mayor que cero"),
    venta: z.number({ invalid_type_error: "El tipo de cambio de venta debe ser un número" }).positive("El tipo de cambio de venta debe ser mayor que cero"),
  })
  .refine((valor) => valor.venta >= valor.compra, {
    message: "El tipo de cambio de venta no puede ser menor que el de compra",
    path: ["venta"],
  })

function esTablaFaltante(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  return (error as { code?: string }).code === "42P01"
}

function mensajeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message ?? "Datos inválidos"
  }
  if (error instanceof Error) return error.message
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return "Error desconocido"
}

const RESPUESTA_TABLA_FALTANTE = NextResponse.json(
  {
    error: "La tabla tipos_cambio no existe. Ejecute migrations/20260815_tipos_cambio.sql.",
  },
  { status: 501 },
)

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient()
    const params = req.nextUrl.searchParams

    let query = supabase
      .from("tipos_cambio")
      .select("*")
      .order("fecha", { ascending: false })

    const desde = params.get("desde")
    const hasta = params.get("hasta")

    if (desde && fechaSchema.safeParse(desde).success) query = query.gte("fecha", desde)
    if (hasta && fechaSchema.safeParse(hasta).success) query = query.lte("fecha", hasta)
    if (!desde && !hasta) query = query.limit(90)

    const { data, error } = await query

    if (error) {
      // Igual que en planillas: si la migración no se ha aplicado, la pantalla
      // se muestra vacía en vez de romperse.
      if (esTablaFaltante(error)) return NextResponse.json({ data: [], migracionPendiente: true })
      throw error
    }

    return NextResponse.json({ data: data ?? [] })
  } catch (error) {
    return NextResponse.json({ error: mensajeError(error) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    if ((await getUserRole()) !== "admin") {
      return NextResponse.json({ error: "Solo un administrador puede modificar el tipo de cambio" }, { status: 403 })
    }

    const payload = tipoCambioSchema.parse(await req.json())
    const supabase = await createClient()

    const { data, error } = await supabase
      .from("tipos_cambio")
      .upsert(
        {
          ...payload,
          fuente: "manual",
          actualizado_en: new Date().toISOString(),
        },
        { onConflict: "fecha" },
      )
      .select()

    if (error) {
      if (esTablaFaltante(error)) return RESPUESTA_TABLA_FALTANTE
      throw error
    }

    return NextResponse.json({ data: data?.[0] })
  } catch (error) {
    return NextResponse.json({ error: mensajeError(error) }, { status: 400 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if ((await getUserRole()) !== "admin") {
      return NextResponse.json({ error: "Solo un administrador puede modificar el tipo de cambio" }, { status: 403 })
    }

    const fecha = req.nextUrl.searchParams.get("fecha")
    if (!fecha || !fechaSchema.safeParse(fecha).success) {
      return NextResponse.json({ error: "Fecha inválida" }, { status: 400 })
    }

    const supabase = await createClient()
    const { error } = await supabase.from("tipos_cambio").delete().eq("fecha", fecha)

    if (error) {
      if (esTablaFaltante(error)) return RESPUESTA_TABLA_FALTANTE
      throw error
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: mensajeError(error) }, { status: 500 })
  }
}
