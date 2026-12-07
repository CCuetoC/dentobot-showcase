CREATE INDEX IF NOT EXISTS idx_cotizaciones_dentista_fecha_creacion
  ON public.cotizaciones_tracker (dentista_id, fecha_creacion);
