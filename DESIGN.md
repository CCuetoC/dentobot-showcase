# DentoBot — Design System

## Propósito

Este documento define la identidad visual compartida de la Mini App y de los
documentos que genera DentoBot. Sirve como referencia para mantener coherencia
entre pantallas, temas, estados y PDF sin modificar la lógica de negocio.

## Principios

- Una identidad de marca, adaptada al medio; no una paleta independiente por
  pantalla.
- El color de marca se usa como acento, no como relleno general de la interfaz.
- Fondos, superficies, texto y bordes son neutros y consistentes.
- Los colores semánticos se reservan para éxito, advertencia y error.
- Todo estado interactivo debe ser visible y accesible.
- Telegram proporciona el contexto claro/oscuro y la integración con su shell;
  DentoBot mantiene el control de los colores internos para conservar su
  identidad azul y evitar mezclas accidentales con verdes o turquesas externos.

## Paleta de marca

| Rol | Hex | Uso |
| --- | --- | --- |
| Marca principal | `#176DA3` | Botones, enlaces, precios y totales |
| Marca presionada | `#0F4F78` | Estado active/pressed |
| Cian luminoso | `#5FC7DF` | Acentos puntuales sobre tema oscuro |
| Fondo suave de marca | `#E5F3FA` / `#1D3C51` | Selecciones y superficies sutiles |

La identidad de la Mini App se basa en el lenguaje del logo: azul profundo,
azul clínico y cian luminoso. No usa teal, verde ni turquesa verdoso como
colores estructurales. El cian se reserva para acentos y nunca sustituye al
color principal en textos largos.

## Tema claro

| Rol | Hex |
| --- | --- |
| Fondo | `#F5F8FC` |
| Superficie | `#FFFFFF` |
| Campo | `#F8FBFF` |
| Texto principal | `#163B5C` |
| Texto secundario | `#526D86` |
| Borde | `#D5E2ED` |

## Tema oscuro

| Rol | Hex |
| --- | --- |
| Fondo | `#101C2B` |
| Superficie | `#17283A` |
| Campo | `#122235` |
| Texto principal | `#F2F7FB` |
| Texto secundario | `#A9BECE` |
| Borde | `#30495F` |

## Estados

| Estado | Claro | Oscuro | Regla |
| --- | --- | --- | --- |
| Éxito (fondo/badge) | `#1F8A5B` | `#1F8A5B` | Confirmaciones y resultados positivos |
| Éxito (texto oscuro) | `#1F8A5B` | `#34D399` | Texto de éxito sobre superficie oscura; evitar el verde oscuro por bajo contraste |
| Advertencia | `#A66A00` | `#F5D47B` | Avisos que requieren atención |
| Error | `#B42318` | `#F28B82` | Errores accionables |
| Disabled fondo | `#CBD5D1` | `#263642` | Controles no disponibles |
| Disabled texto | `#60736E` | `#AAB6BD` | Texto de controles disabled |

## Interacción y accesibilidad

- Los controles táctiles mantienen un mínimo de 44 × 44 px.
- La navegación inferior usa `padding-bottom: max(16px, env(safe-area-inset-bottom))` para separar sus controles de la zona segura del dispositivo.
- El foco visible usa el color de marca o el enlace de Telegram, nunca solo un
  tono casi imperceptible sobre blanco.
- `hover` y `active` deben diferenciarse sin depender únicamente del color.
- Los botones deshabilitados no deben parecer acciones disponibles.
- Telegram solo selecciona el modo claro u oscuro mediante
  `Telegram.WebApp.colorScheme`. Los tokens internos de superficie, acción,
  enlace, foco y estados pertenecen a DentoBot y no se sustituyen por
  `--tg-theme-*`.

## Escala y composición

- La tipografía usa una escala compacta y legible, con encabezados de máximo
  contraste y cuerpo de texto cómodo en móvil.
- Las tarjetas comparten radio y padding para que catálogo, reportes, perfil y
  pases se perciban como un mismo producto.
- Los controles principales mantienen una altura de 48 px; el mínimo táctil de
  accesibilidad continúa siendo 44 × 44 px para controles secundarios.
- El espaciado entre secciones sigue un ritmo constante y la navegación inferior
  conserva el espacio seguro del dispositivo.
- Estos valores son de composición y pueden afinarse sin alterar la paleta ni
  los contratos funcionales.

### Tokens de componentes

Los tamaños de interfaz se definen aquí antes de aplicarse al CSS. Ninguna
vista debe inventar alturas o paddings propios para un componente existente.

| Token | Valor | Uso |
| --- | ---: | --- |
| Control secundario | `44px` | Editar, cancelar, filtros y controles auxiliares |
| Control principal | `48px` | Guardar, pagar y acciones primarias |
| Campo de formulario | `48px` | Inputs, selects y selector de archivo |
| Título de aplicación | `clamp(32px, 5vw, 42px)` | “Mi panel” |
| Título de sección | `28px` | Catálogo, Cotizaciones, Reportes, Perfil y Pases |
| Título de tarjeta | `18px` | Estados vacíos y tarjetas generales |
| Texto de cuerpo | `15px` | Descripciones y textos secundarios |
| Texto de control | `13px` | Botones y navegación |
| Etiqueta/caption | `12px` / `11px` | Formularios, estados y detalles auxiliares |
| Precio de catálogo | `15px` / `700` | Precio junto al nombre del servicio |
| Dato destacado de reporte | `18px` / `800` | Valores numéricos de métricas y demanda |
| Subtítulo de reporte | `15px` / `700` | Títulos como “Tratamientos más solicitados” |
| Dato secundario de demanda | `13px` / `600` | Conteo de solicitudes, alineado verticalmente |
| Título móvil de Telegram | `20px` | Título compacto dentro del WebView |
| Dato de métrica móvil | `17px` / `700` | Ajuste de densidad en pantallas pequeñas |
| Título de pase | `19px` | Nombre del pase prepago |
| Monto de pago | `20px` / `800` | Precio destacado del checkout |
| Control de archivo | `14px` | Excepción del botón nativo del navegador |
| Padding de tarjeta de reporte | `14px` | Métricas, comparación y demanda |
| Fila de demanda | `8px` vertical | Tratamientos más solicitados |
| Tarjeta de pase | `130px` | Las cuatro tarjetas comparten esta altura mínima visual |
| Separación de control sticky | `12px` | Separación respecto del campo anterior y navegación inferior |

Las tarjetas de pases deben mantener la misma altura, pero no deben reservar
espacio excesivo: el contenido más largo determina el mínimo seguro y la
altura se aplica de forma uniforme al grupo. El estado “Más elegido” es una
insignia; nunca debe parecer el estado seleccionado.

Los botones principales y secundarios pueden compartir la misma familia
visual, pero no la misma semántica de tamaño: los principales usan `48px` y
los secundarios `44px`. Los campos usan `48px` para evitar zoom involuntario
en iOS y mantener una lectura cómoda.

Las tarjetas usan variantes documentadas, no tamaños arbitrarios por pestaña:

- `standard`: padding de `18px` para contenido general.
- `report`: padding de `14px` para métricas, comparación y demanda.
- `form`: padding de `20px` para formularios largos.
- `payment`: padding de `22px` para el contexto de selección de pases.

Estas variantes comparten borde, radio y sombra; solo cambian el espacio
interior necesario para la densidad y el tipo de contenido.

## PDF y cotizaciones

El PDF comparte la identidad de marca, pero no copia el tema oscuro de la Mini
App. Debe permanecer imprimible:

- Fondo blanco.
- Texto principal oscuro.
- `#176DA3` para títulos, totales y acentos.
- `#E5F3FA` solo para fondos suaves o separadores destacados.
- Estados semánticos únicamente cuando sean necesarios.

## Fuera de este sistema

- No usar un color diferente para cada sección.
- No prometer medios de pago mediante colores o badges que Mercado Pago no
  controle.
- No aplicar directamente una paleta elegida por un usuario a todos los
  fondos, textos y componentes.
- No modificar este sistema para resolver un único dispositivo o captura.

### Separación entre Mini App y PDF

- La Mini App usa una identidad azul fija y solo cambia entre modo claro y
  oscuro según `Telegram.WebApp.colorScheme`.
- `paleta_color` es una preferencia histórica de la cotización PDF; no cambia
  fondos, botones, textos ni componentes de la Mini App.
- Los avisos oscuros usan texto azul profundo sobre el cian luminoso para
  conservar contraste accesible.
- La reserva móvil se calcula con el token de navegación inferior y el área
  segura, no con un número mágico aislado.

### Estados de interacción y selección

- `:focus-visible` representa navegación por teclado; la interacción por
  puntero no debe dejar un marco persistente.
- El estado seleccionado de tabs, pases y paletas es distinto del foco: usa
  sus indicadores internos y no una sombra externa rectangular.
- El selector de archivo debe iluminar únicamente su botón visible; el input,
  la fila y la tarjeta no reciben realce de foco.
- Los estilos existentes deben consolidarse antes de añadir overrides; no se
  permiten parches CSS append-only que creen otra definición efectiva del
  mismo componente.

## Validación antes de integrar

Cada cambio visual debe revisarse en Mini App móvil y escritorio, con tema claro
y oscuro. Debe comprobarse contraste, foco, estados disabled/active, lectura de
textos largos y ausencia de solapamientos con la navegación inferior.

### Navegación y datos frescos

- Al cambiar de sección, la Mini App devuelve el scroll al inicio de la nueva
  vista para que cada pantalla tenga un punto de entrada predecible.
- Reportes se recargan al entrar cuando corresponde al rango seleccionado; una
  respuesta fallida no se considera un resultado válido en caché y permite
  reintentar sin recargar toda la Mini App.
- Estos comportamientos no deben alterar filtros, contratos backend ni el
  aislamiento por tenant.

## Capacidades implementadas en la Mini App

- La navegación usa “Pases” de forma consistente en escritorio y móvil.
- Los pases y las paletas se comportan como grupos de selección accesibles, con
  una sola opción activa y navegación mediante flechas, `Home` y `End`.
- Las listas dinámicas mantienen `aria-busy` durante las cargas y anuncian su
  conteo en una región independiente; no se anuncia todo el DOM de la lista en
  cada pulsación del buscador.
- Las cotizaciones emitidas y descartadas usan estados visuales semánticos; los
  errores de configuración de pago no se presentan como confirmaciones.
- El `theme-color` del navegador sigue el tema del sistema cuando Telegram no
  entrega uno propio; el tema de Telegram conserva prioridad.
- La navegación con teclado dispone de un enlace para saltar directamente al
  contenido principal y el preview del logo declara sus dimensiones.

### Cotización PDF individual — contrato visual vigente

- El encabezado muestra `Dirección:` primero y `Celular:` debajo, ambos con
  etiquetas explícitas. El teléfono se presenta como número local peruano, sin
  `+51`; el valor guardado no se modifica. El área del logo es amplia y la
  imagen conserva su proporción original, sea cuadrada o rectangular.
- Doctor(a) y Paciente permanecen visibles y separados del encabezado.
- Subtotal, descuento y total usan texto negro y el mismo tamaño tipográfico;
  el total se distingue con negrita y separación, no con rojo o verde.
- Los importes se alinean a la derecha mediante el ancho real de la fuente.
- Los nombres largos se envuelven, las tablas continúan en páginas nuevas y el
  encabezado de tabla se repite cuando corresponde.
- Las observaciones clínicas ya no se capturan ni se muestran en nuevas
  cotizaciones. Las columnas históricas se conservan sin borrado destructivo.

#### Diseño activo: Editorial Premium · Aire

- La cotización individual usa una composición A4 de baja densidad visual,
  con una escala vertical base de 4 pt y secciones explícitas para identidad,
  Doctor/Paciente, tabla, resumen financiero y pie de página.
- La banda de marca, el encabezado de tabla y la línea de apertura del resumen
  usan la paleta `paleta_color` del dentista. El texto del documento permanece
  neutral y el resumen financiero permanece completamente negro.
- Las cuatro paletas configurables son `verde-esmeralda`,
  `azul-profesional`, `azul-marino` y `terracota`. La paleta solo afecta el PDF;
  no altera la Mini App ni el tema de Telegram.
- El logo se escala proporcionalmente dentro de un área amplia; el diseño no
  asume que el archivo sea cuadrado y no lo deforma.
- La implementación activa conserva el logo personalizado, embebe Inter
  Regular/Semibold con `subset: true`, repite encabezados de tabla en
  continuaciones y mantiene la paginación y el cálculo financiero existentes.
- El subsetting reduce el peso del PDF sin depender de fuentes instaladas en el
  dispositivo. El cambio está en `origin/main` desde `f119692` y quedó
  desplegado en `telegram-bot`, con smoke test de Telegram → cotización → PDF
  aprobado el 11/09/2026.
