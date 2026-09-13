"use client"

import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Spinner } from "@/components/ui/spinner"
import { monto, fechaCorta, tramoDe } from "@/lib/cuentas-por-pagar/consultas"
import type { MonedaCxp, ResumenProveedorCxp } from "@/types/cuentas-por-pagar"

/**
 * Color del tramo más viejo con saldo. Tiñe la fila entera porque el ojo llega
 * antes que la lectura: lo rojo es lo que lleva más tiempo sin pagarse.
 */
const COLOR_TRAMO: Record<1 | 2 | 3 | 4, string> = {
  1: "text-emerald-700 dark:text-emerald-400",
  2: "text-amber-700 dark:text-amber-400",
  3: "text-orange-700 dark:text-orange-400",
  4: "text-red-700 dark:text-red-400",
}

const BORDE_TRAMO: Record<1 | 2 | 3 | 4, string> = {
  1: "border-l-emerald-500",
  2: "border-l-amber-500",
  3: "border-l-orange-500",
  4: "border-l-red-500",
}

interface Props {
  filas: ResumenProveedorCxp[]
  moneda: MonedaCxp
  seleccionado: number | null
  onSeleccionar: (clienteId: number | null) => void
  cargando?: boolean
}

export function TablaProveedores({
  filas,
  moneda,
  seleccionado,
  onSeleccionar,
  cargando = false,
}: Props) {
  if (cargando) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  if (filas.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-1 text-center">
        <p className="font-medium">No hay nada pendiente con estos filtros</p>
        <p className="text-sm text-muted-foreground">
          Las compras sin precio no aparecen acá: primero hay que valorarlas en su módulo.
        </p>
      </div>
    )
  }

  const totales = filas.reduce(
    (acc, f) => ({
      documentos: acc.documentos + f.documentos,
      saldo: acc.saldo + f.saldo,
    }),
    { documentos: 0, saldo: 0 },
  )

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Proveedor</TableHead>
            <TableHead>Más vieja</TableHead>
            <TableHead className="text-right">Días</TableHead>
            <TableHead className="text-right">Docs</TableHead>
            <TableHead className="text-right">0-15</TableHead>
            <TableHead className="text-right">16-30</TableHead>
            <TableHead className="text-right">31-60</TableHead>
            <TableHead className="text-right">+60</TableHead>
            <TableHead className="text-right">Saldo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.map((fila) => {
            const tramo = tramoDe(fila.dias_mas_viejo)
            const activa = seleccionado !== null && fila.cliente_id === seleccionado
            return (
              <TableRow
                key={`${fila.cliente_id}-${fila.moneda}`}
                onClick={() => onSeleccionar(activa ? null : fila.cliente_id)}
                className={`cursor-pointer border-l-4 ${BORDE_TRAMO[tramo]} ${
                  activa ? "bg-muted" : ""
                }`}
              >
                <TableCell className="font-medium">{fila.proveedor}</TableCell>
                <TableCell className="tabular-nums">{fechaCorta(fila.fecha_mas_vieja)}</TableCell>
                <TableCell className={`text-right font-medium tabular-nums ${COLOR_TRAMO[tramo]}`}>
                  {fila.dias_mas_viejo}
                </TableCell>
                <TableCell className="text-right tabular-nums">{fila.documentos}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {fila.saldo_tramo_1 > 0 ? monto(fila.saldo_tramo_1, moneda) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {fila.saldo_tramo_2 > 0 ? monto(fila.saldo_tramo_2, moneda) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {fila.saldo_tramo_3 > 0 ? monto(fila.saldo_tramo_3, moneda) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {fila.saldo_tramo_4 > 0 ? monto(fila.saldo_tramo_4, moneda) : "—"}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {monto(fila.saldo, moneda)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={3}>{filas.length} proveedores</TableCell>
            <TableCell className="text-right tabular-nums">{totales.documentos}</TableCell>
            <TableCell colSpan={4} />
            <TableCell className="text-right font-semibold tabular-nums">
              {monto(totales.saldo, moneda)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
