-- Agrega el rol 'chofer' a perfiles.rol y lo asigna a juanpalose1306@gmail.com.
--
-- Acceso del rol chofer: Clientes, Choferes, Placas y Transporte Interno.
-- La matriz completa vive en lib/permissions.ts (MODULE_ROLES).
--
-- NOTA: la Parte 1 va sin BEGIN/COMMIT a propósito. Si perfiles.rol resultara ser
-- un ENUM, `ALTER TYPE ... ADD VALUE` debe confirmarse antes de poder usar el
-- valor nuevo en el UPDATE de la Parte 2.

-- ============================================================
-- Parte 1: permitir 'chofer' como valor de perfiles.rol
-- ============================================================
DO $$
DECLARE
  v_udt     text;
  v_schema  text;
  v_con     record;
  v_dropped boolean := false;
BEGIN
  SELECT c.udt_name, c.udt_schema
    INTO v_udt, v_schema
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name   = 'perfiles'
    AND c.column_name  = 'rol';

  IF v_udt IS NULL THEN
    RAISE EXCEPTION 'No existe la columna public.perfiles.rol';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = v_udt
      AND n.nspname = v_schema
      AND t.typtype = 'e'
  ) THEN
    -- Caso ENUM: agregar la etiqueta si falta
    IF NOT EXISTS (
      SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE t.typname = v_udt
        AND n.nspname = v_schema
        AND e.enumlabel = 'chofer'
    ) THEN
      EXECUTE format('ALTER TYPE %I.%I ADD VALUE %L', v_schema, v_udt, 'chofer');
      RAISE NOTICE 'Etiqueta chofer agregada al enum %.%', v_schema, v_udt;
    ELSE
      RAISE NOTICE 'El enum %.% ya tenía la etiqueta chofer', v_schema, v_udt;
    END IF;

  ELSE
    -- Caso texto: recrear el CHECK para que incluya 'chofer'
    FOR v_con IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname = 'public'
        AND rel.relname = 'perfiles'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) ILIKE '%rol%'
    LOOP
      EXECUTE format('ALTER TABLE public.perfiles DROP CONSTRAINT %I', v_con.conname);
      v_dropped := true;
      RAISE NOTICE 'CHECK % eliminado', v_con.conname;
    END LOOP;

    -- Solo se agrega si las filas actuales caben en el dominio nuevo
    IF EXISTS (
      SELECT 1 FROM public.perfiles
      WHERE rol IS NOT NULL AND rol NOT IN ('admin', 'operario', 'chofer')
    ) THEN
      RAISE NOTICE 'Hay perfiles con roles fuera de (admin, operario, chofer); no se agrega el CHECK';
    ELSE
      ALTER TABLE public.perfiles
        ADD CONSTRAINT perfiles_rol_check
        CHECK (rol IN ('admin', 'operario', 'chofer'));
      RAISE NOTICE 'CHECK perfiles_rol_check creado (recreado: %)', v_dropped;
    END IF;
  END IF;
END $$;

-- ============================================================
-- Parte 2: asignar el rol chofer al usuario
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower('juanpalose1306@gmail.com')
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No existe el usuario juanpalose1306@gmail.com en auth.users';
  END IF;

  IF EXISTS (SELECT 1 FROM public.perfiles WHERE id = v_user_id) THEN
    UPDATE public.perfiles SET rol = 'chofer' WHERE id = v_user_id;
    RAISE NOTICE 'Perfil actualizado a chofer (%)', v_user_id;
  ELSE
    INSERT INTO public.perfiles (id, rol) VALUES (v_user_id, 'chofer');
    RAISE NOTICE 'Perfil creado con rol chofer (%)', v_user_id;
  END IF;
END $$;

COMMIT;
