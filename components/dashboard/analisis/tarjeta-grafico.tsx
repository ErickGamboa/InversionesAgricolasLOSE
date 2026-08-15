"use client"

import type { ReactNode } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AlertTriangle } from "lucide-react"

interface Props {
  titulo: string
  descripcion: string
  /** Aviso de calidad de dato: filas sin tipo de cambio, series recortadas, etc. */
  aviso?: string | null
  acciones?: ReactNode
  vacio?: boolean
  children: ReactNode
}

export function TarjetaGrafico({
  titulo,
  descripcion,
  aviso,
  acciones,
  vacio = false,
  children,
}: Props) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="text-base">{titulo}</CardTitle>
          <CardDescription>{descripcion}</CardDescription>
        </div>
        {acciones && <div className="flex shrink-0 flex-wrap gap-2">{acciones}</div>}
      </CardHeader>
      <CardContent>
        {aviso && (
          <p className="mb-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{aviso}</span>
          </p>
        )}
        {vacio ? (
          <p className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
            No hay datos en el período seleccionado.
          </p>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  )
}
