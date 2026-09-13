"use client"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { ExportActions } from "@/components/dashboard/tables/table-utils"
import { monto, kilos, fechaCorta, tramoDe } from "@/lib/cuentas-por-pagar/consultas"
import type { DocumentoCxp, MonedaCxp } from "@/types/cuentas-por-pagar"

const COLOR_DIAS: Record<1 | 2 | 3 | 4, string> = {
  1: "text-emerald-700 dark:text-emerald-400",
  2: "text-amber-700 dark:text-amber-400",
  3: "text-orange-700 dark:text-orange-400",
  4: "text-red-700 dark:text-red-400",
}

const COLUMNAS_EXPORT = [
  { key: "fecha", label: "Fecha" },
  { key: "origen", label: "Origen" },
  { key: "numero_boleta", label: "Boleta" },
  { key: "tipo_pina", label: "Tipo" },
  { key: "kilos", label: "Kilos" },
  { key: "dias", label: "Días" },
  { key: "monto", label: "Total" },
]

interface Props {
  proveedor: string
  documentos: DocumentoCxp[]
  moneda: MonedaCxp
  cargando?: boolean
}

export function DetalleProveedor({ proveedor, documentos, moneda, cargando = false }: Props) {
  if (cargando) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  const total = documentos.reduce((acc, d) => acc + d.monto, 0)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">{proveedor}</h3>
          <p className="text-sm text-muted-foreground">
            {documentos.length} {documentos.length === 1 ? "documento" : "documentos"} sin pagar
          </p>
        </div>
        <ExportActions
          data={documentos}
          columns={COLUMNAS_EXPORT}
          title={`Cuentas por pagar - ${proveedor}`}
          currency={moneda}
          footerData={{ monto: total }}
        />
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Origen</TableHead>
              <TableHead>Boleta</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Kilos</TableHead>
              <TableHead className="text-right">Días</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {documentos.map((d) => (
              <TableRow key={`${d.origen}-${d.documento_id}`}>
                <TableCell className="tabular-nums">{fechaCorta(d.fecha)}</TableCell>
                <TableCell>
                  <Badge variant={d.origen === "regular" ? "secondary" : "outline"}>
                    {d.origen === "regular" ? "Regular" : "Especial"}
                  </Badge>
                </TableCell>
                <TableCell>{d.numero_boleta || "—"}</TableCell>
                <TableCell>{d.tipo_pina || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{kilos(d.kilos)}</TableCell>
                <TableCell
                  className={`text-right font-medium tabular-nums ${COLOR_DIAS[tramoDe(d.dias)]}`}
                >
                  {d.dias}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {monto(d.monto, moneda)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
