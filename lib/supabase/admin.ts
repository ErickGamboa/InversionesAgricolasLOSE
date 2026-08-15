import { createClient as createSupabaseClient } from "@supabase/supabase-js"

/**
 * Cliente con service role key. Se salta RLS por completo.
 *
 * Existe solo para el cron de tipo de cambio, que corre sin sesión de usuario y
 * por lo tanto no pasa la policy `tipos_cambio_escritura_admin`
 * (`obtener_rol() = 'admin'` devuelve null cuando no hay `auth.uid()`).
 *
 * NUNCA importarlo desde un Client Component ni desde una ruta que reciba datos
 * del usuario sin validar: aquí no hay red de seguridad de RLS.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno",
    )
  }

  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function tieneServiceRole(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
}
