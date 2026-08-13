import { createClient } from "@/lib/supabase/server"
import { requireRole } from "@/lib/supabase/roles"
import { MODULE_ROLES } from "@/lib/permissions"
import { BreadcrumbHome } from "@/components/dashboard/breadcrumb-home"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { MaintenanceTable } from "@/components/dashboard/maintenance-table"

interface TipoPago {
  id: number
  nombre: string
  activo: boolean
}

const fields = [
  { name: "nombre", label: "Nombre", type: "text" as const, required: true },
  { name: "activo", label: "Activo", type: "boolean" as const },
]

export default async function TiposPagoPage() {
  await requireRole(MODULE_ROLES.tiposPago)

  const supabase = await createClient()
  const { data: tiposPago } = await supabase
    .from("tipos_pago")
    .select("*")
    .order("nombre")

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
              <BreadcrumbPage>Tipos de Pago</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="p-6">
        <MaintenanceTable
          tableName="tipos_pago"
          title="Tipos de Pago"
          singularTitle="Tipo de Pago"
          description="Administre los tipos de pago del sistema"
          fields={fields}
          data={tiposPago ?? []}
        />
      </div>
    </>
  )
}