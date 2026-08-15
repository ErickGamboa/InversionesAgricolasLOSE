-- Catálogo de tipo de cambio USD -> CRC.
--
-- Por qué existe: el sistema mezcla monedas y hoy no hay forma de convertirlas.
--   - `ventas_plantas` se maneja en dólares y no tiene bandera de moneda.
--   - `compras_regulares` tiene `pago_dolares` por registro.
--   - El resto de tablas (especiales, transporte, planillas) están en colones.
-- Sin un tipo de cambio con fecha, cualquier gráfico que sume ingresos contra
-- egresos en una sola línea da un número equivocado.
--
-- Una fila por día. `fecha` es la llave primaria: eso impide duplicados por
-- construcción, sin necesidad de lógica extra en la aplicación.
--
-- Los valores se guardan como colones por dólar, igual que los publica el BCCR:
--   compra = tipo de cambio de compra   (el banco compra dólares)
--   venta  = tipo de cambio de venta    (el banco vende dólares)
-- Para valorar un ingreso en dólares se usa `compra`; para valorar una compra
-- pagada en dólares se usa `venta`. El helper de abajo devuelve `venta` por
-- defecto porque es el caso más común en este sistema.
--
-- No hay tipo de cambio los fines de semana ni los feriados, así que la
-- consulta directa por fecha exacta devolvería NULL para muchos registros. Por
-- eso toda lectura debe pasar por `public.tipo_cambio_en()`, que arrastra el
-- último valor publicado antes o en esa fecha.

BEGIN;

CREATE TABLE IF NOT EXISTS public.tipos_cambio (
    fecha date PRIMARY KEY,
    compra numeric(12, 4) NOT NULL CHECK (compra > 0),
    venta numeric(12, 4) NOT NULL CHECK (venta > 0),
    -- De dónde salió el dato: 'BCCR' si se importó, 'manual' si lo digitó alguien.
    fuente text NOT NULL DEFAULT 'manual',
    creado_por uuid DEFAULT auth.uid(),
    creado_en timestamptz NOT NULL DEFAULT now(),
    actualizado_en timestamptz NOT NULL DEFAULT now(),
    -- El de venta nunca es menor que el de compra; si lo fuera, se digitaron
    -- las columnas invertidas.
    CONSTRAINT tipos_cambio_venta_mayor_compra CHECK (venta >= compra)
);

COMMENT ON TABLE public.tipos_cambio IS
    'Tipo de cambio USD->CRC por día. Una fila por fecha. Leer siempre con public.tipo_cambio_en().';
COMMENT ON COLUMN public.tipos_cambio.compra IS 'Colones por dólar, tipo de cambio de compra. Usar para valorar ingresos en dólares.';
COMMENT ON COLUMN public.tipos_cambio.venta IS 'Colones por dólar, tipo de cambio de venta. Usar para valorar egresos pagados en dólares.';

-- Devuelve el tipo de cambio a usar para `p_fecha`, con el registro más cercano
-- disponible:
--
--   1. El último publicado en o antes de esa fecha. Es el caso normal y cubre
--      fines de semana, feriados y días con la carga atrasada.
--   2. Si no hay ninguno anterior — la fecha es previa al primer registro
--      cargado — usa el más antiguo que exista.
--
-- El punto 2 es una decisión consciente del negocio: sin histórico del BCCR, un
-- mes de hace un año se valora al tipo de cambio de hoy. La cifra queda
-- aproximada, pero el gráfico existe y la tendencia se lee. La alternativa era
-- devolver NULL y dejar en blanco todos los meses anteriores a la instalación.
--
-- Si más adelante se carga el histórico real, esta misma función empieza a usar
-- el valor correcto de cada fecha sin tocar una línea de código.
--
-- Solo devuelve NULL cuando la tabla está completamente vacía.
CREATE OR REPLACE FUNCTION public.tipo_cambio_en(
    p_fecha date,
    p_tipo text DEFAULT 'venta'
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
    SELECT CASE WHEN p_tipo = 'compra' THEN tc.compra ELSE tc.venta END
    FROM public.tipos_cambio tc
    ORDER BY
        -- Los publicados en o antes de p_fecha van primero...
        (tc.fecha <= p_fecha) DESC,
        -- ...y dentro de cada grupo, el más cercano a p_fecha.
        CASE WHEN tc.fecha <= p_fecha
             THEN p_fecha - tc.fecha
             ELSE tc.fecha - p_fecha END
    LIMIT 1
$$;

COMMENT ON FUNCTION public.tipo_cambio_en(date, text) IS
    'Tipo de cambio vigente en una fecha, arrastrando el último valor publicado. p_tipo: ''venta'' (default) o ''compra''.';

ALTER TABLE public.tipos_cambio ENABLE ROW LEVEL SECURITY;

-- Lectura para cualquier usuario autenticado: los montos convertidos se
-- muestran en varios módulos, no solo en análisis.
DROP POLICY IF EXISTS tipos_cambio_lectura ON public.tipos_cambio;
CREATE POLICY tipos_cambio_lectura ON public.tipos_cambio
    FOR SELECT
    TO authenticated
    USING (true);

-- Escritura solo para admin. Se usa el mismo helper que las policies de
-- `clientes`, `choferes` y `placas` en lugar de duplicar la consulta a perfiles.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'obtener_rol'
          AND p.pronargs = 0
    ) THEN
        RAISE EXCEPTION 'No existe public.obtener_rol(); la policy de escritura de tipos_cambio depende de ella';
    END IF;
END $$;

DROP POLICY IF EXISTS tipos_cambio_escritura_admin ON public.tipos_cambio;
CREATE POLICY tipos_cambio_escritura_admin ON public.tipos_cambio
    FOR ALL
    TO authenticated
    USING (public.obtener_rol() = 'admin')
    WITH CHECK (public.obtener_rol() = 'admin');

COMMIT;
