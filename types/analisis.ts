export type GranoAnalisis = "mes" | "semana"
export type TipoPina = "IQF" | "Jugo"
export type Moneda = "CRC" | "USD"

export interface FiltrosAnalisis {
  desde: string
  hasta: string
  grano: GranoAnalisis
  plantaId: number | null
  clienteId: number | null
  tipoPina: TipoPina | null
  procedencia: "campo" | "planta" | null
}

export interface FilaPrecioVenta {
  periodo: string
  planta_id: number | null
  planta: string | null
  tipo_pina: string | null
  kilos: number
  monto_usd: number
  monto_crc: number | null
  precio_usd: number | null
  precio_crc: number | null
  sin_tipo_cambio: number
}

export interface FilaPrecioCompra {
  periodo: string
  tipo_pina: string | null
  procedencia_tipo: string | null
  kilos: number
  monto_crc: number | null
  precio_crc: number | null
  sin_tipo_cambio: number
}

export interface FilaVolumen {
  periodo: string
  kilos_comprados: number
  kilos_vendidos: number
}

export interface FilaCastigo {
  periodo: string
  planta_id: number | null
  planta: string | null
  kilos_reportados: number
  castigo_kilos: number
  pct_castigo: number | null
  pagado_castigo_usd: number
  costo_castigo_usd: number
}

export interface FilaFlujo {
  periodo: string
  ingreso_ventas: number | null
  ingreso_transporte: number
  egreso_compras_regulares: number | null
  egreso_compras_especiales: number
  egreso_transporte_contratado: number
  egreso_diesel: number
  egreso_planilla: number
  sin_tipo_cambio: number
}

export interface FilaSocio {
  tipo: "proveedor" | "planta"
  socio_id: number | null
  nombre: string
  kilos: number
  monto_crc: number | null
}

export interface DatosAnalisis {
  preciosVenta: FilaPrecioVenta[]
  preciosCompra: FilaPrecioCompra[]
  volumen: FilaVolumen[]
  castigo: FilaCastigo[]
  flujo: FilaFlujo[]
  socios: FilaSocio[]
}
