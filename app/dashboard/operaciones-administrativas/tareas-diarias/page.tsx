"use client"

import { TareasDiariasModule } from "@/components/dashboard/tareas-diarias-module"
import { useRoleGuard } from "@/hooks/use-role-guard"
import { MODULE_ROLES } from "@/lib/permissions"

export default function TareasDiariasPage() {
  const { allowed, loading } = useRoleGuard(MODULE_ROLES.tareasDiarias)

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 text-sm text-muted-foreground">
        Validando permisos...
      </div>
    )
  }

  if (!allowed) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 text-sm text-muted-foreground">
        Redirigiendo...
      </div>
    )
  }

  return <TareasDiariasModule />
}
