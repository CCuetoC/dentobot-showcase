-- Asignación inicial explícita de las dos cuentas de prueba actuales.
-- Los IDs son identificadores de Telegram proporcionados por el producto,
-- no IDs internos generados por la base de datos.

UPDATE public.dentistas
SET rol_acceso = CASE
  WHEN id_telegram = 100000001 THEN 'admin'
  ELSE 'dentist'
END
WHERE id_telegram IN (100000001, 100000002);

UPDATE public.suscripciones AS s
SET estado = 'exenta',
    motivo_exencion = 'usuario_fundador',
    fecha_fin = NULL
FROM public.dentistas AS d
WHERE s.dentista_id = d.id
  AND d.id_telegram IN (100000001, 100000002);
