"use client"

import { useState } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { format, parseISO } from "date-fns"
import { es } from "date-fns/locale"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BreadcrumbHome } from "@/components/dashboard/breadcrumb-home"
import { useRoleGuard } from "@/hooks/use-role-guard"
import { MODULE_ROLES } from "@/lib/permissions"
import type { TipoCambio } from "@/types/tipo-cambio"
import { Plus, RefreshCw, Download, Trash2, Pencil } from "lucide-react"

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json()
  if (!res.ok) throw new Error(json.error ?? "No se pudo cargar el tipo de cambio")
  return json
}

/** Hoy en hora de Costa Rica, igual que el resto de formularios del sistema. */
function hoyCR(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" })
}

function formatearFecha(fecha: string): string {
  return format(parseISO(fecha), "dd MMM yyyy", { locale: es })
}

function formatearMonto(valor: number | string): string {
  return Number(valor).toLocaleString("es-CR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export default function TiposCambioPage() {
  const { allowed, loading: loadingRol } = useRoleGuard(MODULE_ROLES.tiposCambio)

  const { data, error, isLoading, mutate } = useSWR(
    allowed ? "/api/tipos-cambio" : null,
    fetcher,
  )

  const [dialogAbierto, setDialogAbierto] = useState(false)
  const [editando, setEditando] = useState<TipoCambio | null>(null)
  const [porBorrar, setPorBorrar] = useState<TipoCambio | null>(null)
  const [dialogHistorico, setDialogHistorico] = useState(false)
  const [sincronizando, setSincronizando] = useState(false)
  const [guardando, setGuardando] = useState(false)

  const [form, setForm] = useState({ fecha: hoyCR(), compra: "", venta: "" })
  const [rango, setRango] = useState(() => {
    const hasta = hoyCR()
    const desde = new Date()
    desde.setFullYear(desde.getFullYear() - 1)
    return { desde: desde.toLocaleDateString("en-CA"), hasta }
  })

  const registros: TipoCambio[] = data?.data ?? []
  const migracionPendiente = Boolean(data?.migracionPendiente)
  const ultimo = registros[0]

  const abrirNuevo = () => {
    setEditando(null)
    setForm({ fecha: hoyCR(), compra: "", venta: "" })
    setDialogAbierto(true)
  }

  const abrirEdicion = (registro: TipoCambio) => {
    setEditando(registro)
    setForm({
      fecha: registro.fecha,
      compra: String(registro.compra),
      venta: String(registro.venta),
    })
    setDialogAbierto(true)
  }

  const guardar = async () => {
    setGuardando(true)
    try {
      const res = await fetch("/api/tipos-cambio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: form.fecha,
          compra: Number(form.compra),
          venta: Number(form.venta),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)

      toast.success(editando ? "Tipo de cambio actualizado" : "Tipo de cambio guardado")
      setDialogAbierto(false)
      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar")
    } finally {
      setGuardando(false)
    }
  }

  const borrar = async () => {
    if (!porBorrar) return
    try {
      const res = await fetch(`/api/tipos-cambio?fecha=${porBorrar.fecha}`, { method: "DELETE" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)

      toast.success("Registro eliminado")
      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar")
    } finally {
      setPorBorrar(null)
    }
  }

  const sincronizar = async (desde?: string, hasta?: string) => {
    setSincronizando(true)
    try {
      const params = new URLSearchParams()
      if (desde) params.set("desde", desde)
      if (hasta) params.set("hasta", hasta)
      const query = params.toString()

      const res = await fetch(`/api/tipos-cambio/sync${query ? `?${query}` : ""}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)

      toast.success(json.mensaje ?? `Se guardaron ${json.dias} días`)
      setDialogHistorico(false)
      mutate()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo sincronizar")
    } finally {
      setSincronizando(false)
    }
  }

  if (loadingRol || !allowed) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    )
  }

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
              <BreadcrumbPage>Tipo de Cambio</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="space-y-4 p-4 md:p-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Tipo de Cambio</CardTitle>
              <CardDescription>
                Colones por dólar. Se usa para convertir las ventas a plantas y las compras
                pagadas en dólares dentro del módulo de Análisis.
              </CardDescription>
              {ultimo && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Último registro: <span className="font-medium text-foreground">{formatearFecha(ultimo.fecha)}</span>
                  {" · compra "}
                  <span className="font-medium text-foreground">₡{formatearMonto(ultimo.compra)}</span>
                  {" · venta "}
                  <span className="font-medium text-foreground">₡{formatearMonto(ultimo.venta)}</span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => sincronizar()} disabled={sincronizando}>
                <RefreshCw className={`mr-2 h-4 w-4 ${sincronizando ? "animate-spin" : ""}`} />
                Sincronizar
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDialogHistorico(true)}>
                <Download className="mr-2 h-4 w-4" />
                Cargar histórico
              </Button>
              <Button size="sm" onClick={abrirNuevo}>
                <Plus className="mr-2 h-4 w-4" />
                Agregar
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            {migracionPendiente && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                La tabla <code>tipos_cambio</code> todavía no existe en la base de datos. Ejecute
                <code className="mx-1">migrations/20260815_tipos_cambio.sql</code>.
              </p>
            )}

            {error && !migracionPendiente && (
              <p className="text-sm text-destructive">{error.message}</p>
            )}

            {isLoading ? (
              <div className="flex h-32 items-center justify-center">
                <Spinner />
              </div>
            ) : registros.length === 0 && !migracionPendiente ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay tipos de cambio cargados. Use &ldquo;Sincronizar&rdquo; para traer el de hoy o
                &ldquo;Cargar histórico&rdquo; para traer los meses anteriores.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead className="text-right">Compra</TableHead>
                      <TableHead className="text-right">Venta</TableHead>
                      <TableHead>Fuente</TableHead>
                      <TableHead className="w-24 text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {registros.map((registro) => (
                      <TableRow key={registro.fecha}>
                        <TableCell className="font-medium">{formatearFecha(registro.fecha)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          ₡{formatearMonto(registro.compra)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          ₡{formatearMonto(registro.venta)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={registro.fuente === "manual" ? "secondary" : "outline"}>
                            {registro.fuente}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" onClick={() => abrirEdicion(registro)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setPorBorrar(registro)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Alta y corrección manual */}
      <Dialog open={dialogAbierto} onOpenChange={setDialogAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando ? "Corregir tipo de cambio" : "Agregar tipo de cambio"}</DialogTitle>
            <DialogDescription>
              Un valor digitado a mano queda marcado como &ldquo;manual&rdquo; y la sincronización
              automática no lo sobrescribe.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fecha">Fecha</Label>
              <Input
                id="fecha"
                type="date"
                value={form.fecha}
                disabled={Boolean(editando)}
                onChange={(e) => setForm((f) => ({ ...f, fecha: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="compra">Compra (₡)</Label>
                <Input
                  id="compra"
                  type="number"
                  step="0.0001"
                  inputMode="decimal"
                  value={form.compra}
                  onChange={(e) => setForm((f) => ({ ...f, compra: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="venta">Venta (₡)</Label>
                <Input
                  id="venta"
                  type="number"
                  step="0.0001"
                  inputMode="decimal"
                  value={form.venta}
                  onChange={(e) => setForm((f) => ({ ...f, venta: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogAbierto(false)}>
              Cancelar
            </Button>
            <Button onClick={guardar} disabled={guardando || !form.fecha || !form.compra || !form.venta}>
              {guardando ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Carga de histórico */}
      <Dialog open={dialogHistorico} onOpenChange={setDialogHistorico}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cargar histórico</DialogTitle>
            <DialogDescription>
              Trae del BCCR todos los días publicados en el rango. Requiere tener configuradas las
              credenciales del BCCR; sin ellas solo se puede traer el tipo de cambio de hoy.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="desde">Desde</Label>
              <Input
                id="desde"
                type="date"
                value={rango.desde}
                onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="hasta">Hasta</Label>
              <Input
                id="hasta"
                type="date"
                value={rango.hasta}
                onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogHistorico(false)}>
              Cancelar
            </Button>
            <Button onClick={() => sincronizar(rango.desde, rango.hasta)} disabled={sincronizando}>
              {sincronizando ? "Cargando…" : "Cargar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(porBorrar)} onOpenChange={(abierto) => !abierto && setPorBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este tipo de cambio?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el registro del {porBorrar ? formatearFecha(porBorrar.fecha) : ""}. Los
              montos de ese día pasarán a usar el último tipo de cambio anterior.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={borrar}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
