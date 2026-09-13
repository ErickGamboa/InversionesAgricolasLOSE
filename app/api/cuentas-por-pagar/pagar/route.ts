import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

/**
 * El pago pasa por el servidor, no por el cliente de navegador como las
 * lecturas. Una lectura equivocada muestra un número raro; un pago equivocado
 * marca cuarenta facturas.
 */

const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")

const pagoSchema = z.object({
  clienteId: z.number().int().positive("Debe seleccionar un proveedor"),
  moneda: z.enum(["CRC", "USD"]),
  // Lo que la pantalla le mostró al usuario. La función de la base rechaza el
  // pago si ya no cuadra, así se paga lo aprobado o no se paga nada.
  documentosEsperados: z.number().int().positive(),
  totalEsperado: z.number().positive("El total a pagar debe ser mayor que cero"),
  fechaPago: fecha,
  desde: fecha.nullable().optional(),
  hasta: fecha.nullable().optional(),
  origen: z.enum(["regular", "especial"]).nullable().optional(),
  tipoPina: z.string().nullable().optional(),
  procedencia: z.string().nullable().optional(),
  tipoPagoId: z.number().int().positive().nullable().optional(),
  numeroDeposito: z.string().trim().max(120).nullable().optional(),
})

function mensajeDeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message ?? "Datos inválidos"
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === "string" && message.trim().length > 0) return message
  }
  if (error instanceof Error) return error.message
  return "No se pudo registrar el pago"
}

export async function POST(request: NextRequest) {
  try {
    const payload = pagoSchema.parse(await request.json())

    const hoy = new Date()
    const hoyLocal = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(
      hoy.getDate(),
    ).padStart(2, "0")}`
    if (payload.fechaPago > hoyLocal) {
      return NextResponse.json(
        { error: "La fecha de pago no puede quedar en el futuro" },
        { status: 400 },
      )
    }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc("cxp_pagar", {
      p_cliente_id: payload.clienteId,
      p_moneda: payload.moneda,
      p_documentos_esperados: payload.documentosEsperados,
      p_total_esperado: payload.totalEsperado,
      p_fecha_pago: payload.fechaPago,
      p_desde: payload.desde ?? null,
      p_hasta: payload.hasta ?? null,
      p_origen: payload.origen ?? null,
      p_tipo_pina: payload.tipoPina ?? null,
      p_procedencia: payload.procedencia ?? null,
      p_tipo_pago_id: payload.tipoPagoId ?? null,
      p_numero_deposito: payload.numeroDeposito || null,
    })

    if (error) {
      // 42883: la migración todavía no se aplicó.
      const status = error.code === "42883" || error.code === "PGRST202" ? 503 : 400
      return NextResponse.json({ error: mensajeDeError(error) }, { status })
    }

    const fila = Array.isArray(data) ? data[0] : data
    return NextResponse.json({
      lote: fila?.lote ?? null,
      documentos: Number(fila?.documentos ?? 0),
      total: Number(fila?.total ?? 0),
    })
  } catch (error) {
    return NextResponse.json({ error: mensajeDeError(error) }, { status: 400 })
  }
}
