export type FuenteTipoCambio = "BCCR" | "Hacienda" | "manual"

export interface TipoCambio {
  fecha: string
  compra: number
  venta: number
  fuente: FuenteTipoCambio
  creado_en: string
  actualizado_en: string
}

/** Lo que devuelve una fuente externa antes de guardarse. */
export interface TipoCambioDia {
  fecha: string
  compra: number
  venta: number
  fuente: Exclude<FuenteTipoCambio, "manual">
}

export interface ResultadoSync {
  fuente: FuenteTipoCambio | null
  dias: number
  desde: string | null
  hasta: string | null
  mensaje: string
}
