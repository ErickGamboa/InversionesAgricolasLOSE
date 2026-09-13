"use client"

import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "sonner"
import { monto, fechaLarga, hoyLocal } from "@/lib/cuentas-por-pagar/consultas"
import type { FiltrosCxp, ResultadoPago } from "@/types/cuentas-por-pagar"

const SIN_TIPO = "__sin_tipo__"

interface Props {
  abierto: boolean
  onOpenChange: (abierto: boolean) => void
  proveedor: string
  clienteId: number
  filtros: FiltrosCxp
  documentos: number
  total: number
  tiposPago: { id: number; nombre: string }[]
  onPagado: (resultado: ResultadoPago) => void
}

export function DialogoPago({
  abierto,
  onOpenChange,
  proveedor,
  clienteId,
  filtros,
  documentos,
  total,
  tiposPago,
  onPagado,
}: Props) {
  const [fechaPago, setFechaPago] = useState(hoyLocal())
  const [tipoPagoId, setTipoPagoId] = useState<string>(SIN_TIPO)
  const [numeroDeposito, setNumeroDeposito] = useState("")
  const [confirmado, setConfirmado] = useState(false)
  const [enviando, setEnviando] = useState(false)

  // Cada apertura arranca limpia: un número de depósito arrastrado del pago
  // anterior es justo el error que este módulo no puede permitirse.
  useEffect(() => {
    if (abierto) {
      setFechaPago(hoyLocal())
      setTipoPagoId(SIN_TIPO)
      setNumeroDeposito("")
      setConfirmado(false)
    }
  }, [abierto])

  const rango =
    filtros.desde && filtros.hasta
      ? `con fecha entre el ${fechaLarga(filtros.desde)} y el ${fechaLarga(filtros.hasta)}`
      : filtros.desde
        ? `con fecha desde el ${fechaLarga(filtros.desde)}`
        : filtros.hasta
          ? `con fecha hasta el ${fechaLarga(filtros.hasta)}`
          : "de todas las fechas pendientes"

  const pagar = async () => {
    setEnviando(true)
    try {
      const respuesta = await fetch("/api/cuentas-por-pagar/pagar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId,
          moneda: filtros.moneda,
          documentosEsperados: documentos,
          totalEsperado: total,
          fechaPago,
          desde: filtros.desde,
          hasta: filtros.hasta,
          origen: filtros.origen,
          tipoPina: filtros.tipoPina,
          procedencia: filtros.procedencia,
          tipoPagoId: tipoPagoId === SIN_TIPO ? null : Number(tipoPagoId),
          numeroDeposito: numeroDeposito.trim() || null,
        }),
      })

      const cuerpo = await respuesta.json()
      if (!respuesta.ok) throw new Error(cuerpo?.error ?? "No se pudo registrar el pago")

      toast.success(
        `Pago registrado: ${cuerpo.documentos} documentos por ${monto(
          Number(cuerpo.total),
          filtros.moneda,
        )}`,
      )
      onPagado(cuerpo as ResultadoPago)
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar el pago")
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Registrar pago</DialogTitle>
          <DialogDescription asChild>
            <p className="text-sm">
              Se marcarán como pagados <strong>{documentos}</strong>{" "}
              {documentos === 1 ? "documento" : "documentos"} de <strong>{proveedor}</strong>,{" "}
              {rango}, por <strong>{monto(total, filtros.moneda)}</strong>.
            </p>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cxp-fecha-pago">Fecha de pago</Label>
            <Input
              id="cxp-fecha-pago"
              type="date"
              max={hoyLocal()}
              value={fechaPago}
              onChange={(e) => setFechaPago(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Se puede atrasar para registrar un depósito de días anteriores, nunca adelantar.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cxp-tipo-pago">Tipo de pago</Label>
            <Select value={tipoPagoId} onValueChange={setTipoPagoId}>
              <SelectTrigger id="cxp-tipo-pago">
                <SelectValue placeholder="Sin especificar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_TIPO}>Sin especificar</SelectItem>
                {tiposPago.map((t) => (
                  <SelectItem key={t.id} value={String(t.id)}>
                    {t.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cxp-deposito">Número de depósito</Label>
            <Input
              id="cxp-deposito"
              value={numeroDeposito}
              onChange={(e) => setNumeroDeposito(e.target.value)}
              placeholder="Opcional"
            />
            <p className="text-xs text-muted-foreground">
              Solo se escribe en las compras regulares. Las especiales se marcan pagadas.
            </p>
          </div>

          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <Checkbox
              id="cxp-confirmo"
              checked={confirmado}
              onCheckedChange={(v) => setConfirmado(v === true)}
              className="mt-0.5"
            />
            <span>
              Entiendo que estas compras quedan bloqueadas para edición y que para deshacerlo hay
              que revertir el pago desde el histórico.
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={pagar} disabled={!confirmado || enviando}>
            {enviando && <Spinner className="mr-2 h-4 w-4" />}
            Confirmar pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
