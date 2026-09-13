export type MonedaCxp = "CRC" | "USD"
export type OrigenCxp = "regular" | "especial"

/**
 * El proveedor es obligatorio para pagar, pero no para ver: sin proveedor la
 * pantalla muestra la lista completa ordenada por antigüedad, que es la cola de
 * trabajo. Al elegir uno, ese pasa a ser el filtro y se habilita el pago.
 */
export interface FiltrosCxp {
  desde: string | null
  hasta: string | null
  clienteId: number | null
  origen: OrigenCxp | null
  moneda: MonedaCxp
  tipoPina: string | null
  procedencia: string | null
}

export interface DocumentoCxp {
  origen: OrigenCxp
  documento_id: number
  fecha: string
  cliente_id: number | null
  proveedor: string
  numero_boleta: string | null
  tipo_pina: string | null
  kilos: number
  monto: number
  moneda: MonedaCxp
  pagado: boolean
  fecha_pago: string | null
  pago_lote: string | null
  dias: number
}

export interface ResumenProveedorCxp {
  cliente_id: number | null
  proveedor: string
  moneda: MonedaCxp
  documentos: number
  saldo: number
  fecha_mas_vieja: string
  dias_mas_viejo: number
  saldo_tramo_1: number
  saldo_tramo_2: number
  saldo_tramo_3: number
  saldo_tramo_4: number
}

export interface LoteCxp {
  pago_lote: string
  fecha_pago: string | null
  cliente_id: number | null
  proveedor: string
  moneda: MonedaCxp
  documentos: number
  total: number
  numero_deposito: string | null
  fecha_primera: string
  fecha_ultima: string
}

/** Lo que la pantalla le mostró al usuario y manda de vuelta como control. */
export interface DatosPago {
  clienteId: number
  moneda: MonedaCxp
  documentosEsperados: number
  totalEsperado: number
  fechaPago: string
  desde: string | null
  hasta: string | null
  origen: OrigenCxp | null
  tipoPina: string | null
  procedencia: string | null
  tipoPagoId: number | null
  numeroDeposito: string | null
}

export interface ResultadoPago {
  lote: string
  documentos: number
  total: number
}

/** Cortes de antigüedad en días. El cuarto tramo es "más de p_corte_3". */
export const CORTES_ANTIGUEDAD = { uno: 15, dos: 30, tres: 60 } as const

export const TRAMOS = [
  { clave: "saldo_tramo_1", etiqueta: "0 – 15 días", nombre: "Reciente" },
  { clave: "saldo_tramo_2", etiqueta: "16 – 30 días", nombre: "Por atender" },
  { clave: "saldo_tramo_3", etiqueta: "31 – 60 días", nombre: "Atrasado" },
  { clave: "saldo_tramo_4", etiqueta: "+60 días", nombre: "Crítico" },
] as const satisfies readonly {
  clave: keyof ResumenProveedorCxp
  etiqueta: string
  nombre: string
}[]
