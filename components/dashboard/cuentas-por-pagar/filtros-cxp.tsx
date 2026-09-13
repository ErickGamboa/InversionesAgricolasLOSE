"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { SearchableSelect } from "@/components/ui/searchable-select"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FilterX } from "lucide-react"
import type { FiltrosCxp, MonedaCxp, OrigenCxp } from "@/types/cuentas-por-pagar"

/** Sin rango de fechas: la cola arranca completa, con lo más viejo arriba. */
export const filtrosIniciales: FiltrosCxp = {
  desde: null,
  hasta: null,
  clienteId: null,
  origen: null,
  moneda: "CRC",
  tipoPina: null,
  procedencia: null,
}

const TODOS = "__todos__"

interface Props {
  filtros: FiltrosCxp
  onCambio: (filtros: FiltrosCxp) => void
  proveedores: { id: number; nombre: string }[]
}

export function FiltrosCxpBar({ filtros, onCambio, proveedores }: Props) {
  const set = (cambio: Partial<FiltrosCxp>) => onCambio({ ...filtros, ...cambio })

  // Tipo de piña y procedencia solo existen en compras regulares; al usarlos,
  // las especiales quedan fuera por definición.
  const soloRegulares = filtros.tipoPina !== null || filtros.procedencia !== null

  return (
    <Card>
      <CardContent className="flex flex-wrap items-end gap-x-4 gap-y-3 p-4">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Moneda</Label>
          <div className="flex rounded-md border">
            {(["CRC", "USD"] as MonedaCxp[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => set({ moneda: m })}
                className={`h-9 px-4 text-sm font-medium transition-colors first:rounded-l-md last:rounded-r-md ${
                  filtros.moneda === m
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                }`}
              >
                {m === "CRC" ? "Colones" : "Dólares"}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="cxp-desde" className="text-xs text-muted-foreground">
            Desde
          </Label>
          <Input
            id="cxp-desde"
            type="date"
            className="h-9 w-[150px]"
            value={filtros.desde ?? ""}
            onChange={(e) => set({ desde: e.target.value || null })}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="cxp-hasta" className="text-xs text-muted-foreground">
            Hasta
          </Label>
          <Input
            id="cxp-hasta"
            type="date"
            className="h-9 w-[150px]"
            value={filtros.hasta ?? ""}
            onChange={(e) => set({ hasta: e.target.value || null })}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Proveedor</Label>
          <SearchableSelect
            className="w-[220px]"
            options={[
              { value: TODOS, label: "Todos los proveedores" },
              ...proveedores.map((p) => ({ value: String(p.id), label: p.nombre })),
            ]}
            value={filtros.clienteId ? String(filtros.clienteId) : TODOS}
            onChange={(valor) =>
              set({ clienteId: valor === TODOS ? null : Number(valor) })
            }
            placeholder="Todos los proveedores"
            emptyText="No se encontró el proveedor"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Origen</Label>
          <Select
            value={filtros.origen ?? TODOS}
            onValueChange={(valor) =>
              set({ origen: valor === TODOS ? null : (valor as OrigenCxp) })
            }
          >
            <SelectTrigger className="h-9 w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas las compras</SelectItem>
              <SelectItem value="regular">Regulares</SelectItem>
              <SelectItem value="especial">Especiales</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Tipo de piña</Label>
          <Select
            value={filtros.tipoPina ?? TODOS}
            onValueChange={(valor) => set({ tipoPina: valor === TODOS ? null : valor })}
          >
            <SelectTrigger className="h-9 w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              <SelectItem value="IQF">IQF</SelectItem>
              <SelectItem value="Jugo">Jugo</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Procedencia</Label>
          <Select
            value={filtros.procedencia ?? TODOS}
            onValueChange={(valor) => set({ procedencia: valor === TODOS ? null : valor })}
          >
            <SelectTrigger className="h-9 w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas</SelectItem>
              <SelectItem value="campo">Campo</SelectItem>
              <SelectItem value="planta">Planta</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="h-9"
          onClick={() => onCambio({ ...filtrosIniciales, moneda: filtros.moneda })}
        >
          <FilterX className="mr-2 h-4 w-4" />
          Limpiar
        </Button>

        {(soloRegulares || filtros.moneda === "USD") && (
          <p className="w-full text-xs text-muted-foreground">
            {filtros.moneda === "USD"
              ? "En dólares solo hay compras regulares: las especiales siempre son en colones."
              : "Tipo de piña y procedencia solo existen en compras regulares, así que las especiales quedan fuera de este filtro."}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
