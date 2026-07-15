"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { format } from "date-fns"
import { es } from "date-fns/locale"
import { Package, Truck, User, Clock, Trash2, Pencil, Loader2 } from "lucide-react"
import { Recepcion, COLOR_OPTIONS, PROCEDENCIA_CONFIG } from "@/types/recepcion"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import { useState } from "react"

// Convierte un timestamp ISO al valor local para un input datetime-local (YYYY-MM-DDTHH:mm)
function toDatetimeLocalValue(iso: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface ReceptionCardProps {
  recepcion: Recepcion
  totalKilos: number
  kilosPendientes?: number
  binesTotal: number
  binesDespachados: number
  onClick: () => void
  onDelete?: (id: number) => void
  onUpdate?: () => void
}

export function ReceptionCard({
  recepcion,
  totalKilos,
  kilosPendientes = 0,
  binesTotal,
  binesDespachados,
  onClick,
  onDelete,
  onUpdate,
}: ReceptionCardProps) {
  const [showDeleteAlert, setShowDeleteAlert] = useState(false)
  const [showDateEdit, setShowDateEdit] = useState(false)
  const [dateValue, setDateValue] = useState("")
  const [savingDate, setSavingDate] = useState(false)
  const supabase = createClient()

  const openDateEdit = (e: React.MouseEvent) => {
    e.stopPropagation()
    // Solo la parte de fecha (YYYY-MM-DD)
    setDateValue(toDatetimeLocalValue(recepcion.fecha_creacion).slice(0, 10))
    setShowDateEdit(true)
  }

  const handleSaveDate = async () => {
    if (!dateValue) {
      toast.error("Seleccione una fecha válida")
      return
    }
    const [year, month, day] = dateValue.split("-").map(Number)
    if (!year || !month || !day) {
      toast.error("Fecha de llegada inválida")
      return
    }
    // Conserva la hora original de llegada, solo cambia el día
    const fecha = new Date(recepcion.fecha_creacion)
    if (isNaN(fecha.getTime())) fecha.setTime(Date.now())
    fecha.setFullYear(year, month - 1, day)
    setSavingDate(true)
    try {
      const { error } = await supabase
        .from("recepciones")
        .update({ fecha_creacion: fecha.toISOString() })
        .eq("id", recepcion.id)
      if (error) throw error
      toast.success("Fecha de llegada actualizada")
      setShowDateEdit(false)
      onUpdate?.()
    } catch (error) {
      console.error(error)
      toast.error("Error al actualizar la fecha de llegada")
    } finally {
      setSavingDate(false)
    }
  }
  const progreso = binesTotal > 0 ? (binesDespachados / binesTotal) * 100 : 0
  
  // Extraer el color base para usarlo en estilos dinámicos
  // Asumimos que color_etiqueta es una clase como "bg-red-500"
  const colorClass = recepcion.color_etiqueta || "bg-gray-500"
  const colorId = COLOR_OPTIONS.find(c => c.value === recepcion.color_etiqueta)?.id || 0

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowDeleteAlert(true)
  }

  const confirmDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onDelete) {
      onDelete(recepcion.id)
    }
    setShowDeleteAlert(false)
  }

  return (
    <Card 
      className={cn(
        "cursor-pointer transition-all hover:shadow-md border-t-4 overflow-hidden",
        "hover:scale-[1.02] active:scale-[0.98]"
      )}
      style={{ borderTopColor: "var(--card-border-color)" }}
      onClick={onClick}
    >
      {/* Indicador de color visual */}
      <div className={cn("h-4 w-full flex items-center px-2", colorClass)}>
        <span className="flex items-center justify-center bg-white text-[10px] font-bold h-3 w-3 rounded-full text-black leading-none">
          {colorId}
        </span>
      </div>
      
      <CardHeader className="pb-2 pt-2">
        <div className="flex justify-between items-start gap-2">
          <CardTitle className="text-lg font-bold min-h-[3.5rem] leading-tight flex items-center line-clamp-3 sm:line-clamp-2" title={recepcion.clientes?.nombre || "Sin Cliente"}>
            {recepcion.clientes?.nombre || "Sin Cliente"}
          </CardTitle>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {recepcion.procedencia_tipo && (
              <Badge className={cn("text-xs", PROCEDENCIA_CONFIG[recepcion.procedencia_tipo].className)}>
                {PROCEDENCIA_CONFIG[recepcion.procedencia_tipo].label}
              </Badge>
            )}
            {recepcion.es_rechazo && (
              <Badge variant="destructive" className="text-xs">Rechazo</Badge>
            )}
          </div>
        </div>
        <div className="flex items-center text-xs text-muted-foreground gap-1 mt-1">
          <Clock className="h-3 w-3" />
          <span suppressHydrationWarning>
            {format(new Date(recepcion.fecha_creacion), "dd MMM, HH:mm", { locale: es })}
          </span>
          {onUpdate && recepcion.estado !== "finalizado" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-5 w-5 ml-1 text-muted-foreground hover:text-foreground"
              onClick={openDateEdit}
              title="Editar fecha de llegada"
            >
              <Pencil className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardHeader>
      
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
          <div className="flex flex-col">
            <span className="text-muted-foreground text-xs flex items-center gap-1">
              <User className="h-3 w-3" /> Chofer
            </span>
            <span className="font-medium truncate" title={recepcion.choferes?.nombre || "-"}>
              {recepcion.choferes?.nombre || "-"}
            </span>
          </div>
          <div className="flex flex-row sm:flex-col justify-between sm:items-end sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 mt-2 sm:mt-0">
            <span className="text-muted-foreground text-xs flex items-center gap-1 sm:hidden">
              <Package className="h-3 w-3" /> Total
            </span>
            <div className="flex flex-col items-end">
              <span className="text-muted-foreground text-xs hidden sm:flex items-center gap-1">
                <Package className="h-3 w-3" /> Total Kilos
              </span>
              <span className="font-bold text-base sm:text-lg" suppressHydrationWarning>
                {totalKilos.toLocaleString('es-CR')} kg
              </span>
              <span className="font-bold text-sm sm:text-lg whitespace-nowrap" suppressHydrationWarning>
                {kilosPendientes > 0 ? (
                  <span className="text-destructive">Faltan: {kilosPendientes.toLocaleString('es-CR')} kg</span>
                ) : (
                  <span className="invisible">Faltan: 0 kg</span>
                )}
              </span>
            </div>
          </div>
        </div>
        
        <div className="flex items-center justify-between text-xs border-t pt-2">
          <span className="text-muted-foreground">Tipo:</span>
          <span className="font-medium">{recepcion.tipo_pina || "IQF"}</span>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Despacho</span>
            <span className="font-medium">
              {binesDespachados}/{binesTotal} bines
            </span>
          </div>
          <Progress value={progreso} className="h-2" />
        </div>
        
        {onDelete && recepcion.estado !== 'finalizado' && (
          <div className="border-t pt-2 mt-2">
            <Button
              variant="destructive"
              size="sm"
              className="w-full h-8 text-xs"
              onClick={handleDelete}
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Eliminar
            </Button>
          </div>
        )}
      </CardContent>

      <Dialog open={showDateEdit} onOpenChange={setShowDateEdit}>
        <DialogContent className="sm:max-w-[380px]" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>Editar fecha de llegada</DialogTitle>
            <DialogDescription>
              Ajuste la fecha de llegada de la fruta.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              type="date"
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDateEdit(false)} disabled={savingDate}>
              Cancelar
            </Button>
            <Button onClick={handleSaveDate} disabled={savingDate}>
              {savingDate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta recepción?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={(e) => e.stopPropagation()}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
