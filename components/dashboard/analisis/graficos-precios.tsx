"use client"

import { useMemo, useState } from "react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis, Bar, BarChart } from "recharts"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { Button } from "@/components/ui/button"
import { TarjetaGrafico } from "./tarjeta-grafico"
import {
  COLORES_SERIE,
  MAX_SERIES,
  claveSerie,
  colones,
  compacto,
  dolares,
  etiquetaPeriodo,
  etiquetaPeriodoLarga,
  kilos as fmtKilos,
} from "@/lib/analisis/consultas"
import type {
  FilaPrecioCompra,
  FilaPrecioVenta,
  GranoAnalisis,
  Moneda,
} from "@/types/analisis"

const ALTO = "h-[300px] w-full"

/** Botón de alternancia compacto para las opciones locales de cada gráfico. */
function Alternador<T extends string>({
  valor,
  opciones,
  onCambio,
}: {
  valor: T
  opciones: { valor: T; etiqueta: string }[]
  onCambio: (v: T) => void
}) {
  return (
    <div className="flex rounded-md border p-0.5">
      {opciones.map((o) => (
        <Button
          key={o.valor}
          type="button"
          size="sm"
          variant={valor === o.valor ? "secondary" : "ghost"}
          className="h-7 px-2.5 text-xs"
          onClick={() => onCambio(o.valor)}
        >
          {o.etiqueta}
        </Button>
      ))}
    </div>
  )
}

// ===========================================================================
// 1. Precio de venta por planta
// ===========================================================================

interface PropsPrecioVenta {
  datos: FilaPrecioVenta[]
  grano: GranoAnalisis
}

export function PrecioVentaPorPlanta({ datos, grano }: PropsPrecioVenta) {
  const [calidad, setCalidad] = useState<"IQF" | "Jugo" | "todas">("todas")
  const [moneda, setMoneda] = useState<Moneda>("USD")

  const { filas, config, series, recortadas, sinTipoCambio } = useMemo(() => {
    const relevantes = datos.filter((d) => calidad === "todas" || d.tipo_pina === calidad)

    // Las plantas se ordenan por kilos del período y se toman las primeras
    // cinco. El resto no se cicla en colores repetidos: se omite y se avisa.
    const kilosPorPlanta = new Map<string, number>()
    for (const fila of relevantes) {
      const nombre = fila.planta ?? "Sin planta"
      kilosPorPlanta.set(nombre, (kilosPorPlanta.get(nombre) ?? 0) + fila.kilos)
    }
    const ordenadas = [...kilosPorPlanta.entries()].sort((a, b) => b[1] - a[1])
    const visibles = ordenadas.slice(0, MAX_SERIES).map(([nombre]) => nombre)

    // Precio ponderado: se acumulan monto y kilos, y se divide al final.
    const acumulado = new Map<string, Map<string, { monto: number; kilos: number }>>()
    let faltantes = 0

    for (const fila of relevantes) {
      const nombre = fila.planta ?? "Sin planta"
      if (!visibles.includes(nombre)) continue

      const monto = moneda === "USD" ? fila.monto_usd : fila.monto_crc
      if (monto === null) {
        faltantes += fila.sin_tipo_cambio
        continue
      }

      if (!acumulado.has(fila.periodo)) acumulado.set(fila.periodo, new Map())
      const delPeriodo = acumulado.get(fila.periodo)!
      const previo = delPeriodo.get(nombre) ?? { monto: 0, kilos: 0 }
      delPeriodo.set(nombre, { monto: previo.monto + monto, kilos: previo.kilos + fila.kilos })
    }

    const filas = [...acumulado.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodo, plantasDelPeriodo]) => {
        const fila: Record<string, string | number | null> = {
          periodo,
          etiqueta: etiquetaPeriodo(periodo, grano),
        }
        for (const nombre of visibles) {
          const valor = plantasDelPeriodo.get(nombre)
          fila[claveSerie(nombre)] = valor && valor.kilos > 0 ? valor.monto / valor.kilos : null
        }
        return fila
      })

    const config: ChartConfig = {}
    visibles.forEach((nombre, i) => {
      config[claveSerie(nombre)] = { label: nombre, color: COLORES_SERIE[i] }
    })

    return {
      filas,
      config,
      series: visibles,
      recortadas: Math.max(0, ordenadas.length - MAX_SERIES),
      sinTipoCambio: faltantes,
    }
  }, [datos, calidad, moneda, grano])

  const avisos: string[] = []
  if (recortadas > 0) {
    avisos.push(
      `Se muestran las ${MAX_SERIES} plantas con más kilos; hay ${recortadas} más. Filtre por planta para verlas.`,
    )
  }
  if (moneda === "CRC" && sinTipoCambio > 0) {
    avisos.push(
      `${sinTipoCambio} ventas quedaron fuera porque no hay tipo de cambio cargado para su fecha.`,
    )
  }

  const formato = (v: number) => (moneda === "USD" ? dolares(v, 3) : colones(v, 2))

  return (
    <TarjetaGrafico
      titulo="Precio de venta por planta"
      descripcion="Precio por kilo ponderado por volumen, no promedio simple de la columna de precio."
      aviso={avisos.length ? avisos.join(" ") : null}
      vacio={filas.length === 0}
      acciones={
        <>
          <Alternador
            valor={calidad}
            onCambio={setCalidad}
            opciones={[
              { valor: "todas", etiqueta: "Todas" },
              { valor: "IQF", etiqueta: "IQF" },
              { valor: "Jugo", etiqueta: "Jugo" },
            ]}
          />
          <Alternador
            valor={moneda}
            onCambio={setMoneda}
            opciones={[
              { valor: "USD", etiqueta: "US$" },
              { valor: "CRC", etiqueta: "₡" },
            ]}
          />
        </>
      }
    >
      <ChartContainer config={config} className={ALTO}>
        <LineChart data={filas} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            fontSize={11}
            tickFormatter={(v) => (moneda === "USD" ? `$${v}` : `₡${compacto(Number(v))}`)}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                }
                formatter={(value, name) => [
                  `${formato(Number(value))} / kg`,
                  config[name as string]?.label ?? name,
                ]}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          {series.map((nombre) => (
            <Line
              key={nombre}
              dataKey={claveSerie(nombre)}
              type="monotone"
              stroke={`var(--color-${claveSerie(nombre)})`}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 3. Precio de compra
// ===========================================================================

const CONFIG_COMPRA: ChartConfig = {
  iqf: { label: "IQF", color: COLORES_SERIE[0] },
  jugo: { label: "Jugo", color: COLORES_SERIE[1] },
}

export function PrecioCompra({
  datos,
  grano,
}: {
  datos: FilaPrecioCompra[]
  grano: GranoAnalisis
}) {
  const { filas, sinTipoCambio } = useMemo(() => {
    const acumulado = new Map<string, { iqf: { m: number; k: number }; jugo: { m: number; k: number } }>()
    let faltantes = 0

    for (const fila of datos) {
      faltantes += fila.sin_tipo_cambio
      if (fila.monto_crc === null) continue

      if (!acumulado.has(fila.periodo)) {
        acumulado.set(fila.periodo, { iqf: { m: 0, k: 0 }, jugo: { m: 0, k: 0 } })
      }
      const destino = acumulado.get(fila.periodo)!
      const slot = fila.tipo_pina === "IQF" ? destino.iqf : destino.jugo
      slot.m += fila.monto_crc
      slot.k += fila.kilos
    }

    const filas = [...acumulado.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodo, v]) => ({
        periodo,
        etiqueta: etiquetaPeriodo(periodo, grano),
        iqf: v.iqf.k > 0 ? v.iqf.m / v.iqf.k : null,
        jugo: v.jugo.k > 0 ? v.jugo.m / v.jugo.k : null,
      }))

    return { filas, sinTipoCambio: faltantes }
  }, [datos, grano])

  return (
    <TarjetaGrafico
      titulo="Precio de compra"
      descripcion="Colones por kilo pagados a proveedores, ponderado por volumen."
      aviso={
        sinTipoCambio > 0
          ? `${sinTipoCambio} compras pagadas en dólares quedaron fuera por falta de tipo de cambio.`
          : null
      }
      vacio={filas.length === 0}
    >
      <ChartContainer config={CONFIG_COMPRA} className={ALTO}>
        <LineChart data={filas} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            fontSize={11}
            tickFormatter={(v) => `₡${compacto(Number(v))}`}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                }
                formatter={(value, name) => [
                  `${colones(Number(value), 2)} / kg`,
                  CONFIG_COMPRA[name as string]?.label ?? name,
                ]}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Line dataKey="iqf" type="monotone" stroke="var(--color-iqf)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls />
          <Line dataKey="jugo" type="monotone" stroke="var(--color-jugo)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls />
        </LineChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 4. Margen por kilo
// ===========================================================================

const CONFIG_MARGEN: ChartConfig = {
  venta: { label: "Precio de venta", color: COLORES_SERIE[0] },
  compra: { label: "Precio de compra", color: COLORES_SERIE[3] },
  margen: { label: "Margen", color: COLORES_SERIE[2] },
}

export function MargenPorKilo({
  venta,
  compra,
  grano,
}: {
  venta: FilaPrecioVenta[]
  compra: FilaPrecioCompra[]
  grano: GranoAnalisis
}) {
  const { filas, sinTipoCambio } = useMemo(() => {
    // Todo en colones: es la única forma de restar dos precios que se pactan en
    // monedas distintas. Las ventas en dólares ya vienen convertidas del RPC.
    const porPeriodo = new Map<
      string,
      { ventaM: number; ventaK: number; compraM: number; compraK: number }
    >()
    let faltantes = 0

    const asegurar = (periodo: string) => {
      if (!porPeriodo.has(periodo)) {
        porPeriodo.set(periodo, { ventaM: 0, ventaK: 0, compraM: 0, compraK: 0 })
      }
      return porPeriodo.get(periodo)!
    }

    for (const fila of venta) {
      faltantes += fila.sin_tipo_cambio
      if (fila.monto_crc === null) continue
      const destino = asegurar(fila.periodo)
      destino.ventaM += fila.monto_crc
      destino.ventaK += fila.kilos
    }

    for (const fila of compra) {
      faltantes += fila.sin_tipo_cambio
      if (fila.monto_crc === null) continue
      const destino = asegurar(fila.periodo)
      destino.compraM += fila.monto_crc
      destino.compraK += fila.kilos
    }

    const filas = [...porPeriodo.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodo, v]) => {
        const precioVenta = v.ventaK > 0 ? v.ventaM / v.ventaK : null
        const precioCompra = v.compraK > 0 ? v.compraM / v.compraK : null
        return {
          periodo,
          etiqueta: etiquetaPeriodo(periodo, grano),
          venta: precioVenta,
          compra: precioCompra,
          margen:
            precioVenta !== null && precioCompra !== null ? precioVenta - precioCompra : null,
        }
      })

    return { filas, sinTipoCambio: faltantes }
  }, [venta, compra, grano])

  return (
    <TarjetaGrafico
      titulo="Margen por kilo"
      descripcion="Precio de venta menos precio de compra, ambos en colones por kilo."
      aviso={
        sinTipoCambio > 0
          ? `${sinTipoCambio} registros quedaron fuera por falta de tipo de cambio. Cargue el histórico en Mantenimiento › Tipo de Cambio para que el margen sea completo.`
          : null
      }
      vacio={filas.length === 0}
    >
      <ChartContainer config={CONFIG_MARGEN} className={ALTO}>
        <LineChart data={filas} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            fontSize={11}
            tickFormatter={(v) => `₡${compacto(Number(v))}`}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                }
                formatter={(value, name) => [
                  `${colones(Number(value), 2)} / kg`,
                  CONFIG_MARGEN[name as string]?.label ?? name,
                ]}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Line dataKey="venta" type="monotone" stroke="var(--color-venta)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls />
          <Line dataKey="compra" type="monotone" stroke="var(--color-compra)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls />
          <Line dataKey="margen" type="monotone" stroke="var(--color-margen)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} connectNulls />
        </LineChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 8. Mix IQF contra Jugo
// ===========================================================================

const CONFIG_MIX: ChartConfig = {
  iqf: { label: "IQF", color: COLORES_SERIE[0] },
  jugo: { label: "Jugo", color: COLORES_SERIE[1] },
}

export function MixCalidad({
  datos,
  grano,
}: {
  datos: FilaPrecioVenta[]
  grano: GranoAnalisis
}) {
  const [unidad, setUnidad] = useState<"kilos" | "porcentaje">("porcentaje")

  const filas = useMemo(() => {
    const acumulado = new Map<string, { iqf: number; jugo: number }>()

    for (const fila of datos) {
      if (!acumulado.has(fila.periodo)) acumulado.set(fila.periodo, { iqf: 0, jugo: 0 })
      const destino = acumulado.get(fila.periodo)!
      if (fila.tipo_pina === "IQF") destino.iqf += fila.kilos
      else destino.jugo += fila.kilos
    }

    return [...acumulado.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodo, v]) => {
        const total = v.iqf + v.jugo
        return {
          periodo,
          etiqueta: etiquetaPeriodo(periodo, grano),
          iqf: unidad === "kilos" ? v.iqf : total > 0 ? (v.iqf / total) * 100 : 0,
          jugo: unidad === "kilos" ? v.jugo : total > 0 ? (v.jugo / total) * 100 : 0,
          kilosIqf: v.iqf,
          kilosJugo: v.jugo,
        }
      })
  }, [datos, grano, unidad])

  return (
    <TarjetaGrafico
      titulo="Mix IQF contra Jugo"
      descripcion="Proporción de kilos despachados por calidad. Explica caídas de ingreso que el precio por kilo no explica."
      vacio={filas.length === 0}
      acciones={
        <Alternador
          valor={unidad}
          onCambio={setUnidad}
          opciones={[
            { valor: "porcentaje", etiqueta: "%" },
            { valor: "kilos", etiqueta: "Kilos" },
          ]}
        />
      }
    >
      <ChartContainer config={CONFIG_MIX} className={ALTO}>
        <BarChart data={filas} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={52}
            fontSize={11}
            tickFormatter={(v) => (unidad === "porcentaje" ? `${v}%` : compacto(Number(v)))}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                }
                formatter={(value, name, item) => {
                  const fila = item?.payload as { kilosIqf: number; kilosJugo: number } | undefined
                  const enKilos = name === "iqf" ? fila?.kilosIqf : fila?.kilosJugo
                  return [
                    unidad === "porcentaje"
                      ? `${Number(value).toFixed(1)}% · ${fmtKilos(enKilos)}`
                      : fmtKilos(Number(value)),
                    CONFIG_MIX[name as string]?.label ?? name,
                  ]
                }}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          {/* 2px de separación entre segmentos para que el borde no se lea como dato. */}
          <Bar dataKey="iqf" stackId="mix" fill="var(--color-iqf)" stroke="var(--card)" strokeWidth={2} />
          <Bar dataKey="jugo" stackId="mix" fill="var(--color-jugo)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}
