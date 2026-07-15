// Color determinístico por planta (Tropical, Ticofrut, etc.), estilo pill igual que
// tipo_pina (IQF/Jugo). El mismo nombre de planta siempre recibe el mismo color.
//
// IMPORTANTE: las clases se listan completas (no interpoladas) para que Tailwind las
// detecte durante el build.

const PLANTA_COLOR_PALETTE = [
  "bg-red-100 text-red-800 border border-red-200",
  "bg-orange-100 text-orange-800 border border-orange-200",
  "bg-amber-100 text-amber-800 border border-amber-200",
  "bg-green-100 text-green-800 border border-green-200",
  "bg-teal-100 text-teal-800 border border-teal-200",
  "bg-cyan-100 text-cyan-800 border border-cyan-200",
  "bg-blue-100 text-blue-800 border border-blue-200",
  "bg-indigo-100 text-indigo-800 border border-indigo-200",
  "bg-purple-100 text-purple-800 border border-purple-200",
  "bg-pink-100 text-pink-800 border border-pink-200",
]

const FALLBACK_COLOR = "bg-gray-100 text-gray-700 border border-gray-200"

// Hash determinístico simple (djb2) sobre una clave normalizada.
function hashKey(key: string): number {
  let hash = 5381
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 33) ^ key.charCodeAt(i)
  }
  return Math.abs(hash)
}

/**
 * Devuelve las clases Tailwind (pill) para una planta según su nombre o id.
 * Determinístico: la misma clave siempre produce el mismo color.
 */
export function getPlantaColorClasses(key: string | number | null | undefined): string {
  if (key === null || key === undefined) return FALLBACK_COLOR
  const normalized = String(key).trim().toLowerCase()
  if (!normalized) return FALLBACK_COLOR
  return PLANTA_COLOR_PALETTE[hashKey(normalized) % PLANTA_COLOR_PALETTE.length]
}
