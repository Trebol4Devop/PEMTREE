# Cambios en Base de Datos (Supabase) — Algoritmo de Horarios Óptimos

Este documento detalla los cambios necesarios en PostgreSQL/Supabase para soportar la arquitectura definida en [arquitectura-horarios-optimos.md](./arquitectura-horarios-optimos.md), en particular la **independencia de reputación entre `MAGISTRAL` y `LABORATORIO`/`PRACTICA`** (y demás tipos de sección).

---

## 1. Resumen de Impacto

| Área | Acción | Obligatorio |
| :--- | :--- | :--- |
| `public.seccion_reviews` | Agregar columna `tipo_seccion`, restricción `CHECK`, actualizar `UNIQUE` e índice | **Sí** |
| `public.seccion_reputation` | Recrear vista (`security_invoker = true`) agrupando por `(curso_codigo, tipo_seccion, seccion)` | **Sí** |
| Políticas RLS de `seccion_reviews` | Sin cambios estructurales (verificar permisos `SELECT` en la vista recreada) | **Verificar** |
| Preferencias de usuario (`contextoUsuario`) | Mantener en `localStorage` (sin tabla nueva; evita almacenar datos personales como carné) | No requiere BD |
| `public.schedule_policies` | Tabla opcional para gestionar políticas de traslapes por carrera/ciclo sin redesplegar | **Opcional (Fase futura)** |

---

## 2. Migración Obligatoria: Reputación Independiente por `tipo_seccion`

### Motivación
Actualmente `seccion_reviews` y `seccion_reputation` identifican votos únicamente por `(curso_codigo, seccion)`. En FIUSAC una `MAGISTRAL` y su `LABORATORIO` o `PRACTICA` pueden compartir letra de sección pero tener distinto catedrático o auxiliar/tutor, por lo que sus calificaciones deben ser independientes.

Los registros ya existentes en `seccion_reviews` se preservan automáticamente asignándoles `tipo_seccion = 'MAGISTRAL'` mediante el valor `DEFAULT`.

### Script SQL de Migración

```sql
BEGIN;

-- 1. Agregar columna tipo_seccion con default 'MAGISTRAL' para retrocompatibilidad
ALTER TABLE public.seccion_reviews
  ADD COLUMN IF NOT EXISTS tipo_seccion text NOT NULL DEFAULT 'MAGISTRAL';

-- 2. Restringir valores válidos a los tipos de sección del catálogo v4
ALTER TABLE public.seccion_reviews
  DROP CONSTRAINT IF EXISTS seccion_reviews_tipo_seccion_check;

ALTER TABLE public.seccion_reviews
  ADD CONSTRAINT seccion_reviews_tipo_seccion_check
  CHECK (tipo_seccion IN (
    'MAGISTRAL',
    'LABORATORIO',
    'PRACTICA',
    'DIBUJO',
    'TRABAJO_DIRIGIDO'
  ));

-- 3. Eliminar la restricción UNIQUE anterior sobre (curso_codigo, seccion, user_id)
--    sin depender del nombre autogenerado en Postgres
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT c.conname INTO v_constraint_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.seccion_reviews'::regclass
    AND c.contype = 'u'
    AND (
      SELECT array_agg(a.attname::text ORDER BY a.attname)
      FROM unnest(c.conkey) AS k(attnum)
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid AND a.attnum = k.attnum
    ) = ARRAY['curso_codigo', 'seccion', 'user_id'];

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.seccion_reviews DROP CONSTRAINT %I',
      v_constraint_name
    );
  END IF;
END $$;

-- 4. Crear nueva restricción UNIQUE incluyendo tipo_seccion
ALTER TABLE public.seccion_reviews
  DROP CONSTRAINT IF EXISTS seccion_reviews_curso_tipo_seccion_user_key;

ALTER TABLE public.seccion_reviews
  ADD CONSTRAINT seccion_reviews_curso_tipo_seccion_user_key
  UNIQUE (curso_codigo, tipo_seccion, seccion, user_id);

-- 5. Índice compuesto para acelerar la vista agregada seccion_reputation
CREATE INDEX IF NOT EXISTS idx_seccion_reviews_curso_tipo_seccion
  ON public.seccion_reviews (curso_codigo, tipo_seccion, seccion);

-- 6. Recrear la vista seccion_reputation manteniendo security_invoker = true
DROP VIEW IF EXISTS public.seccion_reputation;

CREATE VIEW public.seccion_reputation
WITH (security_invoker = true) AS
SELECT
  curso_codigo,
  tipo_seccion,
  seccion,
  COUNT(*)::integer AS total,
  COUNT(*) FILTER (WHERE recomienda)::integer AS recomendados,
  ROUND(
    (COUNT(*) FILTER (WHERE recomienda)::numeric / NULLIF(COUNT(*), 0)) * 100
  )::integer AS pct_recomienda
FROM public.seccion_reviews
GROUP BY curso_codigo, tipo_seccion, seccion;

-- 7. Restaurar permisos de lectura pública sobre la vista recreada
GRANT SELECT ON public.seccion_reputation TO anon, authenticated;

COMMIT;
```

### Verificación post-migración

```sql
-- Confirmar columnas y constraints
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'seccion_reviews'
ORDER BY ordinal_position;

-- Confirmar que la vista tiene security_invoker y agrupa por tipo_seccion
SELECT curso_codigo, tipo_seccion, seccion, total, recomendados, pct_recomienda
FROM public.seccion_reputation
LIMIT 10;
```

---

## 3. Cambios Requeridos en el Cliente (`pemtree-react/`)

Una vez aplicada la migración anterior, actualizar las consultas en `pemtree-react/src/modules/data/catalogo.js` (y los componentes que llamen a `recomendarSeccion` / `getReputacionSeccion`, como `DocenteReviews.jsx`):

1. **Clave en memoria (`claveSeccion`):**
   - Cambiar de `` `${c}|${s}` `` a `` `${c}|${t}|${s}` `` (normalizando `t = String(tipoSeccion || 'MAGISTRAL').trim().toUpperCase()`).
2. **`cargarReputacion()`:**
   - En `seccion_reputation`: seleccionar `'curso_codigo, tipo_seccion, seccion, total, recomendados, pct_recomienda'`.
   - En `seccion_reviews` (voto propio): seleccionar `'curso_codigo, tipo_seccion, seccion, recomienda'`.
3. **`recomendarSeccion(cursoCodigo, seccion, recomienda, tipoSeccion = 'MAGISTRAL')`:**
   - Enviar `tipo_seccion` en el payload del `upsert` y actualizar `onConflict`:
     ```js
     .upsert(
       {
         curso_codigo: c,
         tipo_seccion: t,
         seccion: s,
         user_id: user.id,
         recomienda: !!recomienda,
       },
       { onConflict: 'curso_codigo,tipo_seccion,seccion,user_id' }
     )
     ```

---

## 4. Cambio Opcional (Fase Futura): Políticas de Traslapes en BD

En una primera versión, las `SchedulePolicy` pueden mantenerse versionadas en código (`src/modules/schedule/policies/`). Si más adelante se requiere ajustar reglas por carrera o por cambios institucionales **sin redesplegar el frontend**, se puede agregar la siguiente tabla de solo lectura pública:

```sql
CREATE TABLE IF NOT EXISTS public.schedule_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_key text NOT NULL,              -- ej. 'fiusac-default', 'carrera:ciencias_y_sistemas'
  carrera_id text,                       -- NULL = aplica a todas las carreras (base institucional)
  tipo_periodo text,                     -- NULL = todos, o 'semestre-impar' | 'semestre-par' | 'vacaciones-impar' | 'vacaciones-par'
  vigente_desde_ciclo text,              -- ej. 'ciclo-2026-2' (NULL = siempre vigente)
  version text NOT NULL,                 -- ej. '2026.1'
  config jsonb NOT NULL,                 -- objeto SchedulePolicyConfig
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_key, version)
);

ALTER TABLE public.schedule_policies ENABLE ROW LEVEL SECURITY;

-- Lectura pública para políticas activas
CREATE POLICY "schedule_policies_select_public"
  ON public.schedule_policies
  FOR SELECT
  TO anon, authenticated
  USING (activo = true);

-- Escritura restringida solo a administradores (usando la función existente del proyecto)
CREATE POLICY "schedule_policies_admin_write"
  ON public.schedule_policies
  FOR ALL
  TO authenticated
  USING (public.is_pemtree_admin())
  WITH CHECK (public.is_pemtree_admin());
```

> **Degradación elegante:** Si Supabase no está configurado (`supabase === null`) o falla la red, `PolicyRegistry` cae automáticamente a la política por defecto embebida en el cliente.

---

## 5. Plan de Rollback (Migración Obligatoria)

> **Advertencia:** Solo ejecutar si aún no existen votos duplicados para el mismo `(curso_codigo, seccion, user_id)` con distinto `tipo_seccion`; de lo contrario, primero deben depurarse los registros con `tipo_seccion <> 'MAGISTRAL'`.

```sql
BEGIN;

DROP VIEW IF EXISTS public.seccion_reputation;

ALTER TABLE public.seccion_reviews
  DROP CONSTRAINT IF EXISTS seccion_reviews_curso_tipo_seccion_user_key;

ALTER TABLE public.seccion_reviews
  DROP CONSTRAINT IF EXISTS seccion_reviews_tipo_seccion_check;

DROP INDEX IF EXISTS public.idx_seccion_reviews_curso_tipo_seccion;

ALTER TABLE public.seccion_reviews
  DROP COLUMN IF EXISTS tipo_seccion;

ALTER TABLE public.seccion_reviews
  ADD CONSTRAINT seccion_reviews_curso_codigo_seccion_user_id_key
  UNIQUE (curso_codigo, seccion, user_id);

CREATE VIEW public.seccion_reputation
WITH (security_invoker = true) AS
SELECT
  curso_codigo,
  seccion,
  COUNT(*)::integer AS total,
  COUNT(*) FILTER (WHERE recomienda)::integer AS recomendados,
  ROUND(
    (COUNT(*) FILTER (WHERE recomienda)::numeric / NULLIF(COUNT(*), 0)) * 100
  )::integer AS pct_recomienda
FROM public.seccion_reviews
GROUP BY curso_codigo, seccion;

GRANT SELECT ON public.seccion_reputation TO anon, authenticated;

COMMIT;
```
