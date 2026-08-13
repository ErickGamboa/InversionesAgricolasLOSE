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

interface Placa {
  id: number
  codigo: string
  descripcion: string
  activo: boolean
}

const fields = [
  { name: "codigo", label: "Número de Placa", type: "text" as const, required: true },
  { name: "descripcion", label: "Descripción", type: "text" as const },
  { name: "activo", label: "Activo", type: "boolean" as const },
]

export default async function PlacasPage() {
  await requireRole(MODULE_ROLES.placas)

  const supabase = await createClient()
  const { data: placas } = await supabase
    .from("placas")
    .select("*")
    .order("codigo")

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
              <BreadcrumbPage>Placas</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </header>

      <div className="p-6">
        <MaintenanceTable
          tableName="placas"
          title="Placas"
          singularTitle="Placa"
          description="Administre las placas de vehículos del sistema"
          fields={fields}
          data={placas ?? []}
        />
      </div>
    </>
  )
}