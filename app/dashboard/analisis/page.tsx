"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Card, CardContent } from "@/components/ui/card"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { BreadcrumbHome } from "@/components/dashboard/breadcrumb-home"
import { useRoleGuard } from "@/hooks/use-role-guard"
import { MODULE_ROLES } from "@/lib/permissions"
import {
  FiltrosAnalisisBar,
  filtrosIniciales,
} from "@/components/dashboard/analisis/filtros-analisis"
import {
  MargenPorKilo,
  MixCalidad,
  PrecioCompra,
  PrecioVentaPorPlanta,
} from "@/components/dashboard/analisis/graficos-precios"
import {
  CastigoPorPlanta,
  FlujoPeriodo,
  RankingSocios,
  VolumenCompraVenta,
} from "@/components/dashboard/analisis/graficos-operacion"
import {
  cargarAnalisis,
  colones,
  esMigracionPendiente,
  kilos as fmtKilos,
} from "@/lib/analisis/consultas"
import type { FiltrosAnalisis } from "@/types/analisis"

function Kpi({ etiqueta, valor, nota }: { etiqueta: string; valor: string; nota?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
        <p className="mt-1 text-xl font-semibold tabular-nums">{valor}</p>
        {nota && <p className="mt-0.5 text-xs text-muted-foreground">{nota}</p>}
      </CardContent>
    </Card>
  )
}

export default function AnalisisPage() {
  const { allowed, loading: loadingRol } = useRoleGuard(MODULE_ROLES.analisis)
  const [filtros, setFiltros] = useState<FiltrosAnalisis>(filtrosIniciales)

  const clave = allowed ? ["analisis", JSON.stringify(filtros)] : null
  const { data, error, isLoading } = useSWR(clave, () => cargarAnalisis(filtros), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  })

  const resumen = useMemo(() => {
    if (!data) return null

    const ingresos = data.flujo.reduce(
      (acc, f) => acc + (f.ingreso_ventas ?? 0) + f.ingreso_transporte,
      0,
    )
    const egresos = data.flujo.reduce(
      (acc, f) =>
        acc +
        (f.egreso_compras_regulares ?? 0) +
        f.egreso_compras_especiales +
        f.egreso_transporte_contratado +
        f.egreso_diesel +
        f.egreso_planilla,
      0,
    )

    const kilosVendidos = data.volumen.reduce((acc, v) => acc + v.kilos_vendidos, 0)
    const kilosComprados = data.volumen.reduce((acc, v) => acc + v.kilos_comprados, 0)

    const ventaMonto = data.preciosVenta.reduce((acc, v) => acc + (v.monto_crc ?? 0), 0)
    const ventaKilos = data.preciosVenta.reduce(
      (acc, v) => acc + (v.monto_crc === null ? 0 : v.kilos),
      0,
    )
    const compraMonto = data.preciosCompra.reduce((acc, c) => acc + (c.monto_crc ?? 0), 0)
    const compraKilos = data.preciosCompra.reduce(
      (acc, c) => acc + (c.monto_crc === null ? 0 : c.kilos),
      0,
    )

    const margen =
      ventaKilos > 0 && compraKilos > 0 ? ventaMonto / ventaKilos - compraMonto / compraKilos : null

    return { ingresos, egresos, kilosVendidos, kilosComprados, margen }
  }, [data])

  if (loadingRol || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    )
  }

  const migracionPendiente = esMigracionPendiente(error)

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 h-4" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbHome />
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Análisis</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="space-y-4 p-4 md:p-6">
        <FiltrosAnalisisBar filtros={filtros} onCambio={setFiltros} />

        {migracionPendiente && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Las funciones de análisis todavía no existen en la base de datos. Ejecute
            <code className="mx-1">migrations/20260815_analisis_funciones.sql</code> en el editor SQL
            de Supabase.
          </p>
        )}

        {error && !migracionPendiente && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "No se pudieron cargar los datos."}
          </p>
        )}

        {isLoading && !data ? (
          <div className="flex h-64 items-center justify-center">
            <Spinner />
          </div>
        ) : data ? (
          <>
            {resumen && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Kpi etiqueta="Ingresos" valor={colones(resumen.ingresos)} />
                <Kpi etiqueta="Egresos" valor={colones(resumen.egresos)} />
                <Kpi
                  etiqueta="Resultado"
                  valor={colones(resumen.ingresos - resumen.egresos)}
                  nota="Ingresos menos egresos del período"
                />
                <Kpi
                  etiqueta="Kilos vendidos"
                  valor={fmtKilos(resumen.kilosVendidos)}
                  nota={`Comprados: ${fmtKilos(resumen.kilosComprados)}`}
                />
                <Kpi
                  etiqueta="Margen por kilo"
                  valor={resumen.margen === null ? "—" : `${colones(resumen.margen, 2)} / kg`}
                  nota="Venta menos compra, ponderado"
                />
              </div>
            )}

            <div className="grid gap-4">
              <PrecioVentaPorPlanta datos={data.preciosVenta} grano={filtros.grano} />
              <VolumenCompraVenta datos={data.volumen} grano={filtros.grano} />
              <PrecioCompra datos={data.preciosCompra} grano={filtros.grano} />
              <MargenPorKilo
                venta={data.preciosVenta}
                compra={data.preciosCompra}
                grano={filtros.grano}
              />
              <CastigoPorPlanta datos={data.castigo} grano={filtros.grano} />
              <FlujoPeriodo datos={data.flujo} grano={filtros.grano} />
              <RankingSocios datos={data.socios} />
              <MixCalidad datos={data.preciosVenta} grano={filtros.grano} />
            </div>
          </>
        ) : null}
      </div>
    </>
  )
}
