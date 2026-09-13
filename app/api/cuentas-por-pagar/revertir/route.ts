import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

/**
 * Devuelve las compras de un lote a pendientes. No mueve plata: deshace el
 * registro del sistema, no el depósito del banco.
 */

const revertirSchema = z.object({
  lote: z.string().uuid("Lote inválido"),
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
  return "No se pudo revertir el pago"
}

export async function POST(request: NextRequest) {
  try {
    const { lote } = revertirSchema.parse(await request.json())
    const supabase = await createClient()

    const { data, error } = await supabase.rpc("cxp_revertir", { p_lote: lote })

    if (error) {
      const status = error.code === "42883" || error.code === "PGRST202" ? 503 : 400
      return NextResponse.json({ error: mensajeDeError(error) }, { status })
    }

    return NextResponse.json({ documentos: Number(data ?? 0) })
  } catch (error) {
    return NextResponse.json({ error: mensajeDeError(error) }, { status: 400 })
  }
}
