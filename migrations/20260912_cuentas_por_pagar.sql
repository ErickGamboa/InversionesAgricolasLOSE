-- Módulo de Cuentas por Pagar.
--
-- Fuentes de deuda: `compras_regulares` y `compras_especiales`. No hay tabla de
-- pagos: el pago se escribe sobre la misma compra. `pago_lote` (un UUID igual
-- en todas las filas saldadas juntas) es lo que permite revertir un pago
-- completo sin tener que recordar cuáles filas eran.
--
-- Reglas que esta migración implementa:
--   * Una compra sin monto (NULL o 0) no es deuda que el sistema pueda pagar y
--     no aparece en ninguna consulta de este módulo.
--   * Un lote es de un solo proveedor y de una sola moneda. `compras_regulares`
--     puede ser CRC o USD según `pago_dolares`; `compras_especiales` es siempre
--     CRC.
--   * Prioridad por antigüedad: manda la fecha de la compra pendiente más vieja
--     de cada proveedor. No hay plazos de crédito.
--
-- Todas las funciones son SECURITY INVOKER (el default), así que RLS se sigue
-- aplicando. Ojo: `cxp_pagar` y `cxp_revertir` hacen UPDATE, por lo que el rol
-- admin necesita política de UPDATE sobre ambas tablas de compras.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Columnas de pago
-- ---------------------------------------------------------------------------

ALTER TABLE public.compras_regulares
    ADD COLUMN IF NOT EXISTS fecha_pago date,
    ADD COLUMN IF NOT EXISTS pago_lote  uuid,
    ADD COLUMN IF NOT EXISTS pagado_por uuid,
    ADD COLUMN IF NOT EXISTS pagado_en  timestamptz;

-- Las especiales no llevan tipo de pago ni número de depósito: se marcan
-- pagadas y nada más. Fecha y lote sí, porque sin ellas la compra no se puede
-- revertir ni aparece en el histórico.
ALTER TABLE public.compras_especiales
    ADD COLUMN IF NOT EXISTS fecha_pago date,
    ADD COLUMN IF NOT EXISTS pago_lote  uuid,
    ADD COLUMN IF NOT EXISTS pagado_por uuid,
    ADD COLUMN IF NOT EXISTS pagado_en  timestamptz;

COMMENT ON COLUMN public.compras_regulares.pago_lote IS
    'UUID compartido por todas las compras saldadas en un mismo pago. Se usa para revertir el pago completo.';
COMMENT ON COLUMN public.compras_especiales.pago_lote IS
    'UUID compartido por todas las compras saldadas en un mismo pago. Se usa para revertir el pago completo.';

-- Índices parciales: solo indexan lo pendiente, que siempre es una fracción del
-- histórico, y es el filtro de toda la pantalla.
CREATE INDEX IF NOT EXISTS idx_compras_regulares_pendientes
    ON public.compras_regulares (cliente_id, fecha) WHERE NOT pagado;
CREATE INDEX IF NOT EXISTS idx_compras_especiales_pendientes
    ON public.compras_especiales (cliente_id, fecha) WHERE NOT pagado;

CREATE INDEX IF NOT EXISTS idx_compras_regulares_lote
    ON public.compras_regulares (pago_lote) WHERE pago_lote IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_compras_especiales_lote
    ON public.compras_especiales (pago_lote) WHERE pago_lote IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Detalle
--
--    Una fila por compra. Es la fuente de todo lo demás: el resumen la agrupa y
--    el pago la usa para saber exactamente qué marcar, así que la pantalla y el
--    pago comparten literalmente el mismo WHERE.
--
--    p_tipo_pina y p_procedencia solo existen en compras_regulares; cuando
--    vienen con valor, las especiales quedan fuera por definición.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cxp_documentos(
    p_desde       date     DEFAULT NULL,
    p_hasta       date     DEFAULT NULL,
    p_cliente_ids bigint[] DEFAULT NULL,
    p_origen      text     DEFAULT NULL,      -- 'regular' | 'especial' | NULL = ambas
    p_moneda      text     DEFAULT 'CRC',     -- 'CRC' | 'USD'
    p_tipo_pina   text     DEFAULT NULL,
    p_procedencia text     DEFAULT NULL,
    p_estado      text     DEFAULT 'pendiente' -- 'pendiente' | 'pagado' | 'todos'
)
RETURNS TABLE (
    origen        text,
    documento_id  bigint,
    fecha         date,
    cliente_id    bigint,
    proveedor     text,
    numero_boleta text,
    tipo_pina     text,
    kilos         numeric,
    monto         numeric,
    moneda        text,
    pagado        boolean,
    fecha_pago    date,
    pago_lote     uuid,
    dias          integer
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        'regular'::text,
        c.id::bigint,
        c.fecha,
        c.cliente_id::bigint,
        COALESCE(cl.nombre, 'Sin proveedor'),
        c.numero_boleta,
        c.tipo_pina,
        c.numero_kilos,
        c.total_a_pagar,
        CASE WHEN c.pago_dolares THEN 'USD' ELSE 'CRC' END,
        COALESCE(c.pagado, false),
        c.fecha_pago,
        c.pago_lote,
        (CURRENT_DATE - c.fecha)::integer
    FROM public.compras_regulares c
    LEFT JOIN public.clientes cl ON cl.id = c.cliente_id
    WHERE COALESCE(c.total_a_pagar, 0) > 0
      AND (p_origen IS NULL OR p_origen = 'regular')
      AND (CASE WHEN c.pago_dolares THEN 'USD' ELSE 'CRC' END) = COALESCE(p_moneda, 'CRC')
      AND (p_desde IS NULL OR c.fecha >= p_desde)
      AND (p_hasta IS NULL OR c.fecha <= p_hasta)
      AND (p_cliente_ids IS NULL OR c.cliente_id = ANY (p_cliente_ids))
      AND (p_tipo_pina IS NULL OR c.tipo_pina = p_tipo_pina)
      AND (p_procedencia IS NULL OR c.procedencia_tipo = p_procedencia)
      AND (p_estado = 'todos' OR (p_estado = 'pagado') = COALESCE(c.pagado, false))

    UNION ALL

    SELECT
        'especial'::text,
        e.id::bigint,
        e.fecha,
        e.cliente_id::bigint,
        COALESCE(cl.nombre, 'Sin proveedor'),
        e.numero_boleta,
        NULL::text,
        e.total_kilos,
        e.total_a_pagar,
        'CRC'::text,
        COALESCE(e.pagado, false),
        e.fecha_pago,
        e.pago_lote,
        (CURRENT_DATE - e.fecha)::integer
    FROM public.compras_especiales e
    LEFT JOIN public.clientes cl ON cl.id = e.cliente_id
    WHERE COALESCE(e.total_a_pagar, 0) > 0
      AND (p_origen IS NULL OR p_origen = 'especial')
      AND COALESCE(p_moneda, 'CRC') = 'CRC'
      AND p_tipo_pina IS NULL
      AND p_procedencia IS NULL
      AND (p_desde IS NULL OR e.fecha >= p_desde)
      AND (p_hasta IS NULL OR e.fecha <= p_hasta)
      AND (p_cliente_ids IS NULL OR e.cliente_id = ANY (p_cliente_ids))
      AND (p_estado = 'todos' OR (p_estado = 'pagado') = COALESCE(e.pagado, false))

    ORDER BY 3, 2
$$;

-- ---------------------------------------------------------------------------
-- 3. Resumen por proveedor
--
--    Ordenado por la compra pendiente más vieja: el de arriba es al que se le
--    debe desde hace más tiempo. Los cortes de los tramos son parámetros, no
--    números escritos dentro de la consulta.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cxp_resumen(
    p_desde       date     DEFAULT NULL,
    p_hasta       date     DEFAULT NULL,
    p_cliente_ids bigint[] DEFAULT NULL,
    p_origen      text     DEFAULT NULL,
    p_moneda      text     DEFAULT 'CRC',
    p_tipo_pina   text     DEFAULT NULL,
    p_procedencia text     DEFAULT NULL,
    p_corte_1     integer  DEFAULT 15,
    p_corte_2     integer  DEFAULT 30,
    p_corte_3     integer  DEFAULT 60
)
RETURNS TABLE (
    cliente_id     bigint,
    proveedor      text,
    moneda         text,
    documentos     bigint,
    saldo          numeric,
    fecha_mas_vieja date,
    dias_mas_viejo integer,
    saldo_tramo_1  numeric,
    saldo_tramo_2  numeric,
    saldo_tramo_3  numeric,
    saldo_tramo_4  numeric
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        d.cliente_id,
        d.proveedor,
        d.moneda,
        count(*)                                                        AS documentos,
        sum(d.monto)                                                    AS saldo,
        min(d.fecha)                                                    AS fecha_mas_vieja,
        max(d.dias)                                                     AS dias_mas_viejo,
        COALESCE(sum(d.monto) FILTER (WHERE d.dias <= p_corte_1), 0)    AS saldo_tramo_1,
        COALESCE(sum(d.monto) FILTER (WHERE d.dias >  p_corte_1
                                        AND d.dias <= p_corte_2), 0)    AS saldo_tramo_2,
        COALESCE(sum(d.monto) FILTER (WHERE d.dias >  p_corte_2
                                        AND d.dias <= p_corte_3), 0)    AS saldo_tramo_3,
        COALESCE(sum(d.monto) FILTER (WHERE d.dias >  p_corte_3), 0)    AS saldo_tramo_4
    FROM public.cxp_documentos(
             p_desde, p_hasta, p_cliente_ids, p_origen,
             p_moneda, p_tipo_pina, p_procedencia, 'pendiente'
         ) d
    GROUP BY d.cliente_id, d.proveedor, d.moneda
    ORDER BY min(d.fecha), sum(d.monto) DESC
$$;

-- ---------------------------------------------------------------------------
-- 4. Pago
--
--    Entre que la pantalla muestra el total y la persona confirma pueden pasar
--    minutos, y en ese rato otro admin puede cargar una compra dentro del mismo
--    filtro o pagar tres de esas facturas. Por eso la pantalla devuelve lo que
--    le mostró al usuario (cantidad y total) y esta función se niega a seguir si
--    no cuadra: se paga lo que se aprobó, o no se paga nada.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cxp_pagar(
    p_cliente_id           bigint,
    p_moneda               text,
    p_documentos_esperados integer,
    p_total_esperado       numeric,
    p_fecha_pago           date,
    p_desde                date    DEFAULT NULL,
    p_hasta                date    DEFAULT NULL,
    p_origen               text    DEFAULT NULL,
    p_tipo_pina            text    DEFAULT NULL,
    p_procedencia          text    DEFAULT NULL,
    p_tipo_pago_id         bigint  DEFAULT NULL,
    p_numero_deposito      text    DEFAULT NULL
)
RETURNS TABLE (lote uuid, documentos integer, total numeric)
LANGUAGE plpgsql
AS $$
DECLARE
    v_reg_ids bigint[];
    v_esp_ids bigint[];
    v_docs    integer;
    v_total   numeric;
    v_lote    uuid;
    v_reg     integer := 0;
    v_esp     integer := 0;
BEGIN
    IF public.obtener_rol() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Solo un administrador puede registrar pagos';
    END IF;

    IF p_cliente_id IS NULL THEN
        RAISE EXCEPTION 'Debe seleccionar un proveedor: un pago es a una sola persona';
    END IF;

    IF p_moneda IS NULL OR p_moneda NOT IN ('CRC', 'USD') THEN
        RAISE EXCEPTION 'Moneda inválida: un lote es todo colones o todo dólares';
    END IF;

    IF p_fecha_pago IS NULL OR p_fecha_pago > CURRENT_DATE THEN
        RAISE EXCEPTION 'La fecha de pago no puede quedar en el futuro';
    END IF;

    -- Un solo statement, un solo snapshot: el conteo, el total y los ids que se
    -- van a marcar salen todos de la misma lectura.
    SELECT array_agg(d.documento_id) FILTER (WHERE d.origen = 'regular'),
           array_agg(d.documento_id) FILTER (WHERE d.origen = 'especial'),
           count(*),
           COALESCE(sum(d.monto), 0)
      INTO v_reg_ids, v_esp_ids, v_docs, v_total
      FROM public.cxp_documentos(
               p_desde, p_hasta, ARRAY[p_cliente_id], p_origen,
               p_moneda, p_tipo_pina, p_procedencia, 'pendiente'
           ) d;

    IF v_docs = 0 THEN
        RAISE EXCEPTION 'El filtro no tiene documentos pendientes';
    END IF;

    IF v_docs <> p_documentos_esperados
       OR round(v_total, 2) <> round(p_total_esperado, 2) THEN
        RAISE EXCEPTION
            'Los datos cambiaron: ahora son % documentos por %. Recargue y revise antes de pagar.',
            v_docs, round(v_total, 2);
    END IF;

    v_lote := gen_random_uuid();

    IF v_reg_ids IS NOT NULL THEN
        UPDATE public.compras_regulares c
           SET pagado          = true,
               fecha_pago      = p_fecha_pago,
               pago_lote       = v_lote,
               tipo_pago_id    = COALESCE(p_tipo_pago_id, c.tipo_pago_id),
               numero_deposito = COALESCE(p_numero_deposito, c.numero_deposito),
               pagado_por      = auth.uid(),
               pagado_en       = now()
         WHERE c.id = ANY (v_reg_ids)
           AND NOT COALESCE(c.pagado, false);
        GET DIAGNOSTICS v_reg = ROW_COUNT;
    END IF;

    IF v_esp_ids IS NOT NULL THEN
        UPDATE public.compras_especiales e
           SET pagado     = true,
               fecha_pago = p_fecha_pago,
               pago_lote  = v_lote,
               pagado_por = auth.uid(),
               pagado_en  = now()
         WHERE e.id = ANY (v_esp_ids)
           AND NOT COALESCE(e.pagado, false);
        GET DIAGNOSTICS v_esp = ROW_COUNT;
    END IF;

    -- Postgres corre en READ COMMITTED: cada statement ve una foto nueva. Si
    -- entre la lectura y el UPDATE alguien pagó una de estas facturas, acá no
    -- cuadra y la excepción revierte toda la transacción.
    IF v_reg + v_esp <> v_docs THEN
        RAISE EXCEPTION 'Otro usuario modificó estos documentos. No se registró ningún pago.';
    END IF;

    RETURN QUERY SELECT v_lote, v_docs, v_total;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Histórico de pagos, agrupado por lote
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cxp_lotes(
    p_desde       date     DEFAULT NULL,
    p_hasta       date     DEFAULT NULL,
    p_cliente_ids bigint[] DEFAULT NULL
)
RETURNS TABLE (
    pago_lote       uuid,
    fecha_pago      date,
    cliente_id      bigint,
    proveedor       text,
    moneda          text,
    documentos      bigint,
    total           numeric,
    numero_deposito text,
    fecha_primera   date,
    fecha_ultima    date
)
LANGUAGE sql
STABLE
AS $$
    WITH pagadas AS (
        SELECT c.pago_lote, c.fecha_pago, c.cliente_id::bigint AS cliente_id,
               COALESCE(cl.nombre, 'Sin proveedor') AS proveedor,
               CASE WHEN c.pago_dolares THEN 'USD' ELSE 'CRC' END AS moneda,
               c.total_a_pagar AS monto, c.numero_deposito, c.fecha
        FROM public.compras_regulares c
        LEFT JOIN public.clientes cl ON cl.id = c.cliente_id
        WHERE c.pago_lote IS NOT NULL

        UNION ALL

        SELECT e.pago_lote, e.fecha_pago, e.cliente_id::bigint,
               COALESCE(cl.nombre, 'Sin proveedor'),
               'CRC'::text,
               e.total_a_pagar, NULL::text, e.fecha
        FROM public.compras_especiales e
        LEFT JOIN public.clientes cl ON cl.id = e.cliente_id
        WHERE e.pago_lote IS NOT NULL
    )
    SELECT p.pago_lote,
           p.fecha_pago,
           p.cliente_id,
           p.proveedor,
           p.moneda,
           count(*)                              AS documentos,
           sum(p.monto)                          AS total,
           max(p.numero_deposito)                AS numero_deposito,
           min(p.fecha)                          AS fecha_primera,
           max(p.fecha)                          AS fecha_ultima
    FROM pagadas p
    WHERE (p_desde IS NULL OR p.fecha_pago >= p_desde)
      AND (p_hasta IS NULL OR p.fecha_pago <= p_hasta)
      AND (p_cliente_ids IS NULL OR p.cliente_id = ANY (p_cliente_ids))
    GROUP BY p.pago_lote, p.fecha_pago, p.cliente_id, p.proveedor, p.moneda
    ORDER BY p.fecha_pago DESC, p.proveedor
$$;

-- ---------------------------------------------------------------------------
-- 6. Reversión
--
--    Devuelve las compras del lote a pendientes, con su antigüedad original.
--    No mueve plata: deshace el registro, no el depósito.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cxp_revertir(p_lote uuid)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
    v_reg integer := 0;
    v_esp integer := 0;
BEGIN
    IF public.obtener_rol() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Solo un administrador puede revertir pagos';
    END IF;

    IF p_lote IS NULL THEN
        RAISE EXCEPTION 'Falta el lote a revertir';
    END IF;

    UPDATE public.compras_regulares
       SET pagado          = false,
           fecha_pago      = NULL,
           pago_lote       = NULL,
           numero_deposito = NULL,
           pagado_por      = NULL,
           pagado_en       = NULL
     WHERE pago_lote = p_lote;
    GET DIAGNOSTICS v_reg = ROW_COUNT;

    UPDATE public.compras_especiales
       SET pagado     = false,
           fecha_pago = NULL,
           pago_lote  = NULL,
           pagado_por = NULL,
           pagado_en  = NULL
     WHERE pago_lote = p_lote;
    GET DIAGNOSTICS v_esp = ROW_COUNT;

    IF v_reg + v_esp = 0 THEN
        RAISE EXCEPTION 'Ese pago ya no existe: puede que alguien lo haya revertido antes';
    END IF;

    RETURN v_reg + v_esp;
END;
$$;

COMMIT;
