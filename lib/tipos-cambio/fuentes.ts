import type { TipoCambioDia } from "@/types/tipo-cambio"

/**
 * Fuentes externas del tipo de cambio USD -> CRC.
 *
 * Hay dos, y se complementan:
 *
 *   Hacienda  — https://api.hacienda.go.cr/indicadores/tc/dolar
 *               No pide credenciales, pero solo devuelve el valor del día de hoy.
 *               Sirve como respaldo y para arrancar sin trámites.
 *
 *   BCCR      — Web Service de Indicadores Económicos.
 *               Es la fuente oficial y acepta RANGOS DE FECHAS, así que es la
 *               única con la que se puede cargar el histórico de años anteriores
 *               y rellenar huecos si el cron se cayó varios días.
 *               Requiere registrar un correo en el BCCR y usar el token que
 *               envían (gratis): BCCR_EMAIL y BCCR_TOKEN.
 *
 * El BCCR no publica los fines de semana ni feriados; esos días simplemente no
 * vienen en la respuesta y quedan sin fila. Por eso las lecturas van siempre
 * por `public.tipo_cambio_en()`, que arrastra el último valor publicado.
 */

const URL_HACIENDA = "https://api.hacienda.go.cr/indicadores/tc/dolar"

const URL_BCCR =
  "https://gee.bccr.fi.cr/indicadoreseconomicos/WebServices/wsIndicadoresEconomicos.asmx/ObtenerIndicadoresEconomicos"

/** Códigos de indicador del BCCR. */
const INDICADOR_COMPRA = "317"
const INDICADOR_VENTA = "318"

export function bccrConfigurado(): boolean {
  return Boolean(process.env.BCCR_EMAIL && process.env.BCCR_TOKEN)
}

/** `YYYY-MM-DD` en hora de Costa Rica, que es como se guardan todas las fechas del sistema. */
export function fechaCR(date: Date = new Date()): string {
  return date.toLocaleDateString("en-CA", { timeZone: "America/Costa_Rica" })
}

/** El BCCR espera las fechas como dd/mm/yyyy. */
function fechaBCCR(date: Date): string {
  const dia = String(date.getDate()).padStart(2, "0")
  const mes = String(date.getMonth() + 1).padStart(2, "0")
  return `${dia}/${mes}/${date.getFullYear()}`
}

function normalizarFecha(valor: string): string {
  // Las dos fuentes devuelven a veces "2026-08-15" y a veces
  // "2026-08-15T00:00:00-06:00". Los primeros 10 caracteres sirven en ambos casos.
  return valor.slice(0, 10)
}

// ---------------------------------------------------------------------------
// Hacienda
// ---------------------------------------------------------------------------

interface RespuestaHacienda {
  compra?: { fecha?: string; valor?: number }
  venta?: { fecha?: string; valor?: number }
}

export async function obtenerDeHacienda(): Promise<TipoCambioDia[]> {
  const res = await fetch(URL_HACIENDA, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  })

  if (!res.ok) {
    throw new Error(`Hacienda respondió ${res.status}`)
  }

  const json = (await res.json()) as RespuestaHacienda
  const compra = Number(json.compra?.valor)
  const venta = Number(json.venta?.valor)
  const fecha = normalizarFecha(json.venta?.fecha ?? json.compra?.fecha ?? "")

  if (!fecha || !Number.isFinite(compra) || !Number.isFinite(venta) || compra <= 0 || venta <= 0) {
    throw new Error("Hacienda devolvió una respuesta sin valores válidos")
  }

  return [{ fecha, compra, venta, fuente: "Hacienda" }]
}

// ---------------------------------------------------------------------------
// BCCR
// ---------------------------------------------------------------------------

function desescaparXml(texto: string): string {
  return texto
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

/**
 * El servicio devuelve un XML que a su vez contiene otro XML escapado, con un
 * bloque por día. En vez de armar un parser completo se extraen los pares
 * fecha/valor, que es lo único que se necesita y aguanta cambios en el resto
 * de la estructura.
 */
function parsearRespuestaBCCR(xml: string): Map<string, number> {
  const plano = desescaparXml(xml)
  const valores = new Map<string, number>()

  const bloques = plano.match(/<INGC011_CAT_INDICADORECONOMIC>[\s\S]*?<\/INGC011_CAT_INDICADORECONOMIC>/g)
  if (!bloques) return valores

  for (const bloque of bloques) {
    const fecha = bloque.match(/<DES_FECHA>([^<]+)<\/DES_FECHA>/)?.[1]
    const valor = bloque.match(/<NUM_VALOR>([^<]+)<\/NUM_VALOR>/)?.[1]
    if (!fecha || !valor) continue

    const numero = Number(valor)
    if (!Number.isFinite(numero) || numero <= 0) continue

    valores.set(normalizarFecha(fecha), numero)
  }

  return valores
}

async function consultarIndicadorBCCR(
  indicador: string,
  desde: Date,
  hasta: Date,
): Promise<Map<string, number>> {
  const email = process.env.BCCR_EMAIL
  const token = process.env.BCCR_TOKEN

  if (!email || !token) {
    throw new Error("Faltan BCCR_EMAIL o BCCR_TOKEN en el entorno")
  }

  const body = new URLSearchParams({
    Indicador: indicador,
    FechaInicio: fechaBCCR(desde),
    FechaFinal: fechaBCCR(hasta),
    Nombre: process.env.BCCR_NOMBRE ?? "Inversiones Agricolas LOSE",
    SubNiveles: "N",
    CorreoElectronico: email,
    Token: token,
  })

  const res = await fetch(URL_BCCR, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  })

  if (!res.ok) {
    throw new Error(`BCCR respondió ${res.status} para el indicador ${indicador}`)
  }

  const xml = await res.text()
  const valores = parsearRespuestaBCCR(xml)

  if (valores.size === 0) {
    // El servicio devuelve un cuerpo vacío cuando el token es inválido o falta
    // un parámetro, sin código de error. Es la falla más común al configurarlo.
    throw new Error(
      `El BCCR no devolvió datos para el indicador ${indicador}. Revise BCCR_EMAIL, BCCR_TOKEN y el rango de fechas.`,
    )
  }

  return valores
}

export async function obtenerDeBCCR(desde: Date, hasta: Date): Promise<TipoCambioDia[]> {
  const [compras, ventas] = await Promise.all([
    consultarIndicadorBCCR(INDICADOR_COMPRA, desde, hasta),
    consultarIndicadorBCCR(INDICADOR_VENTA, desde, hasta),
  ])

  const dias: TipoCambioDia[] = []

  for (const [fecha, compra] of compras) {
    const venta = ventas.get(fecha)
    // Un día con solo uno de los dos indicadores se descarta: la tabla exige
    // ambos y guardar la mitad daría un margen falso.
    if (venta === undefined) continue
    dias.push({ fecha, compra, venta, fuente: "BCCR" })
  }

  return dias.sort((a, b) => a.fecha.localeCompare(b.fecha))
}
