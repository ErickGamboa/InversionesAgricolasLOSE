"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { createClient } from "@/lib/supabase/client"
import { Plus, Search, Filter, History, Truck, CalendarDays, Users, Scale } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { SearchableSelect } from "@/components/ui/searchable-select"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { ReceptionCard } from "@/components/dashboard/recepcion/reception-card"
import { CreateReceptionDialog } from "@/components/dashboard/recepcion/create-reception-dialog"
import { ReceptionDetailDialog } from "@/components/dashboard/recepcion/reception-detail-dialog"
import { Recepcion } from "@/types/recepcion"
import { toast } from "sonner"
import { useRoleGuard } from "@/hooks/use-role-guard"
import { MODULE_ROLES } from "@/lib/permissions"

const PAGE_SIZE = 20

// Trae TODAS las filas de una consulta paginando, para superar el tope de filas del
// servidor (~1000). buildQuery recibe el rango [from, to] y devuelve la consulta Supabase.
async function fetchAllPaged<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
  page = 1000,
): Promise<T[]> {
  const all: T[] = []
  let from = 0
  // Cota de seguridad para no ciclar indefinidamente
  for (let i = 0; i < 100; i++) {
    const { data, error } = await buildQuery(from, from + page - 1)
    if (error) throw error
    const chunk = data || []
    all.push(...chunk)
    if (chunk.length < page) break
    from += page
  }
  return all
}

// Rango por defecto de la pestaña "Kilos por Chofer": desde hoy 00:00 hasta hoy 11:59 pm.
// La hora "hasta" por defecto abarca todo el día; el usuario puede cambiarla manualmente.
// Devuelve strings para inputs datetime-local (YYYY-MM-DDTHH:mm).
function getTodayDatetimeRange(): { desde: string; hasta: string } {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const fecha = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  return {
    desde: `${fecha}T00:00`,
    hasta: `${fecha}T23:59`,
  }
}

function buildPageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const pages: (number | "ellipsis")[] = [1]
  if (current > 3) pages.push("ellipsis")
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  for (let i = start; i <= end; i++) pages.push(i)
  if (current < total - 2) pages.push("ellipsis")
  pages.push(total)
  return pages
}

export default function RecepcionPage() {
  const { allowed, loading: guardLoading } = useRoleGuard(MODULE_ROLES.recepcion)
  const [recepciones, setRecepciones] = useState<Recepcion[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState("patio")
  const [searchTerm, setSearchTerm] = useState("")

  // Kilos actualmente en patio (bines sin despachar/finalizar)
  const [kilosEnPatio, setKilosEnPatio] = useState(0)

  // Historico: pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)

  // Historico: date range filter
  const [fechaDesde, setFechaDesde] = useState("")
  const [fechaHasta, setFechaHasta] = useState("")

  // Historico: chofer interno filter
  const [choferFiltro, setChoferFiltro] = useState("")
  const [choferes, setChoferes] = useState<{ id: number; nombre: string }[]>([])

  // Kilos por Chofer: rango fecha/hora (datetime-local) y datos agregados
  const [kilosDesde, setKilosDesde] = useState("")
  const [kilosHasta, setKilosHasta] = useState("")
  // Kilos por Chofer: filtros de chofer de salida y tipo de piña
  const [kilosChofer, setKilosChofer] = useState("")
  const [kilosTipoPina, setKilosTipoPina] = useState("")
  const [kilosPorChofer, setKilosPorChofer] = useState<
    { key: string; nombre: string; kilos: number; bines: number }[]
  >([])
  const [kilosChoferLoading, setKilosChoferLoading] = useState(false)
  const kilosReqRef = useRef(0)

  // Dialog states
  const [showCreate, setShowCreate] = useState(false)
  const [selectedReceptionId, setSelectedReceptionId] = useState<number | null>(null)
  const [showDetail, setShowDetail] = useState(false)

  const supabase = createClient()

  // Load internal drivers once on mount
  useEffect(() => {
    if (!allowed) return
    supabase
      .from("choferes")
      .select("id, nombre")
      .eq("tipo", "interno")
      .eq("activo", true)
      .order("nombre")
      .then(({ data }) => {
        if (data) setChoferes(data as any)
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed])

  // Reset all historico state when switching tabs
  useEffect(() => {
    setCurrentPage(1)
    setFechaDesde("")
    setFechaHasta("")
    setChoferFiltro("")
    setSearchTerm("")
    // Al entrar a "Kilos por Chofer", por defecto solo hoy (fecha y hora)
    if (activeTab === "kilos") {
      const { desde, hasta } = getTodayDatetimeRange()
      setKilosDesde(desde)
      setKilosHasta(hasta)
      setKilosChofer("")
      setKilosTipoPina("")
    }
  }, [activeTab])

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [fechaDesde, fechaHasta, choferFiltro])

  // Suma de kilos en patio (bines en_patio), independiente de la pestaña activa
  const fetchKilosEnPatio = useCallback(async () => {
    const { data, error } = await supabase
      .from("recepcion_bines")
      .select("peso_neto")
      .eq("estado", "en_patio")
      .limit(10000)

    if (error) {
      console.error(error)
      return
    }

    const total = (data as { peso_neto: number | null }[]).reduce(
      (acc, b) => acc + (b.peso_neto || 0),
      0
    )
    setKilosEnPatio(total)
  }, [supabase])

  const fetchRecepciones = useCallback(async () => {
    // La pestaña de kilos por chofer tiene su propio fetch
    if (activeTab === "kilos") {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      if (activeTab === "patio") {
        const { data, error } = await supabase
          .from("recepciones")
          .select(`
            *,
            clientes (nombre),
            choferes (nombre),
            recepcion_bines (
              id,
              peso_neto,
              estado
            )
          `)
          .eq("estado", "pendiente")
          .order("fecha_creacion", { ascending: false })
          .limit(1000)

        if (error) throw error
        setRecepciones(data as any)
        return
      }

      // Historico: paginated + date-filtered + optional chofer filter

      // If filtering by chofer, first resolve which recepcion IDs qualify.
      // El chofer del filtro es quien SE LLEVÓ la fruta (chofer_salida_id, por bin),
      // así que el rango de fechas se mide sobre la fecha de despacho, no la de llegada.
      let matchingIds: number[] | null = null
      if (choferFiltro) {
        const binesData = await fetchAllPaged<{ recepcion_id: number }>((from, to) => {
          let bq = supabase
            .from("recepcion_bines")
            .select("recepcion_id")
            .eq("chofer_salida_id", Number(choferFiltro))
            .eq("estado", "despachado")
          if (fechaDesde) bq = bq.gte("fecha_despacho", `${fechaDesde}T00:00:00-06:00`)
          if (fechaHasta) bq = bq.lte("fecha_despacho", `${fechaHasta}T23:59:59-06:00`)
          return bq.order("id", { ascending: true }).range(from, to)
        })

        const ids = [...new Set(binesData.map((b) => b.recepcion_id))] as number[]

        if (ids.length === 0) {
          setTotalCount(0)
          setRecepciones([])
          setLoading(false)
          return
        }
        matchingIds = ids
      }

      const from = (currentPage - 1) * PAGE_SIZE
      const to = from + PAGE_SIZE - 1

      const applyFilters = (query: any) => {
        let q = query.eq("estado", "finalizado")
        if (matchingIds !== null) {
          // Con chofer: el rango ya se aplicó a fecha_despacho al resolver los bines.
          q = q.in("id", matchingIds)
        } else {
          // Sin chofer: el rango se mide sobre la fecha de llegada/creación.
          if (fechaDesde) q = q.gte("fecha_creacion", `${fechaDesde}T00:00:00-06:00`)
          if (fechaHasta) q = q.lte("fecha_creacion", `${fechaHasta}T23:59:59-06:00`)
        }
        return q
      }

      const [{ count, error: countError }, { data, error: dataError }] = await Promise.all([
        applyFilters(
          supabase.from("recepciones").select("*", { count: "exact", head: true })
        ),
        applyFilters(
          supabase.from("recepciones").select(`
            *,
            clientes (nombre),
            choferes (nombre),
            recepcion_bines (
              id,
              peso_neto,
              estado
            )
          `)
        )
          .order("fecha_creacion", { ascending: false })
          .range(from, to),
      ])

      if (countError) throw countError
      if (dataError) throw dataError

      setTotalCount(count ?? 0)
      setRecepciones(data as any)
    } catch (error) {
      console.error(error)
      toast.error("Error al cargar recepciones")
    } finally {
      setLoading(false)
    }
  }, [activeTab, currentPage, fechaDesde, fechaHasta, choferFiltro, supabase])

  useEffect(() => {
    if (!allowed) return
    fetchRecepciones()
  }, [fetchRecepciones, allowed])

  useEffect(() => {
    if (!allowed) return
    fetchKilosEnPatio()
  }, [fetchKilosEnPatio, allowed])

  // Kilos por Chofer: suma de piña despachada (bines despachado) agrupada por chofer de
  // salida, filtrada por fecha_despacho dentro del rango seleccionado.
  const fetchKilosPorChofer = useCallback(async () => {
    // Requiere pestaña activa y rango COMPLETO. Esto evita el fetch sin filtro en la carga
    // inicial (cuando las fechas aún están vacías), que traía toda la piña despachada.
    if (activeTab !== "kilos" || !kilosDesde || !kilosHasta) return

    const reqId = ++kilosReqRef.current
    setKilosChoferLoading(true)
    try {
      const desdeISO = new Date(kilosDesde).toISOString()
      const hastaISO = new Date(kilosHasta).toISOString()

      // El tipo de piña vive en la recepción padre; con filtro de tipo usamos !inner
      // para que el filtro sobre el recurso embebido descarte filas de verdad.
      const selectStr = kilosTipoPina
        ? "peso_neto, chofer_salida_id, choferes:chofer_salida_id (nombre), recepciones!inner (tipo_pina)"
        : "peso_neto, chofer_salida_id, choferes:chofer_salida_id (nombre)"

      // Paginado: el servidor topa las filas (~1000), así que traemos todo por páginas.
      const all = await fetchAllPaged<any>((from, to) => {
        let q = supabase
          .from("recepcion_bines")
          .select(selectStr)
          .eq("estado", "despachado")
          .gte("fecha_despacho", desdeISO)
          .lte("fecha_despacho", hastaISO)
        if (kilosChofer) q = q.eq("chofer_salida_id", kilosChofer)
        if (kilosTipoPina) q = q.eq("recepciones.tipo_pina", kilosTipoPina)
        return q.order("id", { ascending: true }).range(from, to)
      })

      // Descartar si llegó una petición más nueva mientras tanto (respuesta obsoleta)
      if (reqId !== kilosReqRef.current) return

      const groups: Record<string, { key: string; nombre: string; kilos: number; bines: number }> = {}
      all.forEach((b) => {
        const key = b.chofer_salida_id != null ? String(b.chofer_salida_id) : "sin"
        const nombre = b.choferes?.nombre || "Sin asignar"
        if (!groups[key]) groups[key] = { key, nombre, kilos: 0, bines: 0 }
        groups[key].kilos += b.peso_neto || 0
        groups[key].bines += 1
      })

      setKilosPorChofer(Object.values(groups).sort((a, b) => b.kilos - a.kilos))
    } catch (error) {
      console.error(error)
      if (reqId === kilosReqRef.current) toast.error("Error al cargar kilos por chofer")
    } finally {
      if (reqId === kilosReqRef.current) setKilosChoferLoading(false)
    }
  }, [activeTab, kilosDesde, kilosHasta, kilosChofer, kilosTipoPina, supabase])

  useEffect(() => {
    if (!allowed) return
    fetchKilosPorChofer()
  }, [fetchKilosPorChofer, allowed])

  const handleCardClick = (id: number) => {
    setSelectedReceptionId(id)
    setShowDetail(true)
  }

  const handleCreateSuccess = (id: number) => {
    fetchRecepciones()
    fetchKilosEnPatio()
    setSelectedReceptionId(id)
    setShowDetail(true)
  }

  const handleDeleteRecepcion = async (id: number) => {
    try {
      const { error } = await supabase
        .from("recepciones")
        .delete()
        .eq("id", id)

      if (error) throw error

      toast.success("Recepción eliminada")
      fetchRecepciones()
      fetchKilosEnPatio()
    } catch (error) {
      console.error(error)
      toast.error("Error al eliminar recepción")
    }
  }

  const filteredRecepciones = recepciones.filter((rec) =>
    rec.clientes?.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    rec.choferes?.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    rec.id.toString().includes(searchTerm)
  )

  const totalPages = Math.ceil(totalCount / PAGE_SIZE)
  const hasActiveFilters = fechaDesde || fechaHasta || choferFiltro

  if (guardLoading) {
    return <div className="min-h-screen bg-slate-50 p-6 text-sm text-muted-foreground">Validando permisos...</div>
  }

  if (!allowed) {
    return <div className="min-h-screen bg-slate-50 p-6 text-sm text-muted-foreground">Redirigiendo...</div>
  }

  return (
    <div className="flex flex-col h-full gap-6">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" />
      </header>

      <div className="relative flex flex-col gap-4 px-6 pt-6 lg:flex-row lg:items-center lg:justify-between lg:gap-0">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Recepción de Fruta</h1>
          <p className="text-muted-foreground">Gestión de entrada y despacho de bines.</p>
        </div>

        {/* Contador de kilos actualmente en patio (sin finalizar) */}
        <div className="flex w-fit flex-col items-center self-center rounded-lg border bg-primary/5 px-6 py-2 lg:absolute lg:left-1/2 lg:-translate-x-1/2 lg:self-auto">
          <div className="flex items-center gap-2 text-2xl font-bold text-primary tabular-nums">
            <Truck className="h-5 w-5" />
            {new Intl.NumberFormat("es-CR").format(kilosEnPatio)} kg
          </div>
          <span className="text-xs text-muted-foreground">En patio sin finalizar</span>
        </div>

        <Button onClick={() => setShowCreate(true)} className="w-full gap-2 lg:w-auto">
          <Plus className="h-4 w-4" /> Nueva Recepción
        </Button>
      </div>

      <div className="flex flex-col gap-4 px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center sm:gap-4">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full sm:w-auto">
            <TabsList className="w-full sm:w-auto overflow-x-auto">
              <TabsTrigger value="patio" className="gap-1 sm:gap-2 whitespace-nowrap">
                <Truck className="h-4 w-4 shrink-0" /> En Patio
              </TabsTrigger>
              <TabsTrigger value="historico" className="gap-1 sm:gap-2 whitespace-nowrap">
                <History className="h-4 w-4 shrink-0" /> Histórico
              </TabsTrigger>
              <TabsTrigger value="kilos" className="gap-1 sm:gap-2 whitespace-nowrap">
                <Scale className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Kilos</span>
                <span className="hidden sm:inline">Kilos por Chofer</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeTab !== "kilos" && (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por cliente, chofer o ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8"
              />
            </div>
          )}
        </div>

        {/* Filters row — only in Histórico */}
        {activeTab === "historico" && (
          <div className="flex items-center gap-3 flex-wrap">
            {/* Date desde */}
            <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={fechaDesde}
                max={fechaHasta || undefined}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="h-8 w-[150px] border-0 p-0 shadow-none focus-visible:ring-0"
              />
            </div>

            <span className="text-muted-foreground text-sm">—</span>

            {/* Date hasta */}
            <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={fechaHasta}
                min={fechaDesde || undefined}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="h-8 w-[150px] border-0 p-0 shadow-none focus-visible:ring-0"
              />
            </div>

            {/* Chofer interno filter */}
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground shrink-0" />
              <SearchableSelect
                value={choferFiltro}
                onChange={(val) => setChoferFiltro(val)}
                placeholder="Chofer interno..."
                emptyText="No se encontró el chofer."
                className="w-[200px]"
                options={[
                  { value: "", label: "Todos los choferes" },
                  ...choferes.map((c) => ({ value: String(c.id), label: c.nombre })),
                ]}
              />
            </div>

            {/* Clear all filters */}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFechaDesde("")
                  setFechaHasta("")
                  setChoferFiltro("")
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        )}

        {/* Vista: Kilos por Chofer */}
        {activeTab === "kilos" && (
          <div className="flex flex-col gap-4 pb-10">
            {/* Filtros de fecha/hora */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
              <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 w-full sm:w-auto">
                <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                <Input
                  type="datetime-local"
                  value={kilosDesde}
                  max={kilosHasta || undefined}
                  onChange={(e) => setKilosDesde(e.target.value)}
                  className="h-8 w-full sm:w-[210px] border-0 p-0 shadow-none focus-visible:ring-0"
                />
              </div>
              <span className="hidden sm:inline text-muted-foreground text-sm">—</span>
              <div className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 w-full sm:w-auto">
                <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                <Input
                  type="datetime-local"
                  value={kilosHasta}
                  min={kilosDesde || undefined}
                  onChange={(e) => setKilosHasta(e.target.value)}
                  className="h-8 w-full sm:w-[210px] border-0 p-0 shadow-none focus-visible:ring-0"
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => {
                  const { desde, hasta } = getTodayDatetimeRange()
                  setKilosDesde(desde)
                  setKilosHasta(hasta)
                }}
              >
                Hoy
              </Button>

              {/* Filtro de chofer de salida (con buscador) */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                <SearchableSelect
                  value={kilosChofer}
                  onChange={(val) => setKilosChofer(val)}
                  placeholder="Chofer..."
                  emptyText="No se encontró el chofer."
                  className="w-full sm:w-[200px]"
                  options={[
                    { value: "", label: "Todos los choferes" },
                    ...choferes.map((c) => ({ value: String(c.id), label: c.nombre })),
                  ]}
                />
              </div>

              {/* Filtro de tipo de piña */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Scale className="h-4 w-4 text-muted-foreground shrink-0" />
                <SearchableSelect
                  value={kilosTipoPina}
                  onChange={(val) => setKilosTipoPina(val)}
                  placeholder="Tipo de piña..."
                  emptyText="No se encontró el tipo."
                  className="w-full sm:w-[160px]"
                  options={[
                    { value: "", label: "Todos los tipos" },
                    { value: "IQF", label: "IQF" },
                    { value: "Jugo", label: "Jugo" },
                  ]}
                />
              </div>
            </div>

            {/* Total general del rango */}
            <div className="flex w-fit flex-col rounded-lg border bg-primary/5 px-6 py-3">
              <span className="text-xs text-muted-foreground">Total despachado en el rango</span>
              <span className="text-2xl font-bold text-primary tabular-nums" suppressHydrationWarning>
                {new Intl.NumberFormat("es-CR").format(kilosPorChofer.reduce((acc, k) => acc + k.kilos, 0))} kg
              </span>
            </div>

            {kilosChoferLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 bg-muted rounded-lg" />
                ))}
              </div>
            ) : kilosPorChofer.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-muted-foreground border-2 border-dashed rounded-lg">
                <Scale className="h-10 w-10 mb-2 opacity-20" />
                <p>No hay piña despachada en el rango seleccionado</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {kilosPorChofer.map((k) => (
                  <div key={k.key} className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="font-medium truncate" title={k.nombre}>{k.nombre}</span>
                    </div>
                    <div className="flex flex-col items-end shrink-0">
                      <span className="text-lg font-bold tabular-nums" suppressHydrationWarning>
                        {new Intl.NumberFormat("es-CR").format(k.kilos)} kg
                      </span>
                      <span className="text-xs text-muted-foreground">{k.bines} bines</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab !== "kilos" && (loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-6 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-48 bg-muted rounded-lg" />
            ))}
          </div>
        ) : filteredRecepciones.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-muted-foreground border-2 border-dashed rounded-lg">
            <Filter className="h-10 w-10 mb-2 opacity-20" />
            <p>No hay recepciones en esta vista</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 px-6 pb-10">
            {filteredRecepciones.map((rec: any) => {
              const bines = rec.recepcion_bines || []
              const totalKilos = bines.reduce((acc: number, b: any) => acc + (b.peso_neto || 0), 0)
              const binesPendientes = bines.filter((b: any) => b.estado === "en_patio")
              const kilosPendientes = binesPendientes.reduce((acc: number, b: any) => acc + (b.peso_neto || 0), 0)
              const binesDespachados = bines.filter((b: any) => b.estado === "despachado").length

              return (
                <ReceptionCard
                  key={rec.id}
                  recepcion={rec}
                  totalKilos={totalKilos}
                  kilosPendientes={kilosPendientes}
                  binesTotal={bines.length}
                  binesDespachados={binesDespachados}
                  onClick={() => handleCardClick(rec.id)}
                  onDelete={activeTab === "patio" ? handleDeleteRecepcion : undefined}
                  onUpdate={() => {
                    fetchRecepciones()
                    fetchKilosEnPatio()
                  }}
                />
              )
            })}
          </div>
        ))}

        {/* Pagination — only in Histórico when there are multiple pages */}
        {activeTab === "historico" && totalCount > PAGE_SIZE && (
          <div className="flex items-center justify-between px-6 pb-6">
            <p className="text-sm text-muted-foreground">
              Mostrando {((currentPage - 1) * PAGE_SIZE) + 1}–{Math.min(currentPage * PAGE_SIZE, totalCount)} de {totalCount} recepciones
            </p>
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    href="#"
                    onClick={(e) => {
                      e.preventDefault()
                      if (currentPage > 1) setCurrentPage((p) => p - 1)
                    }}
                    aria-disabled={currentPage === 1}
                    className={currentPage === 1 ? "pointer-events-none opacity-50" : ""}
                  />
                </PaginationItem>

                {buildPageNumbers(currentPage, totalPages).map((item, idx) =>
                  item === "ellipsis" ? (
                    <PaginationItem key={`ellipsis-${idx}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={item}>
                      <PaginationLink
                        href="#"
                        isActive={item === currentPage}
                        onClick={(e) => {
                          e.preventDefault()
                          setCurrentPage(item as number)
                        }}
                      >
                        {item}
                      </PaginationLink>
                    </PaginationItem>
                  )
                )}

                <PaginationItem>
                  <PaginationNext
                    href="#"
                    onClick={(e) => {
                      e.preventDefault()
                      if (currentPage < totalPages) setCurrentPage((p) => p + 1)
                    }}
                    aria-disabled={currentPage === totalPages}
                    className={currentPage === totalPages ? "pointer-events-none opacity-50" : ""}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        )}
      </div>

      <CreateReceptionDialog
        open={showCreate}
        onOpenChange={setShowCreate}
        onSuccess={handleCreateSuccess}
      />

      <ReceptionDetailDialog
        recepcionId={selectedReceptionId}
        open={showDetail}
        onOpenChange={setShowDetail}
        onUpdate={() => {
          fetchRecepciones()
          fetchKilosEnPatio()
        }}
      />
    </div>
  )
}
