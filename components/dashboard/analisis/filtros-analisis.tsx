"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { FiltrosAnalisis, GranoAnalisis, TipoPina } from "@/types/analisis"

interface Opcion {
  id: number
  nombre: string
}

/** Valor centinela: los Select de Radix no aceptan un item con value="". */
const TODOS = "todos"

function hoyCR(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" })
}

function isoLocal(fecha: Date): string {
  return fecha.toLocaleDateString("en-CA")
}

type Preset = "12meses" | "esteAno" | "anoAnterior" | "trimestre" | "personalizado"

function rangoDePreset(preset: Exclude<Preset, "personalizado">): { desde: string; hasta: string } {
  const hoy = new Date()
  const año = hoy.getFullYear()

  switch (preset) {
    case "esteAno":
      return { desde: `${año}-01-01`, hasta: hoyCR() }
    case "anoAnterior":
      return { desde: `${año - 1}-01-01`, hasta: `${año - 1}-12-31` }
    case "trimestre": {
      const desde = new Date(hoy)
      desde.setMonth(desde.getMonth() - 3)
      return { desde: isoLocal(desde), hasta: hoyCR() }
    }
    case "12meses":
    default: {
      const desde = new Date(hoy)
      desde.setMonth(desde.getMonth() - 12)
      return { desde: isoLocal(desde), hasta: hoyCR() }
    }
  }
}

/** Preset con el que abre la pantalla. */
const PRESET_INICIAL = "esteAno" as const

export function filtrosIniciales(): FiltrosAnalisis {
  const { desde, hasta } = rangoDePreset(PRESET_INICIAL)
  return {
    desde,
    hasta,
    grano: "mes",
    plantaId: null,
    clienteId: null,
    tipoPina: null,
    procedencia: null,
  }
}

interface Props {
  filtros: FiltrosAnalisis
  onCambio: (filtros: FiltrosAnalisis) => void
}

export function FiltrosAnalisisBar({ filtros, onCambio }: Props) {
  const [plantas, setPlantas] = useState<Opcion[]>([])
  const [clientes, setClientes] = useState<Opcion[]>([])
  const [preset, setPreset] = useState<Preset>(PRESET_INICIAL)

  useEffect(() => {
    const supabase = createClient()
    const cargar = async () => {
      const [{ data: plantasData }, { data: clientesData }] = await Promise.all([
        supabase.from("plantas").select("id, nombre").order("nombre"),
        supabase.from("clientes").select("id, nombre").order("nombre"),
      ])
      setPlantas(plantasData ?? [])
      setClientes(clientesData ?? [])
    }
    cargar()
  }, [])

  const aplicarPreset = (valor: Preset) => {
    setPreset(valor)
    if (valor === "personalizado") return
    onCambio({ ...filtros, ...rangoDePreset(valor) })
  }

  const cambiarFecha = (campo: "desde" | "hasta", valor: string) => {
    setPreset("personalizado")
    onCambio({ ...filtros, [campo]: valor })
  }

  const limpiar = () => {
    setPreset(PRESET_INICIAL)
    onCambio(filtrosIniciales())
  }

  const hayFiltrosDimension =
    filtros.plantaId !== null ||
    filtros.clienteId !== null ||
    filtros.tipoPina !== null ||
    filtros.procedencia !== null

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">
        <div className="space-y-1.5">
          <Label className="text-xs">Período</Label>
          <Select value={preset} onValueChange={(v) => aplicarPreset(v as Preset)}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="esteAno">Este año</SelectItem>
              <SelectItem value="anoAnterior">Año anterior</SelectItem>
              <SelectItem value="12meses">Últimos 12 meses</SelectItem>
              <SelectItem value="trimestre">Últimos 3 meses</SelectItem>
              <SelectItem value="personalizado">Personalizado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="f-desde">
            Desde
          </Label>
          <Input
            id="f-desde"
            type="date"
            className="h-9"
            value={filtros.desde}
            onChange={(e) => cambiarFecha("desde", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="f-hasta">
            Hasta
          </Label>
          <Input
            id="f-hasta"
            type="date"
            className="h-9"
            value={filtros.hasta}
            onChange={(e) => cambiarFecha("hasta", e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Ver por</Label>
          <Select
            value={filtros.grano}
            onValueChange={(v) => onCambio({ ...filtros, grano: v as GranoAnalisis })}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mes">Mes</SelectItem>
              <SelectItem value="semana">Semana</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Planta</Label>
          <Select
            value={filtros.plantaId === null ? TODOS : String(filtros.plantaId)}
            onValueChange={(v) =>
              onCambio({ ...filtros, plantaId: v === TODOS ? null : Number(v) })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas</SelectItem>
              {plantas.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Proveedor</Label>
          <Select
            value={filtros.clienteId === null ? TODOS : String(filtros.clienteId)}
            onValueChange={(v) =>
              onCambio({ ...filtros, clienteId: v === TODOS ? null : Number(v) })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              {clientes.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Tipo de piña</Label>
          <Select
            value={filtros.tipoPina ?? TODOS}
            onValueChange={(v) =>
              onCambio({ ...filtros, tipoPina: v === TODOS ? null : (v as TipoPina) })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas</SelectItem>
              <SelectItem value="IQF">IQF</SelectItem>
              <SelectItem value="Jugo">Jugo</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Procedencia</Label>
          <Select
            value={filtros.procedencia ?? TODOS}
            onValueChange={(v) =>
              onCambio({
                ...filtros,
                procedencia: v === TODOS ? null : (v as "campo" | "planta"),
              })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas</SelectItem>
              <SelectItem value="campo">Campo</SelectItem>
              <SelectItem value="planta">Planta</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {hayFiltrosDimension && (
        <div className="mt-3 flex justify-end">
          <Button variant="ghost" size="sm" onClick={limpiar}>
            Limpiar filtros
          </Button>
        </div>
      )}
    </div>
  )
}
