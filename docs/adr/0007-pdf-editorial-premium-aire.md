# 0007. PDF Editorial Premium · Aire con fuentes subsetted
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

La cotización individual debe verse profesional en pantalla e impresión,
conservar la identidad de la clínica y mantener el cálculo determinista. Un PDF
que dependa de fuentes instaladas en el dispositivo puede cambiar de apariencia
entre Android, iOS y escritorio; convertir cada página en una imagen elevaría el
tamaño y perdería propiedades de texto.

La solución debía ejecutarse en Supabase Edge Functions, con aproximadamente
150 MB de memoria disponible y sin Chromium, Puppeteer ni binarios nativos
pesados. El presupuesto de transferencia y almacenamiento del MVP era acotado,
por lo que la fuente tenía que conservarse como texto embebido y reducirse con
subsetting en lugar de convertir las páginas a imágenes o mantener un servicio
de renderizado separado.

Se evaluó usar fuentes del sistema, mantener una tipografía ligera sin embeber,
generar imágenes rasterizadas o embebir Inter con subsetting mediante el motor
`pdf-lib`. Se eligió la última alternativa para equilibrar consistencia visual,
legibilidad y tamaño.

## Decisión

El PDF individual usa formato A4, el diseño Editorial Premium · Aire, paleta
configurable y tipografía Inter embebida con subsetting. El documento conserva
texto, precios y cálculos como contenido PDF; no se convierte en una imagen.

## Consecuencias

- La apariencia tipográfica es consistente aunque el receptor no tenga Inter.
- El subsetting limita el aumento de tamaño frente a embebir la fuente completa.
- El archivo sigue siendo más grande que uno que dependiera de fuentes del
  sistema y requiere medir transferencia, almacenamiento y retención.
- La generación continúa dentro de `pdf-lib`, sin Chromium ni Puppeteer.
- El diseño debe validarse en pantalla e impresión, pero no depende del sistema
  operativo del receptor.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el tamaño p95 de los PDFs supera 750 KB durante 100 documentos
consecutivos, o si el p95 de generación supera 5 segundos o 120 MB de memoria
en la Edge Function; esas señales indicarían que el diseño o el motor ya no
cumplen las restricciones operativas.
