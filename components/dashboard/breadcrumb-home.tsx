"use client"

import Link from "next/link"
import { BreadcrumbLink } from "@/components/ui/breadcrumb"
import { useUserRole } from "@/hooks/use-user-role"
import { homeForRole } from "@/lib/permissions"

/**
 * Raíz del breadcrumb. Apunta al módulo inicial del rol actual, porque
 * `/dashboard` es exclusivo de admin y para los demás roles redirige.
 */
export function BreadcrumbHome() {
  const { role, loading } = useUserRole()

  if (loading || !role) {
    return <span className="text-muted-foreground">Inicio</span>
  }

  return (
    <BreadcrumbLink asChild>
      <Link href={homeForRole(role)}>{role === "admin" ? "Dashboard" : "Inicio"}</Link>
    </BreadcrumbLink>
  )
}
