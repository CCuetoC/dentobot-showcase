-- Fase 5b: registrar únicamente abreviaciones históricas no ambiguas.
--
-- La auditoría de 186 cotizaciones mostró que "Profilaxis" y "Resina
-- Simple" son las únicas formas abreviadas que resolvían de manera única
-- contra el catálogo activo. Las formas "Corona", "Exodoncia",
-- "Endodoncia", "Blanqueamiento" y "Resina Compuesta" se conservan fuera
-- de esta carga porque corresponden a varias prestaciones.
--
-- La selección se hace por código canónico, no por UUID, para no acoplar la
-- migración a IDs generados. Solo se crean aliases para copias privadas del
-- catálogo; la plantilla global (dentista_id IS NULL) no recibe aliases.

WITH aliases_iniciales(alias, alias_normalizado, codigo) AS (
  VALUES
    ('Profilaxis', 'profilaxis', 'OFICIAL_D1110_PROFILAXIS_DENTAL_COMPLETA'),
    ('Resina Simple', 'resina simple', 'OFICIAL_D2391_RESINA_SIMPLE_1_SUPERFICIE')
)
INSERT INTO public.catalogo_servicios_aliases (
  dentista_id,
  servicio_id,
  alias,
  alias_normalizado,
  activo
)
SELECT
  c.dentista_id,
  c.id,
  a.alias,
  a.alias_normalizado,
  true
FROM public.catalogo_servicios c
JOIN aliases_iniciales a ON a.codigo = c.codigo
WHERE c.dentista_id IS NOT NULL
  AND c.activo = true
ON CONFLICT (dentista_id, alias_normalizado) DO NOTHING;

COMMENT ON TABLE public.catalogo_servicios_aliases IS
  'Aliases explícitos por tenant. La carga inicial solo incluye abreviaciones históricas no ambiguas; las formas ambiguas deben solicitar aclaración.';
