"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useUserRole } from "@/hooks/use-user-role"
import { hasAccess, homeForRole, type UserRole } from "@/lib/permissions"

interface UseRoleGuardOptions {
  /** Destino del redirect. Por defecto, el módulo inicial del rol actual. */
  redirectTo?: string
}

/**
 * Guard de cliente para páginas de dashboard. Redirige al usuario a su propio
 * módulo inicial cuando su rol no está en `allowedRoles`.
 */
export function useRoleGuard(
  allowedRoles: readonly UserRole[],
  options: UseRoleGuardOptions = {},
) {
  const { redirectTo } = options
  const router = useRouter()
  const { role, loading } = useUserRole()

  const allowed = hasAccess(role, allowedRoles)

  useEffect(() => {
    if (loading || allowed) return
    router.replace(redirectTo ?? homeForRole(role))
  }, [loading, allowed, role, redirectTo, router])

  return { allowed, loading, role }
}
