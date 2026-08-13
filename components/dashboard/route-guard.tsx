"use client"

import { useUserRole } from "@/hooks/use-user-role"
import { hasAccess, ROLE_LABELS, type UserRole } from "@/lib/permissions"
import { Loader2 } from "lucide-react"

interface RouteGuardProps {
  children: React.ReactNode
  allowedRoles: readonly UserRole[]
}

export function RouteGuard({ children, allowedRoles }: RouteGuardProps) {
  const { role, loading } = useUserRole()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!role) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-destructive">Acceso denegado</h1>
          <p className="text-muted-foreground mt-2">No tienes acceso a esta página.</p>
        </div>
      </div>
    )
  }

  if (!hasAccess(role, allowedRoles)) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-destructive">Acceso denegado</h1>
          <p className="text-muted-foreground mt-2">
            No tienes permisos para acceder a esta sección.
          </p>
          <p className="text-sm text-muted-foreground mt-4">
            Tu rol actual: <span className="font-semibold">{ROLE_LABELS[role]}</span>
          </p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
