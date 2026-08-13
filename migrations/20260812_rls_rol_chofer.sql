-- Da acceso RLS al rol 'chofer' en los catálogos de sus módulos.
--
-- Complemento de 20260812_rol_chofer.sql: ese script creó el rol, este lo deja
-- leer y escribir. Sin esto el chofer ve los módulos pero vienen vacíos, porque
-- RLS filtra las filas en silencio (en lecturas no lanza error).
--
-- Alcance: solo `clientes`, `choferes` y `placas`. Sus policies `*_access`
-- exigen obtener_rol() = 'admin'/'operario', así que excluyen al chofer.
--   - `transporte_interno` NO se toca: sus 4 policies ya permiten cualquier
--     usuario authenticated, sin condición de rol.
--   - `configuracion` NO se toca: ya permite lectura y escritura a authenticated.
--
-- Es ADITIVO: las policies permissive se combinan con OR, así que esto solo
-- AGREGA permisos para chofer y no altera nada de admin ni operario.

BEGIN;

-- Reutiliza el helper que ya usan las policies existentes en lugar de duplicarlo.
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
    RAISE EXCEPTION 'No existe public.obtener_rol(); las policies de este script dependen de ella';
  END IF;
END $$;

-- Catálogos que el chofer administra y que el formulario de Transporte Interno
-- necesita para poblar sus selects (chofer interno, placa, cliente).
DO $$
DECLARE
  v_tabla text;
BEGIN
  FOREACH v_tabla IN ARRAY ARRAY['clientes', 'choferes', 'placas']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tabla || '_access_chofer', v_tabla);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated '
      'USING (public.obtener_rol() = %L) WITH CHECK (public.obtener_rol() = %L)',
      v_tabla || '_access_chofer', v_tabla, 'chofer', 'chofer'
    );
    RAISE NOTICE 'Policy %_access_chofer creada en public.%', v_tabla, v_tabla;
  END LOOP;
END $$;

COMMIT;
