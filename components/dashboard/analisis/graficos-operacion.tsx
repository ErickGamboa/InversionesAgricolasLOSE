"use client"

import { useMemo } from "react"
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, XAxis, YAxis } from "recharts"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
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
  porcentaje,
} from "@/lib/analisis/consultas"
import type {
  FilaCastigo,
  FilaFlujo,
  FilaSocio,
  FilaVolumen,
  GranoAnalisis,
} from "@/types/analisis"

const ALTO = "h-[300px] w-full"

// ===========================================================================
// 2. Kilos comprados contra kilos vendidos
// ===========================================================================

const CONFIG_VOLUMEN: ChartConfig = {
  kilos_comprados: { label: "Comprados", color: COLORES_SERIE[0] },
  kilos_vendidos: { label: "Vendidos", color: COLORES_SERIE[2] },
}

export function VolumenCompraVenta({
  datos,
  grano,
}: {
  datos: FilaVolumen[]
  grano: GranoAnalisis
}) {
  const filas = useMemo(
    () =>
      datos.map((d) => ({
        ...d,
        etiqueta: etiquetaPeriodo(d.periodo, grano),
        diferencia: d.kilos_comprados - d.kilos_vendidos,
      })),
    [datos, grano],
  )

  return (
    <TarjetaGrafico
      titulo="Kilos comprados contra kilos vendidos"
      descripcion="La temporada de la piña, y la brecha entre lo que entró y lo que salió."
      vacio={filas.length === 0}
    >
      <ChartContainer config={CONFIG_VOLUMEN} className={ALTO}>
        <LineChart data={filas} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={52}
            fontSize={11}
            tickFormatter={(v) => compacto(Number(v))}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                }
                formatter={(value, name) => [
                  fmtKilos(Number(value)),
                  CONFIG_VOLUMEN[name as string]?.label ?? name,
                ]}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Line dataKey="kilos_comprados" type="monotone" stroke="var(--color-kilos_comprados)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
          <Line dataKey="kilos_vendidos" type="monotone" stroke="var(--color-kilos_vendidos)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 5. Castigo por planta
// ===========================================================================

export function CastigoPorPlanta({
  datos,
  grano,
}: {
  datos: FilaCastigo[]
  grano: GranoAnalisis
}) {
  const { ranking, evolucion, configEvolucion, plantasVisibles, costoTotal } = useMemo(() => {
    // Ranking: acumulado de todo el período, no promedio de porcentajes
    // (promediar porcentajes de meses con volúmenes distintos deforma el dato).
    const porPlanta = new Map<string, { reportados: number; castigo: number; costo: number }>()

    for (const fila of datos) {
      const nombre = fila.planta ?? "Sin planta"
      const previo = porPlanta.get(nombre) ?? { reportados: 0, castigo: 0, costo: 0 }
      porPlanta.set(nombre, {
        reportados: previo.reportados + fila.kilos_reportados,
        castigo: previo.castigo + fila.castigo_kilos,
        costo: previo.costo + fila.costo_castigo_usd,
      })
    }

    const ranking = [...porPlanta.entries()]
      .map(([planta, v]) => ({
        planta,
        pct: v.reportados > 0 ? (v.castigo / v.reportados) * 100 : 0,
        castigoKilos: v.castigo,
        costo: v.costo,
      }))
      .sort((a, b) => b.pct - a.pct)

    const plantasVisibles = ranking.slice(0, MAX_SERIES).map((r) => r.planta)

    const porPeriodo = new Map<string, Map<string, { reportados: number; castigo: number }>>()
    for (const fila of datos) {
      const nombre = fila.planta ?? "Sin planta"
      if (!plantasVisibles.includes(nombre)) continue
      if (!porPeriodo.has(fila.periodo)) porPeriodo.set(fila.periodo, new Map())
      const delPeriodo = porPeriodo.get(fila.periodo)!
      const previo = delPeriodo.get(nombre) ?? { reportados: 0, castigo: 0 }
      delPeriodo.set(nombre, {
        reportados: previo.reportados + fila.kilos_reportados,
        castigo: previo.castigo + fila.castigo_kilos,
      })
    }

    const evolucion = [...porPeriodo.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodo, plantas]) => {
        const fila: Record<string, string | number | null> = {
          periodo,
          etiqueta: etiquetaPeriodo(periodo, grano),
        }
        for (const nombre of plantasVisibles) {
          const v = plantas.get(nombre)
          fila[claveSerie(nombre)] = v && v.reportados > 0 ? (v.castigo / v.reportados) * 100 : null
        }
        return fila
      })

    const configEvolucion: ChartConfig = {}
    plantasVisibles.forEach((nombre, i) => {
      configEvolucion[claveSerie(nombre)] = { label: nombre, color: COLORES_SERIE[i] }
    })

    return {
      ranking,
      evolucion,
      configEvolucion,
      plantasVisibles,
      costoTotal: ranking.reduce((acc, r) => acc + r.costo, 0),
    }
  }, [datos, grano])

  const configRanking: ChartConfig = { pct: { label: "Castigo", color: COLORES_SERIE[3] } }

  return (
    <TarjetaGrafico
      titulo="Castigo aplicado por planta"
      descripcion="Kilos castigados sobre kilos reportados. El costo es lo que esos kilos habrían valido a su precio menos lo que la planta pagó."
      vacio={ranking.length === 0}
    >
      <div className="space-y-6">
        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Costo del castigo en el período
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{dolares(costoTotal)}</p>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Ranking de plantas</p>
          <ChartContainer
            config={configRanking}
            className="w-full"
            style={{ height: Math.max(160, ranking.length * 40) }}
          >
            <BarChart data={ranking} layout="vertical" margin={{ left: 8, right: 40 }}>
              <CartesianGrid horizontal={false} strokeDasharray="3 3" />
              <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => `${v}%`} />
              <YAxis
                type="category"
                dataKey="planta"
                tickLine={false}
                axisLine={false}
                width={110}
                fontSize={11}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, _name, item) => {
                      const fila = item?.payload as { castigoKilos: number; costo: number } | undefined
                      return [
                        `${porcentaje(Number(value))} · ${fmtKilos(fila?.castigoKilos)} · ${dolares(fila?.costo)}`,
                        "Castigo",
                      ]
                    }}
                  />
                }
              />
              <Bar dataKey="pct" fill="var(--color-pct)" radius={[0, 4, 4, 0]} barSize={18} />
            </BarChart>
          </ChartContainer>
        </div>

        {evolucion.length > 1 && (
          <div>
            <p className="mb-2 text-sm font-medium">Evolución del porcentaje</p>
            <ChartContainer config={configEvolucion} className="h-[240px] w-full">
              <LineChart data={evolucion} margin={{ left: 4, right: 12, top: 8 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  fontSize={11}
                  tickFormatter={(v) => `${v}%`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) =>
                        etiquetaPeriodoLarga(String(payload?.[0]?.payload?.periodo ?? ""), grano)
                      }
                      formatter={(value, name) => [
                        porcentaje(Number(value)),
                        configEvolucion[name as string]?.label ?? name,
                      ]}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                {plantasVisibles.map((nombre) => (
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
          </div>
        )}
      </div>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 6. Ingresos contra egresos
// ===========================================================================

const CONFIG_FLUJO: ChartConfig = {
  ingreso: { label: "Ingresos", color: COLORES_SERIE[0] },
  egreso: { label: "Egresos", color: COLORES_SERIE[3] },
  resultado: { label: "Resultado", color: COLORES_SERIE[2] },
}

export function FlujoPeriodo({ datos, grano }: { datos: FilaFlujo[]; grano: GranoAnalisis }) {
  const { filas, sinTipoCambio } = useMemo(() => {
    let faltantes = 0
    const filas = datos.map((d) => {
      faltantes += d.sin_tipo_cambio
      const ingreso = (d.ingreso_ventas ?? 0) + d.ingreso_transporte
      const egreso =
        (d.egreso_compras_regulares ?? 0) +
        d.egreso_compras_especiales +
        d.egreso_transporte_contratado +
        d.egreso_diesel +
        d.egreso_planilla
      return {
        periodo: d.periodo,
        etiqueta: etiquetaPeriodo(d.periodo, grano),
        ingreso,
        egreso,
        resultado: ingreso - egreso,
      }
    })
    return { filas, sinTipoCambio: faltantes }
  }, [datos, grano])

  return (
    <TarjetaGrafico
      titulo="Ingresos contra egresos"
      descripcion="Todo convertido a colones. Egresos incluyen compras, transporte contratado, diesel y planilla."
      aviso={
        sinTipoCambio > 0
          ? `${sinTipoCambio} registros en dólares no tienen tipo de cambio para su fecha y no están sumados. Los totales están incompletos hasta cargar el histórico.`
          : null
      }
      vacio={filas.length === 0}
    >
      <ChartContainer config={CONFIG_FLUJO} className={ALTO}>
        {/* ComposedChart, no BarChart: las tres series comparten el mismo eje en
            colones, así que resultado puede ir como línea sin un segundo eje. */}
        <ComposedChart data={filas} margin={{ left: 4, right: 12, top: 8 }} barGap={2}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={60}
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
                  colones(Number(value)),
                  CONFIG_FLUJO[name as string]?.label ?? name,
                ]}
              />
            }
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="ingreso" fill="var(--color-ingreso)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="egreso" fill="var(--color-egreso)" radius={[4, 4, 0, 0]} />
          <Line dataKey="resultado" type="monotone" stroke="var(--color-resultado)" strokeWidth={2.5} dot={false} />
        </ComposedChart>
      </ChartContainer>
    </TarjetaGrafico>
  )
}

// ===========================================================================
// 7. A quién le compro y a quién le vendo
// ===========================================================================

const TOP_SOCIOS = 8

function ListaSocios({
  titulo,
  filas,
  color,
}: {
  titulo: string
  filas: { nombre: string; kilos: number; monto: number | null; pct: number }[]
  color: string
}) {
  const config: ChartConfig = { kilos: { label: "Kilos", color } }

  if (filas.length === 0) {
    return (
      <div>
        <p className="mb-2 text-sm font-medium">{titulo}</p>
        <p className="py-8 text-center text-sm text-muted-foreground">Sin movimientos.</p>
      </div>
    )
  }

  return (
    <div>
      <p className="mb-2 text-sm font-medium">{titulo}</p>
      <ChartContainer
        config={config}
        className="w-full"
        style={{ height: Math.max(160, filas.length * 34) }}
      >
        <BarChart data={filas} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid horizontal={false} strokeDasharray="3 3" />
          <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => compacto(Number(v))} />
          <YAxis type="category" dataKey="nombre" tickLine={false} axisLine={false} width={120} fontSize={11} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={(value, _name, item) => {
                  const fila = item?.payload as { monto: number | null; pct: number } | undefined
                  return [
                    `${fmtKilos(Number(value))} · ${colones(fila?.monto)} · ${porcentaje(fila?.pct)} del total`,
                    "Volumen",
                  ]
                }}
              />
            }
          />
          <Bar dataKey="kilos" fill="var(--color-kilos)" radius={[0, 4, 4, 0]} barSize={16} />
        </BarChart>
      </ChartContainer>
    </div>
  )
}

export function RankingSocios({ datos }: { datos: FilaSocio[] }) {
  const { proveedores, plantas, concentracion } = useMemo(() => {
    const armar = (tipo: "proveedor" | "planta") => {
      const delTipo = datos.filter((d) => d.tipo === tipo)
      const total = delTipo.reduce((acc, d) => acc + d.kilos, 0)
      return {
        total,
        filas: delTipo
          .slice()
          .sort((a, b) => b.kilos - a.kilos)
          .slice(0, TOP_SOCIOS)
          .map((d) => ({
            nombre: d.nombre,
            kilos: d.kilos,
            monto: d.monto_crc,
            pct: total > 0 ? (d.kilos / total) * 100 : 0,
          })),
      }
    }

    const prov = armar("proveedor")
    const pl = armar("planta")

    const top3 = prov.filas.slice(0, 3).reduce((acc, f) => acc + f.pct, 0)

    return { proveedores: prov.filas, plantas: pl.filas, concentracion: top3 }
  }, [datos])

  return (
    <TarjetaGrafico
      titulo="A quién le compro y a quién le vendo"
      descripcion={`Kilos del período por socio. Los tres proveedores más grandes concentran ${porcentaje(concentracion)} del volumen comprado.`}
      vacio={proveedores.length === 0 && plantas.length === 0}
    >
      <div className="grid gap-8 lg:grid-cols-2">
        <ListaSocios titulo="Proveedores" filas={proveedores} color={COLORES_SERIE[0]} />
        <ListaSocios titulo="Plantas" filas={plantas} color={COLORES_SERIE[2]} />
      </div>
    </TarjetaGrafico>
  )
}
