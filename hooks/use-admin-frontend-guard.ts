"use client"

import { useRoleGuard } from "@/hooks/use-role-guard"

interface UseAdminFrontendGuardOptions {
  redirectTo?: string
}

/**
 * Guard para páginas exclusivas de admin. Envuelve a `useRoleGuard`; el redirect
 * lleva a cada rol a su módulo inicial (operario → Recepción, chofer → Transporte Interno).
 */
export function useAdminFrontendGuard(options: UseAdminFrontendGuardOptions = {}) {
  const { allowed, loading } = useRoleGuard(["admin"], options)

  return {
    isAdmin: allowed,
    loading,
  }
}
