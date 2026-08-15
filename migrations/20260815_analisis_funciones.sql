-- Funciones de agregación para el módulo de Análisis.
--
-- Por qué van en la base y no en el navegador: los gráficos cubren años enteros.
-- Traer dos años de `compras_regulares` al cliente para sumarlos ahí funciona
-- hoy con pocos miles de filas y deja de funcionar cuando crezcan. Cada función
-- devuelve unas decenas de filas ya agregadas.
--
-- Todas son SECURITY INVOKER (el default), así que RLS se sigue aplicando: un
-- usuario sin permiso de lectura sobre una tabla recibe cero filas de ella.
--
-- Convenciones comunes:
--   p_grano  'mes' (default) o 'semana'. La semana arranca lunes, igual que la
--            semana ISO que ya guardan los formularios en `numero_semana`.
--   periodo  Primer día del mes o de la semana. La etiqueta la arma la UI.
--   Montos   Siempre en colones salvo donde el nombre diga _usd.
--
-- Conversión de moneda: `ventas_plantas` se maneja en dólares y
-- `compras_regulares` tiene `pago_dolares` por fila. Se convierten con
-- public.tipo_cambio_en(fecha, ...) — tipo de cambio de COMPRA para valorar lo
-- que se recibe en dólares y de VENTA para lo que se paga en dólares.
-- Cuando no hay tipo de cambio cargado para esa fecha la conversión da NULL, y
-- las funciones cuentan esas filas en `sin_tipo_cambio` para que la pantalla
-- pueda avisar en vez de mostrar un total incompleto como si fuera correcto.

BEGIN;

-- Primer día del mes o de la semana según el grano pedido.
CREATE OR REPLACE FUNCTION public.analisis_periodo(p_fecha date, p_grano text)
RETURNS date
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT date_trunc(
        CASE WHEN p_grano = 'semana' THEN 'week' ELSE 'month' END,
        p_fecha::timestamp
    )::date
$$;

-- ---------------------------------------------------------------------------
-- 1. Precio de venta por planta y calidad
--    Alimenta también el análisis de margen y el de mix IQF/Jugo.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_precios_venta(
    p_desde date,
    p_hasta date,
    p_grano text DEFAULT 'mes',
    p_planta_id bigint DEFAULT NULL,
    p_tipo_pina text DEFAULT NULL
)
RETURNS TABLE (
    periodo date,
    planta_id bigint,
    planta text,
    tipo_pina text,
    kilos numeric,
    monto_usd numeric,
    monto_crc numeric,
    precio_usd numeric,
    precio_crc numeric,
    sin_tipo_cambio bigint
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        public.analisis_periodo(v.fecha, p_grano) AS periodo,
        v.planta_id,
        pl.nombre AS planta,
        v.tipo_pina,
        SUM(v.total_kilos) AS kilos,
        SUM(v.total_pagar_pina) AS monto_usd,
        SUM(v.total_pagar_pina * public.tipo_cambio_en(v.fecha, 'compra')) AS monto_crc,
        -- Precio ponderado por kilos, no promedio simple de la columna de precio:
        -- el promedio simple pesa igual un camión que veinte.
        CASE WHEN SUM(v.total_kilos) > 0
             THEN SUM(v.total_pagar_pina) / SUM(v.total_kilos) END AS precio_usd,
        CASE WHEN SUM(v.total_kilos) > 0
             THEN SUM(v.total_pagar_pina * public.tipo_cambio_en(v.fecha, 'compra')) / SUM(v.total_kilos) END AS precio_crc,
        COUNT(*) FILTER (WHERE public.tipo_cambio_en(v.fecha, 'compra') IS NULL) AS sin_tipo_cambio
    FROM public.ventas_plantas v
    LEFT JOIN public.plantas pl ON pl.id = v.planta_id
    WHERE v.fecha BETWEEN p_desde AND p_hasta
      AND (p_planta_id IS NULL OR v.planta_id = p_planta_id)
      AND (p_tipo_pina IS NULL OR v.tipo_pina = p_tipo_pina)
    GROUP BY 1, 2, 3, 4
    ORDER BY 1, 3, 4
$$;

-- ---------------------------------------------------------------------------
-- 2. Precio de compra
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_precios_compra(
    p_desde date,
    p_hasta date,
    p_grano text DEFAULT 'mes',
    p_cliente_id bigint DEFAULT NULL,
    p_tipo_pina text DEFAULT NULL,
    p_procedencia text DEFAULT NULL
)
RETURNS TABLE (
    periodo date,
    tipo_pina text,
    procedencia_tipo text,
    kilos numeric,
    monto_crc numeric,
    precio_crc numeric,
    sin_tipo_cambio bigint
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        public.analisis_periodo(c.fecha, p_grano) AS periodo,
        c.tipo_pina,
        c.procedencia_tipo,
        SUM(c.numero_kilos) AS kilos,
        SUM(
            CASE WHEN c.pago_dolares
                 THEN c.total_a_pagar * public.tipo_cambio_en(c.fecha, 'venta')
                 ELSE c.total_a_pagar END
        ) AS monto_crc,
        CASE WHEN SUM(c.numero_kilos) > 0 THEN
            SUM(
                CASE WHEN c.pago_dolares
                     THEN c.total_a_pagar * public.tipo_cambio_en(c.fecha, 'venta')
                     ELSE c.total_a_pagar END
            ) / SUM(c.numero_kilos)
        END AS precio_crc,
        COUNT(*) FILTER (
            WHERE c.pago_dolares AND public.tipo_cambio_en(c.fecha, 'venta') IS NULL
        ) AS sin_tipo_cambio
    FROM public.compras_regulares c
    WHERE c.fecha BETWEEN p_desde AND p_hasta
      AND (p_cliente_id IS NULL OR c.cliente_id = p_cliente_id)
      AND (p_tipo_pina IS NULL OR c.tipo_pina = p_tipo_pina)
      AND (p_procedencia IS NULL OR c.procedencia_tipo = p_procedencia)
    GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3
$$;

-- ---------------------------------------------------------------------------
-- 3. Kilos comprados contra kilos vendidos
--    La compra suma las dos tablas: regulares y especiales.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_volumen(
    p_desde date,
    p_hasta date,
    p_grano text DEFAULT 'mes'
)
RETURNS TABLE (
    periodo date,
    kilos_comprados numeric,
    kilos_vendidos numeric
)
LANGUAGE sql
STABLE
AS $$
    WITH movimientos AS (
        SELECT public.analisis_periodo(fecha, p_grano) AS periodo,
               numero_kilos AS comprados,
               0::numeric AS vendidos
        FROM public.compras_regulares
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha, p_grano),
               total_kilos,
               0::numeric
        FROM public.compras_especiales
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha, p_grano),
               0::numeric,
               total_kilos
        FROM public.ventas_plantas
        WHERE fecha BETWEEN p_desde AND p_hasta
    )
    SELECT periodo,
           SUM(comprados) AS kilos_comprados,
           SUM(vendidos) AS kilos_vendidos
    FROM movimientos
    GROUP BY periodo
    ORDER BY periodo
$$;

-- ---------------------------------------------------------------------------
-- 4. Castigo aplicado por planta
--
--    `costo_castigo_usd` es lo que el castigo le cuesta al negocio: la
--    diferencia entre lo que esos kilos habrían valido al precio de su calidad
--    y lo que la planta realmente pagó por ellos.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_castigo(
    p_desde date,
    p_hasta date,
    p_grano text DEFAULT 'mes',
    p_planta_id bigint DEFAULT NULL
)
RETURNS TABLE (
    periodo date,
    planta_id bigint,
    planta text,
    kilos_reportados numeric,
    castigo_kilos numeric,
    pct_castigo numeric,
    pagado_castigo_usd numeric,
    costo_castigo_usd numeric
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        public.analisis_periodo(v.fecha, p_grano) AS periodo,
        v.planta_id,
        pl.nombre AS planta,
        SUM(v.kilos_reportados) AS kilos_reportados,
        SUM(v.castigo_kilos) AS castigo_kilos,
        CASE WHEN SUM(v.kilos_reportados) > 0
             THEN SUM(v.castigo_kilos) / SUM(v.kilos_reportados) * 100 END AS pct_castigo,
        SUM(COALESCE(v.total_pagar_castigo, 0)) AS pagado_castigo_usd,
        SUM(
            COALESCE(v.castigo_kilos, 0) * COALESCE(v.precio_iqf, v.precio_jugo, 0)
            - COALESCE(v.total_pagar_castigo, 0)
        ) AS costo_castigo_usd
    FROM public.ventas_plantas v
    LEFT JOIN public.plantas pl ON pl.id = v.planta_id
    WHERE v.fecha BETWEEN p_desde AND p_hasta
      AND (p_planta_id IS NULL OR v.planta_id = p_planta_id)
    GROUP BY 1, 2, 3
    ORDER BY 1, 3
$$;

-- ---------------------------------------------------------------------------
-- 5. Ingresos contra egresos, todo en colones
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_flujo(
    p_desde date,
    p_hasta date,
    p_grano text DEFAULT 'mes'
)
RETURNS TABLE (
    periodo date,
    ingreso_ventas numeric,
    ingreso_transporte numeric,
    egreso_compras_regulares numeric,
    egreso_compras_especiales numeric,
    egreso_transporte_contratado numeric,
    egreso_diesel numeric,
    egreso_planilla numeric,
    sin_tipo_cambio bigint
)
LANGUAGE sql
STABLE
AS $$
    WITH partidas AS (
        -- Ventas a plantas: dólares. Se valoran al tipo de cambio de compra.
        SELECT public.analisis_periodo(fecha, p_grano) AS periodo,
               (COALESCE(total_pagar_pina, 0) + COALESCE(total_pagar_castigo, 0))
                   * public.tipo_cambio_en(fecha, 'compra') AS ingreso_ventas,
               0::numeric AS ingreso_transporte,
               0::numeric AS compras_regulares,
               0::numeric AS compras_especiales,
               0::numeric AS transporte_contratado,
               0::numeric AS diesel,
               0::numeric AS planilla,
               (public.tipo_cambio_en(fecha, 'compra') IS NULL)::int AS falta_tc
        FROM public.ventas_plantas
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha, p_grano),
               0, COALESCE(ingreso, 0), 0, 0, 0, COALESCE(diesel, 0), 0, 0
        FROM public.transporte_interno
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        -- Compras regulares: colones o dólares según `pago_dolares`.
        SELECT public.analisis_periodo(fecha, p_grano),
               0, 0,
               CASE WHEN pago_dolares
                    THEN total_a_pagar * public.tipo_cambio_en(fecha, 'venta')
                    ELSE total_a_pagar END,
               0, 0, 0, 0,
               (pago_dolares AND public.tipo_cambio_en(fecha, 'venta') IS NULL)::int
        FROM public.compras_regulares
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha, p_grano),
               0, 0, 0, COALESCE(total_a_pagar, 0), 0, 0, 0, 0
        FROM public.compras_especiales
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha, p_grano),
               0, 0, 0, 0, COALESCE(total_a_pagar, 0), 0, 0, 0
        FROM public.transporte_contratado
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT public.analisis_periodo(fecha_pago, p_grano),
               0, 0, 0, 0, 0, 0, COALESCE(neto, 0), 0
        FROM public.planillas
        WHERE fecha_pago BETWEEN p_desde AND p_hasta
    )
    SELECT periodo,
           SUM(ingreso_ventas),
           SUM(ingreso_transporte),
           SUM(compras_regulares),
           SUM(compras_especiales),
           SUM(transporte_contratado),
           SUM(diesel),
           SUM(planilla),
           SUM(falta_tc)::bigint
    FROM partidas
    GROUP BY periodo
    ORDER BY periodo
$$;

-- ---------------------------------------------------------------------------
-- 6. A quién le compro y a quién le vendo
--    Una sola función con columna `tipo` para no duplicar la lógica de rango.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.analisis_socios(
    p_desde date,
    p_hasta date
)
RETURNS TABLE (
    tipo text,
    socio_id bigint,
    nombre text,
    kilos numeric,
    monto_crc numeric
)
LANGUAGE sql
STABLE
AS $$
    WITH compras AS (
        SELECT cliente_id,
               numero_kilos AS kilos,
               CASE WHEN pago_dolares
                    THEN total_a_pagar * public.tipo_cambio_en(fecha, 'venta')
                    ELSE total_a_pagar END AS monto
        FROM public.compras_regulares
        WHERE fecha BETWEEN p_desde AND p_hasta

        UNION ALL

        SELECT cliente_id, total_kilos, total_a_pagar
        FROM public.compras_especiales
        WHERE fecha BETWEEN p_desde AND p_hasta
    )
    SELECT 'proveedor'::text AS tipo,
           c.cliente_id AS socio_id,
           COALESCE(cl.nombre, 'Sin proveedor') AS nombre,
           SUM(c.kilos) AS kilos,
           SUM(c.monto) AS monto_crc
    FROM compras c
    LEFT JOIN public.clientes cl ON cl.id = c.cliente_id
    GROUP BY 1, 2, 3

    UNION ALL

    SELECT 'planta'::text,
           v.planta_id,
           COALESCE(pl.nombre, 'Sin planta'),
           SUM(v.total_kilos),
           SUM(v.total_pagar_pina * public.tipo_cambio_en(v.fecha, 'compra'))
    FROM public.ventas_plantas v
    LEFT JOIN public.plantas pl ON pl.id = v.planta_id
    WHERE v.fecha BETWEEN p_desde AND p_hasta
    GROUP BY 1, 2, 3

    ORDER BY 1, 4 DESC NULLS LAST
$$;

-- Solo usuarios autenticados. Las funciones son SECURITY INVOKER, así que RLS
-- decide qué filas ve cada rol; esto además le cierra la puerta a `anon`.
DO $$
DECLARE
    v_firma text;
BEGIN
    FOREACH v_firma IN ARRAY ARRAY[
        'public.analisis_periodo(date, text)',
        'public.analisis_precios_venta(date, date, text, bigint, text)',
        'public.analisis_precios_compra(date, date, text, bigint, text, text)',
        'public.analisis_volumen(date, date, text)',
        'public.analisis_castigo(date, date, text, bigint)',
        'public.analisis_flujo(date, date, text)',
        'public.analisis_socios(date, date)'
    ]
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_firma);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_firma);
        -- service_role queda incluido explícitamente: al revocar de PUBLIC
        -- perdería el permiso, y con él cualquier job de servidor a futuro.
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_firma);
    END LOOP;
END $$;

-- Índices por fecha: son el filtro de toda función de este archivo.
CREATE INDEX IF NOT EXISTS idx_ventas_plantas_fecha ON public.ventas_plantas(fecha);
CREATE INDEX IF NOT EXISTS idx_compras_regulares_fecha ON public.compras_regulares(fecha);
CREATE INDEX IF NOT EXISTS idx_compras_especiales_fecha ON public.compras_especiales(fecha);
CREATE INDEX IF NOT EXISTS idx_transporte_contratado_fecha ON public.transporte_contratado(fecha);
CREATE INDEX IF NOT EXISTS idx_transporte_interno_fecha ON public.transporte_interno(fecha);

COMMIT;
