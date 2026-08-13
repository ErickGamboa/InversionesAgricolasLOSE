import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { homeForRole, hasAccess, type UserRole } from "@/lib/permissions"

/** Lee el rol del usuario autenticado desde `perfiles`. Solo Server Components / Route Handlers. */
export async function getUserRole(): Promise<UserRole | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data, error } = await supabase
    .from("perfiles")
    .select("rol")
    .eq("id", user.id)
    .single()

  if (error || !data) return null

  return data.rol as UserRole
}

/**
 * Corta la petición si el rol no está permitido. Llámelo al inicio de la página,
 * ANTES de consultar datos, para que la información no salga en el payload RSC.
 */
export async function requireRole(allowedRoles: readonly UserRole[]): Promise<UserRole> {
  const role = await getUserRole()

  if (!role) {
    redirect("/auth/login")
  }

  if (!hasAccess(role, allowedRoles)) {
    redirect(homeForRole(role))
  }

  return role
}
