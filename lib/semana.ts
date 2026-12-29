/**
 * Número de semana de la empresa: semanas de domingo a sábado, donde la semana 1
 * es la que contiene el 1 de enero. Los últimos días de diciembre que comparten
 * semana con el 1 de enero pertenecen, por tanto, a la semana 1 del año siguiente.
 *
 * NO es la semana ISO (lunes a domingo): no usar `getISOWeek` para `numero_semana`.
 *
 * Los textos se leen como fecha de calendario (YYYY-MM-DD), sin conversión de zona
 * horaria; los `Date` se leen en hora local.
 */
export function getNumeroSemana(fecha: Date | string): number {
  const [year, month, day] =
    typeof fecha === "string"
      ? fecha.slice(0, 10).split("-").map(Number)
      : [fecha.getFullYear(), fecha.getMonth() + 1, fecha.getDate()]

  const DIA_MS = 86_400_000
  const dia = new Date(Date.UTC(year, month - 1, day))

  // El sábado que cierra la semana define a qué año pertenece.
  const sabado = new Date(dia.getTime() + (6 - dia.getUTCDay()) * DIA_MS)
  const inicioAno = Date.UTC(sabado.getUTCFullYear(), 0, 1)

  return Math.floor((sabado.getTime() - inicioAno) / DIA_MS / 7) + 1
}
