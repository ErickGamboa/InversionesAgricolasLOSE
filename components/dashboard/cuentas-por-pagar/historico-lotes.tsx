"use client"

import { useState } from "react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Undo2 } from "lucide-react"
import { toast } from "sonner"
import { monto, fechaCorta } from "@/lib/cuentas-por-pagar/consultas"
import type { LoteCxp } from "@/types/cuentas-por-pagar"

interface Props {
  lotes: LoteCxp[]
  cargando?: boolean
  onRevertido: () => void
}

export function HistoricoLotes({ lotes, cargando = false, onRevertido }: Props) {
  const [aRevertir, setARevertir] = useState<LoteCxp | null>(null)
  const [enviando, setEnviando] = useState(false)

  const revertir = async () => {
    if (!aRevertir) return
    setEnviando(true)
    try {
      const respuesta = await fetch("/api/cuentas-por-pagar/revertir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lote: aRevertir.pago_lote }),
      })
      const cuerpo = await respuesta.json()
      if (!respuesta.ok) throw new Error(cuerpo?.error ?? "No se pudo revertir el pago")

      toast.success(`${cuerpo.documentos} documentos volvieron a pendientes`)
      setARevertir(null)
      onRevertido()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo revertir el pago")
    } finally {
      setEnviando(false)
    }
  }

  if (cargando) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  if (lotes.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-1 text-center">
        <p className="font-medium">Todavía no hay pagos registrados</p>
        <p className="text-sm text-muted-foreground">
          Los pagos hechos antes de este módulo no aparecen: quedaron marcados sin fecha.
        </p>
      </div>
    )
  }

  return (
    <>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha de pago</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Depósito</TableHead>
              <TableHead>Compras de</TableHead>
              <TableHead className="text-right">Docs</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-[110px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lotes.map((lote) => (
              <TableRow key={lote.pago_lote}>
                <TableCell className="tabular-nums">{fechaCorta(lote.fecha_pago)}</TableCell>
                <TableCell className="font-medium">{lote.proveedor}</TableCell>
                <TableCell>{lote.numero_deposito || "—"}</TableCell>
                <TableCell className="tabular-nums text-muted-foreground">
                  {fechaCorta(lote.fecha_primera)} – {fechaCorta(lote.fecha_ultima)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{lote.documentos}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {monto(lote.total, lote.moneda)}
                </TableCell>
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => setARevertir(lote)}>
                    <Undo2 className="mr-1.5 h-4 w-4" />
                    Revertir
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={aRevertir !== null} onOpenChange={(v) => !v && setARevertir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Revertir este pago?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  {aRevertir?.documentos} documentos de {aRevertir?.proveedor} por{" "}
                  {aRevertir ? monto(aRevertir.total, aRevertir.moneda) : ""} vuelven a aparecer
                  como pendientes, con su antigüedad original.
                </p>
                <p>
                  Esto no mueve plata: deshace el registro del sistema, no el depósito del banco. El
                  pago desaparece del histórico.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); revertir() }} disabled={enviando}>
              {enviando && <Spinner className="mr-2 h-4 w-4" />}
              Revertir pago
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
