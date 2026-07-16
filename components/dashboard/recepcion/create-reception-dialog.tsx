"use client"

import { useState, useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Textarea } from "@/components/ui/textarea"
import { COLOR_OPTIONS } from "@/types/recepcion"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

const formSchema = z.object({
  cliente_id: z.string().min(1, "Seleccione un cliente"),
  chofer_ingreso_id: z.string().optional(),
  es_rechazo: z.boolean().default(false),
  color_etiqueta: z.string().min(1, "Seleccione un color"),
  tipo_pina: z.enum(["IQF", "Jugo"], { required_error: "Seleccione el tipo de piña" }).optional(),
  procedencia_tipo: z.enum(["campo", "planta"], { required_error: "Seleccione la procedencia" }).optional(),
  notas: z.string().max(500, "Máximo 500 caracteres").optional(),
})

interface CreateReceptionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: (id: number) => void
}

export function CreateReceptionDialog({
  open,
  onOpenChange,
  onSuccess,
}: CreateReceptionDialogProps) {
  const [clientes, setClientes] = useState<any[]>([])
  const [choferes, setChoferes] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      es_rechazo: false,
      color_etiqueta: "bg-red-500", // Color por defecto
      tipo_pina: "IQF",
      procedencia_tipo: "campo",
      notas: "",
    },
  })

  // Fetch initial data (clientes, choferes)
  useEffect(() => {
    const fetchData = async () => {
      const { data: clientesData } = await supabase
        .from("clientes")
        .select("id, nombre")
        .eq("activo", true)
        .order("nombre")
      
      const { data: choferesData } = await supabase
        .from("choferes")
        .select("id, nombre")
        .eq("activo", true)
        .eq("tipo", "interno")
        .order("nombre")

      if (clientesData) setClientes(clientesData)
      if (choferesData) setChoferes(choferesData)
    }

    if (open) fetchData()
  }, [open, supabase])



  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("recepciones")
        .insert({
          cliente_id: parseInt(values.cliente_id),
          chofer_ingreso_id: values.es_rechazo ? null : (values.chofer_ingreso_id ? parseInt(values.chofer_ingreso_id) : null),
          es_rechazo: values.es_rechazo,
          color_etiqueta: values.color_etiqueta,
          tipo_pina: values.tipo_pina,
          procedencia_tipo: values.procedencia_tipo,
          notas: values.notas || null,
          estado: 'pendiente'
        })
        .select()
        .single()

      if (error) throw error

      toast.success("Recepción creada")
      onSuccess(data.id)
      onOpenChange(false)
      form.reset()
    } catch (error) {
      console.error(error)
      toast.error("Error al crear la recepción")
    } finally {
      setLoading(false)
    }
  }

  const esRechazo = form.watch("es_rechazo")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] flex flex-col overflow-hidden gap-0 p-0">
        <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
          <DialogTitle>Nueva Recepción de Piña</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col flex-1 overflow-hidden"
          >
            <div className="space-y-4 overflow-y-auto flex-1 px-6">
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="cliente_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cliente</FormLabel>
                    <FormControl>
                      <SearchableSelect
                        options={clientes.map((c) => ({ value: c.id.toString(), label: c.nombre }))}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder="Buscar cliente..."
                        emptyText="No encontrado"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {!esRechazo && (
                <FormField
                  control={form.control}
                  name="chofer_ingreso_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Chofer de Ingreso</FormLabel>
                      <FormControl>
                        <SearchableSelect
                          options={choferes.map((c) => ({ value: c.id.toString(), label: c.nombre }))}
                          value={field.value || ""}
                          onChange={field.onChange}
                          placeholder="Buscar chofer..."
                          emptyText="No encontrado"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="tipo_pina"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo de Piña</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccione tipo" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="IQF">IQF</SelectItem>
                        <SelectItem value="Jugo">Jugo</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="procedencia_tipo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Procedencia</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccione procedencia" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="campo">Campo</SelectItem>
                        <SelectItem value="planta">Planta</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="es_rechazo"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>
                      Es Fruta de Rechazo
                    </FormLabel>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notas"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notas</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Observaciones adicionales..."
                      className="resize-none"
                      maxLength={500}
                      {...field}
                    />
                  </FormControl>
                  <div className="flex justify-between">
                    <FormMessage />
                    <span className="text-xs text-muted-foreground">
                      {field.value?.length || 0}/500
                    </span>
                  </div>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="color_etiqueta"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Color de Tarjeta</FormLabel>
                  <div className="grid grid-cols-6 gap-2 sm:gap-3 mt-2 p-2 bg-muted/20 rounded-lg justify-items-center">
                    {COLOR_OPTIONS.map((color) => {
                      const isSelected = field.value === color.value

                      return (
                        <button
                          key={color.value}
                          type="button"
                          className={cn(
                            "group relative h-9 w-9 sm:h-10 sm:w-10 rounded-full transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-black flex items-center justify-center text-white font-bold text-sm",
                            color.value,
                            isSelected && "ring-2 ring-offset-2 ring-black scale-110",
                            !isSelected && "hover:scale-110 hover:shadow-md"
                          )}
                          onClick={() => field.onChange(color.value)}
                          title={color.label}
                        >
                          {color.id}
                        </button>
                      )
                    })}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            </div>

            <DialogFooter className="shrink-0 border-t px-6 py-4">
              <Button type="submit" disabled={loading} className="w-full sm:w-auto">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Crear Tarjeta
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
