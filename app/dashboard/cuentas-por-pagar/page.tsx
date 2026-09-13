"use client"

import { useMemo, useState } from "react"
import useSWR from "swr"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
  FiltrosCxpBar,
  filtrosIniciales,
} from "@/components/dashboard/cuentas-por-pagar/filtros-cxp"
import { TablaProveedores } from "@/components/dashboard/cuentas-por-pagar/tabla-proveedores"
import { DetalleProveedor } from "@/components/dashboard/cuentas-por-pagar/detalle-proveedor"
import { DialogoPago } from "@/components/dashboard/cuentas-por-pagar/dialogo-pago"
import { HistoricoLotes } from "@/components/dashboard/cuentas-por-pagar/historico-lotes"
import {
  cargarDocumentos,
  cargarLotes,
  cargarProveedores,
  cargarResumen,
  cargarTiposPago,
  esMigracionPendiente,
  monto,
} from "@/lib/cuentas-por-pagar/consultas"
import type { FiltrosCxp } from "@/types/cuentas-por-pagar"

export default function CuentasPorPagarPage() {
  const { allowed, loading: loadingRol } = useRoleGuard(MODULE_ROLES.cuentasPorPagar)
  const [filtros, setFiltros] = useState<FiltrosCxp>(filtrosIniciales)
  const [dialogoAbierto, setDialogoAbierto] = useState(false)

  const clave = JSON.stringify(filtros)

  const {
    data: resumen = [],
    error,
    isLoading,
    mutate: recargarResumen,
  } = useSWR(allowed ? ["cxp-resumen", clave] : null, () => cargarResumen(filtros), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  })

  // El detalle solo se pide cuando hay un proveedor elegido: es la cola de un
  // proveedor, no el histórico entero del sistema.
  const {
    data: documentos = [],
    isLoading: cargandoDetalle,
    mutate: recargarDetalle,
  } = useSWR(
    allowed && filtros.clienteId ? ["cxp-documentos", clave] : null,
    () => cargarDocumentos(filtros),
    { keepPreviousData: false, revalidateOnFocus: false },
  )

  const {
    data: lotes = [],
    isLoading: cargandoLotes,
    mutate: recargarLotes,
  } = useSWR(
    allowed ? ["cxp-lotes", filtros.clienteId] : null,
    () => cargarLotes(filtros),
    { revalidateOnFocus: false },
  )

  const { data: proveedores = [] } = useSWR(
    allowed ? "cxp-proveedores" : null,
    cargarProveedores,
  )
  const { data: tiposPago = [] } = useSWR(allowed ? "cxp-tipos-pago" : null, cargarTiposPago)

  const seleccionado = useMemo(
    () => resumen.find((r) => r.cliente_id === filtros.clienteId) ?? null,
    [resumen, filtros.clienteId],
  )

  // El total del pago es exactamente lo que muestra el detalle en pantalla, y
  // es lo que se manda de vuelta como control al registrar el pago.
  const totalFiltrado = useMemo(
    () => documentos.reduce((acc, d) => acc + d.monto, 0),
    [documentos],
  )

  const puedePagar =
    filtros.clienteId !== null && documentos.length > 0 && !cargandoDetalle && totalFiltrado > 0

  const recargarTodo = () => {
    recargarResumen()
    recargarDetalle()
    recargarLotes()
  }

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
              <BreadcrumbPage>Cuentas por Pagar</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="space-y-4 p-4 md:p-6">
        <FiltrosCxpBar filtros={filtros} onCambio={setFiltros} proveedores={proveedores} />

        {migracionPendiente && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            El módulo todavía no existe en la base de datos. Ejecute
            <code className="mx-1">migrations/20260912_cuentas_por_pagar.sql</code>
            en el editor SQL de Supabase.
          </p>
        )}

        {error && !migracionPendiente && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error instanceof Error ? error.message : "No se pudieron cargar los datos."}
          </p>
        )}

        <Tabs defaultValue="pendientes">
          <TabsList>
            <TabsTrigger value="pendientes">Pendientes</TabsTrigger>
            <TabsTrigger value="historico">Histórico de pagos</TabsTrigger>
          </TabsList>

          <TabsContent value="pendientes" className="space-y-4">
            <Card>
              <CardContent className="p-0">
                <TablaProveedores
                  filas={resumen}
                  moneda={filtros.moneda}
                  seleccionado={filtros.clienteId}
                  onSeleccionar={(clienteId) => setFiltros({ ...filtros, clienteId })}
                  cargando={isLoading && resumen.length === 0}
                />
              </CardContent>
            </Card>

            {filtros.clienteId !== null && (
              <>
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setFiltros({ ...filtros, clienteId: null })}
                  >
                    Ver todos los proveedores
                  </Button>
                </div>

                <Card>
                  <CardContent className="p-4">
                    <DetalleProveedor
                      proveedor={seleccionado?.proveedor ?? "Proveedor"}
                      documentos={documentos}
                      moneda={filtros.moneda}
                      cargando={cargandoDetalle}
                    />
                  </CardContent>
                </Card>
              </>
            )}

            {/* Barra de pago: no se va con el scroll porque es el número que
                decide la acción. */}
            <div className="sticky bottom-0 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  {puedePagar ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {seleccionado?.proveedor} · {documentos.length}{" "}
                        {documentos.length === 1 ? "documento" : "documentos"}
                      </p>
                      <p className="text-xl font-semibold tabular-nums">
                        Total a pagar {monto(totalFiltrado, filtros.moneda)}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {filtros.clienteId === null
                        ? "Elija un proveedor de la lista para poder pagar: un pago es a una sola persona."
                        : "Este proveedor no tiene documentos pendientes con estos filtros."}
                    </p>
                  )}
                </div>
                <Button size="lg" disabled={!puedePagar} onClick={() => setDialogoAbierto(true)}>
                  Pagar todo lo filtrado
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="historico">
            <Card>
              <CardContent className="p-0">
                <HistoricoLotes
                  lotes={lotes}
                  cargando={cargandoLotes && lotes.length === 0}
                  onRevertido={recargarTodo}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {filtros.clienteId !== null && (
        <DialogoPago
          abierto={dialogoAbierto}
          onOpenChange={setDialogoAbierto}
          proveedor={seleccionado?.proveedor ?? "Proveedor"}
          clienteId={filtros.clienteId}
          filtros={filtros}
          documentos={documentos.length}
          total={totalFiltrado}
          tiposPago={tiposPago}
          onPagado={recargarTodo}
        />
      )}
    </>
  )
}
