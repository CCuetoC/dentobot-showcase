-- Completa el catálogo privado de dentistas existentes.
-- Solo clona la plantilla oficial activa; es idempotente y no altera históricos.

DO $$
DECLARE
  dentista RECORD;
BEGIN
  FOR dentista IN SELECT id FROM public.dentistas LOOP
    PERFORM public.clonar_catalogo_para_dentista(dentista.id);
  END LOOP;
END;
$$;
