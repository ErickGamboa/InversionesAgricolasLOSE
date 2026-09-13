/**
 * Matriz de permisos del sistema. Es la única fuente de verdad para el sidebar,
 * los guards de cliente (`useRoleGuard`) y los guards de servidor (`requireRole`).
 * Al agregar un módulo nuevo, agréguelo aquí primero.
 */

export type UserRole = "admin" | "operario" | "chofer"

export const ALL_ROLES: UserRole[] = ["admin", "operario", "chofer"]

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrador",
  operario: "Operario",
  chofer: "Chofer",
}

/** Primer módulo al que cada rol sí tiene acceso; destino de los redirects. */
export const ROLE_HOME: Record<UserRole, string> = {
  admin: "/dashboard",
  operario: "/dashboard/recepcion",
  chofer: "/dashboard/transporte-interno",
}

export const MODULE_ROLES = {
  // Dashboard general (montos consolidados de compras/ventas)
  dashboard: ["admin"],

  // Análisis histórico (precios, volúmenes, márgenes)
  analisis: ["admin"],

  // Operaciones administrativas
  ventasPlantas: ["admin"],
  comprasRegulares: ["admin"],
  comprasEspeciales: ["admin"],
  transporteContratado: ["admin"],
  transporteInterno: ["admin", "chofer"],
  /** Marca compras como pagadas: solo admin, igual que las compras mismas. */
  cuentasPorPagar: ["admin"],

  // Operaciones personales
  planillas: ["admin"],
  tareasDiarias: ["admin"],

  // Operaciones en planta
  recepcion: ["admin", "operario"],
  boletasRecepcion: ["admin", "operario"],

  // Mantenimiento
  clientes: ["admin", "operario", "chofer"],
  choferes: ["admin", "operario", "chofer"],
  placas: ["admin", "operario", "chofer"],
  plantas: ["admin", "operario"],
  tiposPago: ["admin", "operario"],
  /** El tipo de cambio afecta todos los montos convertidos: solo admin. */
  tiposCambio: ["admin"],

  // Renombrar el título del sistema (tabla `configuracion`, afecta a todos)
  configuracionTitulo: ["admin", "operario"],
} satisfies Record<string, UserRole[]>

export function hasAccess(
  role: UserRole | null | undefined,
  allowedRoles: readonly UserRole[],
): boolean {
  return !!role && allowedRoles.includes(role)
}

/** Ruta a la que enviar a un usuario que no tiene permiso donde está. */
export function homeForRole(role: UserRole | null | undefined): string {
  return role ? ROLE_HOME[role] : "/auth/login"
}
