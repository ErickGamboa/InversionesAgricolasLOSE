"use client"

import { useState, useMemo, useEffect } from "react"
import { useSearchParams, useRouter, usePathname } from "next/navigation"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Pencil, Trash2, FilterX, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { Badge } from "@/components/ui/badge"
import { ColumnToggle, ExportActions, DebouncedInput } from "./table-utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface CompraRegular {
  id: string | number
  fecha: string
  numero_semana: number
  pago_dolares: boolean
  lugar_procedencia?: string
  procedencia_tipo?: string
  cliente?: { nombre: string }
  numero_boleta?: string
  nb_tickete?: string
  chofer_id?: number | null
  choferes_info?: string
  chofer?: { nombre: string }
  tipo_pina: string
  numero_kilos: number
  precio_piña: number
  total_a_pagar: number
  pagado: boolean
  tipo_pago?: { nombre: string }
  numero_deposito?: string
  numero_factura?: string
  /** Lote de Cuentas por Pagar. Si existe, la compra ya se pagó y no se toca. */
  pago_lote?: string | null
}

interface ComprasRegularesTableProps {
  compras: CompraRegular[]
  onEdit: (compra: CompraRegular) => void
  onDelete: (id: string | number) => void
  isLoading?: boolean
}

// DEFINICIÓN DE COLUMNAS ORDENADAS
const ALL_COLUMNS = [
  { key: "fecha", label: "Fecha" },
  { key: "numero_semana", label: "Sem" },
  { key: "cliente.nombre", label: "Cliente" },
  { key: "lugar_procedencia", label: "Lugar de Procedencia" },
  { key: "procedencia_tipo", label: "Tipo de Procedencia" },
  { key: "numero_boleta", label: "Boleta" },
  { key: "nb_tickete", label: "NB/Tickete" },
  { key: "chofer.nombre", label: "Chofer" },
  { key: "tipo_pina", label: "Tipo" },
  { key: "numero_kilos", label: "Kilos" },
  { key: "precio_piña", label: "Precio" },
  { key: "total_a_pagar", label: "Total" },
  { key: "pagado", label: "Pagado" },
  { key: "numero_deposito", label: "Depósito" },
]

const DEFAULT_COLUMNS = ALL_COLUMNS.map(c => c.key)

const FILTERS_STORAGE_KEY = "compras_regulares_filters"

export function ComprasRegularesTable({
  compras,
  onEdit,
  onDelete,
  isLoading = false,
}: ComprasRegularesTableProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [visibleColumns, setVisibleColumns] = useState<string[]>(DEFAULT_COLUMNS)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const saved = localStorage.getItem("compras_regulares_columns")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        const validKeys = ALL_COLUMNS.map(c => c.key)
        const validCols = parsed.filter((c: string) => validKeys.includes(c))
        if (validCols.length > 0) setVisibleColumns(validCols)
      } catch { }
    }
    setMounted(true)
  }, [])

  useEffect(() => {
    if (mounted) {
      localStorage.setItem("compras_regulares_columns", JSON.stringify(visibleColumns))
    }
  }, [visibleColumns, mounted])

  const [sortConfig, setSortConfig] = useState<{ key: string; direction: "asc" | "desc" } | null>({
    key: "fecha",
    direction: "desc"
  })

  const handleSort = (key: string) => {
    setSortConfig((prev) => {
      if (prev?.key === key) {
        return prev.direction === "asc" ? { key, direction: "desc" } : { key, direction: "asc" }
      }
      return { key, direction: "asc" }
    })
  }

  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (sortConfig?.key !== columnKey) return <ArrowUpDown className="ml-1 h-3 w-3 inline" />
    return sortConfig.direction === "asc" ? <ArrowUp className="ml-1 h-3 w-3 inline" /> : <ArrowDown className="ml-1 h-3 w-3 inline" />
  }

  const filters = useMemo(() => {
    return Object.fromEntries(searchParams.entries())
  }, [searchParams])

  // Restaurar filtros guardados al montar el componente
  useEffect(() => {
    if (typeof window === "undefined") return
    
    // Solo restaurar si la URL no tiene filtros
    if (searchParams.toString() === "") {
      const savedFilters = localStorage.getItem(FILTERS_STORAGE_KEY)
      if (savedFilters) {
        try {
          const parsedFilters = JSON.parse(savedFilters)
          const params = new URLSearchParams()
          Object.entries(parsedFilters).forEach(([key, value]) => {
            if (value) params.set(key, value as string)
          })
          if (params.toString()) {
            router.replace(`${pathname}?${params.toString()}`, { scroll: false })
          }
        } catch {
          // Ignorar errores de parsing
        }
      }
    }
  }, []) // Solo ejecutar al montar

  // Guardar filtros cuando cambien
  useEffect(() => {
    if (typeof window === "undefined") return
    
    const filtersObject = Object.fromEntries(searchParams.entries())
    if (Object.keys(filtersObject).length > 0) {
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filtersObject))
    } else {
      localStorage.removeItem(FILTERS_STORAGE_KEY)
    }
  }, [searchParams])

  const setFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set(key, value)
    else params.delete(key)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const clearFilters = () => {
    router.replace(pathname, { scroll: false })
    if (typeof window !== "undefined") {
      localStorage.removeItem(FILTERS_STORAGE_KEY)
    }
  }

  const toggleColumn = (key: string) => {
    setVisibleColumns(prev => 
      prev.includes(key) ? prev.filter(c => c !== key) : [...prev, key]
    )
  }

  const filteredCompras = useMemo(() => {
    let result = compras.filter((compra) => {
      if (filters.fecha_desde && compra.fecha < filters.fecha_desde) return false
      if (filters.fecha_hasta && compra.fecha > filters.fecha_hasta) return false

      for (const [key, value] of Object.entries(filters)) {
        if (key === "fecha_desde" || key === "fecha_hasta") continue
        const searchLower = value.toLowerCase()
        
        if (key === "cliente") {
          if (!compra.cliente?.nombre?.toLowerCase().includes(searchLower)) return false
        } else if (key === "chofer") {
          const hasInList = compra.choferes_info?.toLowerCase().includes(searchLower)
          const hasInName = compra.chofer?.nombre?.toLowerCase().includes(searchLower)
          if (!hasInList && !hasInName) return false
        } else if (key === "tipo_pina") {
          if (compra.tipo_pina !== value) return false
        } else if (key === "lugar_procedencia") {
          if (!compra.lugar_procedencia?.toLowerCase().includes(searchLower)) return false
        } else if (key === "procedencia_tipo") {
          if (!compra.procedencia_tipo?.toLowerCase().includes(searchLower)) return false
        } else if (key === "pagado") {
          if (compra.pagado.toString() !== value) return false
        } else if (key === "numero_semana") {
          if (compra.numero_semana.toString() !== value) return false
        } else if (key === "numero_boleta") {
          if (!compra.numero_boleta?.toLowerCase().includes(searchLower)) return false
        } else if (key === "nb_tickete") {
          if (!compra.nb_tickete?.toLowerCase().includes(searchLower)) return false
        } else if (key === "numero_deposito") {
          if (!compra.numero_deposito?.toLowerCase().includes(searchLower)) return false
        }
      }
      return true
    })

    if (sortConfig) {
      result = [...result].sort((a, b) => {
        let aValue: any, bValue: any

        if (sortConfig.key === "fecha") {
          aValue = new Date(a.fecha).getTime()
          bValue = new Date(b.fecha).getTime()
        } else if (sortConfig.key === "numero_boleta") {
          aValue = a.numero_boleta || ""
          bValue = b.numero_boleta || ""
        } else if (sortConfig.key === "cliente") {
          aValue = a.cliente?.nombre || ""
          bValue = b.cliente?.nombre || ""
        } else if (sortConfig.key === "lugar_procedencia") {
          aValue = a.lugar_procedencia || ""
          bValue = b.lugar_procedencia || ""
        } else {
          return 0
        }

        if (aValue < bValue) return sortConfig.direction === "asc" ? -1 : 1
        if (aValue > bValue) return sortConfig.direction === "asc" ? 1 : -1
        return 0
      })
    }

    return result
  }, [compras, filters, sortConfig])

  const formatCurrency = (num: number, dolares: boolean = false) => {
    if (dolares) {
      return num?.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) || "0.000"
    }
    return num?.toLocaleString("es-CR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) || "0.000"
  }

  const formatNumber = (num: number) =>
    num?.toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || "0.00"

  const footerData = useMemo(() => {
    const total_kilos = filteredCompras.reduce((acc, c) => acc + (c.numero_kilos || 0), 0)
    const crc = filteredCompras.filter(c => !c.pago_dolares).reduce((acc, c) => acc + c.total_a_pagar, 0)
    const usd = filteredCompras.filter(c => c.pago_dolares).reduce((acc, c) => acc + c.total_a_pagar, 0)
    const crcFormatted = formatCurrency(crc)
    const usdFormatted = formatCurrency(usd, true)
    return {
      numero_kilos: total_kilos,
      total_a_pagar: `CRC ${crcFormatted} / USD ${usdFormatted}`
    }
  }, [filteredCompras])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="lg" text="Cargando compras..." />
      </div>
    )
  }


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/20 p-2 rounded-lg border">
        <div className="flex items-center gap-2">
          <ExportActions 
            data={filteredCompras} 
            columns={ALL_COLUMNS.filter(c => visibleColumns.includes(c.key))} 
            title="Reporte de fruta" 
            footerData={footerData}
            currencyField="pago_dolares"
          />
          {Object.keys(filters).length > 0 && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="text-destructive h-8">
              <FilterX className="mr-2 h-4 w-4" />
              Limpiar Filtros
            </Button>
          )}
        </div>
        <ColumnToggle columns={ALL_COLUMNS} visibleColumns={visibleColumns} onToggle={toggleColumn} />
      </div>

      <div className="rounded-md border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              {/* ENCABEZADOS - ORDEN STRICTO SEGÚN ALL_COLUMNS */}
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                {visibleColumns.includes("fecha") && (
                  <TableHead className="min-w-[150px]">
                    <button onClick={() => handleSort("fecha")} className="flex items-center font-semibold hover:text-primary">
                      Fecha<SortIcon columnKey="fecha" />
                    </button>
                  </TableHead>
                )}
                {visibleColumns.includes("numero_semana") && <TableHead>Sem</TableHead>}
                {visibleColumns.includes("cliente.nombre") && (
                  <TableHead>
                    <button onClick={() => handleSort("cliente")} className="flex items-center font-semibold hover:text-primary">
                      Cliente<SortIcon columnKey="cliente" />
                    </button>
                  </TableHead>
                )}
                {visibleColumns.includes("lugar_procedencia") && (
                  <TableHead>
                    <button onClick={() => handleSort("lugar_procedencia")} className="flex items-center font-semibold hover:text-primary">
                      Lugar de Procedencia<SortIcon columnKey="lugar_procedencia" />
                    </button>
                  </TableHead>
                )}
                {visibleColumns.includes("procedencia_tipo") && <TableHead>Tipo de Procedencia</TableHead>}
                {visibleColumns.includes("numero_boleta") && (
                  <TableHead>
                    <button onClick={() => handleSort("numero_boleta")} className="flex items-center font-semibold hover:text-primary">
                      Boleta<SortIcon columnKey="numero_boleta" />
                    </button>
                  </TableHead>
                )}
                {visibleColumns.includes("nb_tickete") && <TableHead>NB/Tickete</TableHead>}
                {visibleColumns.includes("chofer.nombre") && <TableHead>Chofer</TableHead>}
                {visibleColumns.includes("tipo_pina") && <TableHead>Tipo</TableHead>}
                {visibleColumns.includes("numero_kilos") && <TableHead className="text-right">Kilos</TableHead>}
                {visibleColumns.includes("precio_piña") && <TableHead className="text-right">Precio</TableHead>}
                {visibleColumns.includes("total_a_pagar") && <TableHead className="text-right">Total</TableHead>}
                {visibleColumns.includes("pagado") && <TableHead className="text-center">Pagado</TableHead>}
                {visibleColumns.includes("numero_deposito") && <TableHead>Depósito</TableHead>}
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>

              {/* FILTROS - ORDEN STRICTO SEGÚN ALL_COLUMNS */}
              <TableRow className="bg-muted/20 hover:bg-muted/20 border-b">
                {visibleColumns.includes("fecha") && (
                  <TableHead className="p-2">
                    <div className="flex flex-col gap-1">
                      <Input type="date" className="h-7 text-[10px] px-1" value={filters.fecha_desde || ""} onChange={(e) => setFilter("fecha_desde", e.target.value)} />
                      <Input type="date" className="h-7 text-[10px] px-1" value={filters.fecha_hasta || ""} onChange={(e) => setFilter("fecha_hasta", e.target.value)} />
                    </div>
                  </TableHead>
                )}
                {visibleColumns.includes("numero_semana") && (
                  <TableHead className="p-2">
                    <DebouncedInput 
                      placeholder="#" 
                      className="h-8 text-xs w-12 mx-auto" 
                      value={filters.numero_semana || ""} 
                      onChange={(val) => setFilter("numero_semana", val.toString())} 
                    />
                  </TableHead>
                )}
                {visibleColumns.includes("cliente.nombre") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Cliente..." className="h-8 text-xs" value={filters.cliente || ""} onChange={(val) => setFilter("cliente", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("lugar_procedencia") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Lugar..." className="h-8 text-xs" value={filters.lugar_procedencia || ""} onChange={(val) => setFilter("lugar_procedencia", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("procedencia_tipo") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Tipo..." className="h-8 text-xs" value={filters.procedencia_tipo || ""} onChange={(val) => setFilter("procedencia_tipo", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("numero_boleta") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Boleta..." className="h-8 text-xs" value={filters.numero_boleta || ""} onChange={(val) => setFilter("numero_boleta", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("nb_tickete") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Tickete..." className="h-8 text-xs" value={filters.nb_tickete || ""} onChange={(val) => setFilter("nb_tickete", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("chofer.nombre") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Chofer..." className="h-8 text-xs" value={filters.chofer || ""} onChange={(val) => setFilter("chofer", val.toString())} />
                  </TableHead>
                )}
                {visibleColumns.includes("tipo_pina") && (
                  <TableHead className="p-2">
                    <Select value={filters.tipo_pina || "ALL"} onValueChange={(val) => setFilter("tipo_pina", val === "ALL" ? "" : val)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Todos" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Todos</SelectItem>
                        <SelectItem value="IQF">IQF</SelectItem>
                        <SelectItem value="Jugo">Jugo</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableHead>
                )}
                {visibleColumns.includes("numero_kilos") && <TableHead className="p-2" />}
                {visibleColumns.includes("precio_piña") && <TableHead className="p-2" />}
                {visibleColumns.includes("total_a_pagar") && <TableHead className="p-2" />}
                {visibleColumns.includes("pagado") && (
                  <TableHead className="p-2 text-center">
                    <Select value={filters.pagado || "ALL"} onValueChange={(val) => setFilter("pagado", val === "ALL" ? "" : val)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="-" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Todos</SelectItem>
                        <SelectItem value="true">Sí</SelectItem>
                        <SelectItem value="false">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableHead>
                )}
                {visibleColumns.includes("numero_deposito") && (
                  <TableHead className="p-2">
                    <DebouncedInput placeholder="Depósito..." className="h-8 text-xs" value={filters.numero_deposito || ""} onChange={(val) => setFilter("numero_deposito", val.toString())} />
                  </TableHead>
                )}
                <TableHead className="p-2" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredCompras.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={visibleColumns.length + 1} className="text-center py-8 text-muted-foreground">
                    No se encontraron registros
                  </TableCell>
                </TableRow>
              ) : (
                filteredCompras.map((compra) => (
                  <TableRow key={compra.id} className="hover:bg-muted/30 transition-colors">
                    {/* DATOS - ORDEN STRICTO SEGÚN ALL_COLUMNS */}
                    {visibleColumns.includes("fecha") && <TableCell className="whitespace-nowrap">{compra.fecha}</TableCell>}
                    {visibleColumns.includes("numero_semana") && <TableCell>{compra.numero_semana}</TableCell>}
                    {visibleColumns.includes("cliente.nombre") && <TableCell>{compra.cliente?.nombre || "-"}</TableCell>}
                    {visibleColumns.includes("lugar_procedencia") && (
                      <TableCell>
                        {compra.lugar_procedencia || "-"}
                      </TableCell>
                    )}
                    {visibleColumns.includes("procedencia_tipo") && (
                      <TableCell>
                        {compra.procedencia_tipo || "-"}
                      </TableCell>
                    )}
                    {visibleColumns.includes("numero_boleta") && <TableCell>{compra.numero_boleta || "-"}</TableCell>}
                    {visibleColumns.includes("nb_tickete") && <TableCell>{compra.nb_tickete || "-"}</TableCell>}
                    {visibleColumns.includes("chofer.nombre") && (
                      <TableCell>
                        {compra.choferes_info ? (
                          <div>
                            <pre className="text-xs whitespace-pre-wrap font-mono leading-relaxed">
                              {compra.choferes_info}
                            </pre>
                            {compra.chofer?.nombre && (
                              <span className="text-[10px] text-muted-foreground mt-1 block">
                                Principal: {compra.chofer.nombre}
                              </span>
                            )}
                          </div>
                        ) : compra.chofer?.nombre ? (
                          <span>{compra.chofer.nombre}</span>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                    )}
                    {visibleColumns.includes("tipo_pina") && (
                      <TableCell>
                        <Badge className={compra.tipo_pina === "IQF" ? "bg-blue-100 text-blue-800" : "bg-orange-100 text-orange-800"}>
                          {compra.tipo_pina}
                        </Badge>
                      </TableCell>
                    )}
                    {visibleColumns.includes("numero_kilos") && <TableCell className="text-right">{formatNumber(compra.numero_kilos)}</TableCell>}
                    {visibleColumns.includes("precio_piña") && (
                      <TableCell className="text-right">
                        {compra.pago_dolares ? "$" : "₡"}{formatCurrency(compra.precio_piña, compra.pago_dolares)}
                      </TableCell>
                    )}
                    {visibleColumns.includes("total_a_pagar") && (
                      <TableCell className="text-right font-medium">
                        {compra.pago_dolares ? "$" : "₡"}{formatCurrency(compra.total_a_pagar, compra.pago_dolares)}
                      </TableCell>
                    )}
                    {visibleColumns.includes("pagado") && (
                      <TableCell className="text-center">
                        <Checkbox checked={compra.pagado} disabled />
                      </TableCell>
                    )}
                    {visibleColumns.includes("numero_deposito") && <TableCell>{compra.numero_deposito || "-"}</TableCell>}
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {/* Una compra ya pagada no se edita ni se borra: primero
                            hay que revertir el pago en Cuentas por Pagar, si no
                            el total pagado deja de coincidir con lo depositado. */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => onEdit(compra)}
                          disabled={!!compra.pago_lote}
                          title={compra.pago_lote ? "Pagada: revierta el pago para poder editarla" : "Editar"}
                        ><Pencil className="h-4 w-4" /></Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => onDelete(compra.id)}
                          disabled={!!compra.pago_lote}
                          title={compra.pago_lote ? "Pagada: revierta el pago para poder borrarla" : "Eliminar"}
                        ><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
              </TableBody>
            <TableFooter>
              <TableRow className="bg-muted/50 font-bold">
                {visibleColumns.includes("fecha") && <TableCell></TableCell>}
                {visibleColumns.includes("numero_semana") && <TableCell></TableCell>}
                {visibleColumns.includes("cliente.nombre") && <TableCell></TableCell>}
                {visibleColumns.includes("lugar_procedencia") && <TableCell></TableCell>}
                {visibleColumns.includes("procedencia_tipo") && <TableCell></TableCell>}
                {visibleColumns.includes("numero_boleta") && <TableCell></TableCell>}
                {visibleColumns.includes("nb_tickete") && <TableCell></TableCell>}
                {visibleColumns.includes("chofer.nombre") && <TableCell></TableCell>}
                {visibleColumns.includes("tipo_pina") && <TableCell></TableCell>}
                {visibleColumns.includes("numero_kilos") && (
                  <TableCell className="text-right">
                    {formatNumber(footerData.numero_kilos)}
                  </TableCell>
                )}
                {visibleColumns.includes("precio_piña") && <TableCell></TableCell>}
                {visibleColumns.includes("total_a_pagar") && <TableCell></TableCell>}
                {visibleColumns.includes("pagado") && <TableCell></TableCell>}
                {visibleColumns.includes("numero_deposito") && <TableCell></TableCell>}
                <TableCell></TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>
      
      <div className="flex items-center justify-between px-2 text-sm text-muted-foreground bg-muted/10 p-2 rounded-md border border-dashed">
        <div>Mostrando <span className="font-medium text-foreground">{filteredCompras.length}</span> registros</div>
        <div className="flex items-center gap-4 font-bold text-primary">
          Total: ₡{formatCurrency(filteredCompras.filter(c => !c.pago_dolares).reduce((acc, c) => acc + c.total_a_pagar, 0))} / ${formatCurrency(filteredCompras.filter(c => c.pago_dolares).reduce((acc, c) => acc + c.total_a_pagar, 0), true)}
        </div>
      </div>
    </div>
  )
}
