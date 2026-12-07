# DentoBot · Panel administrativo

Aplicación web estática separada de la Mini App de los dentistas. La primera
versión es de solo lectura: autentica al administrador con Google mediante
Supabase Auth y consulta una Edge Function que devuelve métricas agregadas.

La aplicación se publica como proyecto Vercel independiente:
`https://panel.example.com/admin`. Las rutas `/center` y `/dentist`
son esqueletos reservados para fases futuras y no reciben todavía datos.

## Identidad visual del sitio web

El dashboard web usa `public/favicon.png` como favicon del navegador. Es una
versión simplificada del isotipo original de DentoBot: fondo transparente y el
robot-diente en la paleta turquesa/azul, sin el texto del logotipo para
conservar legibilidad en el tamaño reducido de la pestaña. El archivo PNG es
de 64 × 64 px y pesa aproximadamente 5,8 KB.

El favicon solo identifica al sitio web en la pestaña del navegador. No forma
parte de la Mini App de Telegram, del PDF, de la autenticación ni de los
contratos de pagos. La versión quedó publicada en producción el 17/09/2026
con el deployment de Vercel `dpl_<redacted>` en estado
`READY`.

## Estado operativo de métricas

La versión desplegada de `admin-metrics` es la **6**. Cada respuesta agrega en
`global.ia`:

- `costo_ultima_sincronizacion_at`: fecha de la última fila real de Costs API
  sincronizada en `openai_usage_daily`;
- `costo_sincronizacion_estado`: `actualizado`, `atrasado` o `fallido`;
- `costo_sincronizacion_edad_horas`: edad calculada de esa sincronización.

Una sincronización con más de 36 horas se marca `atrasado`; si no existe una
fecha válida o la consulta falla, se marca `fallido`. En ambos casos la
interfaz muestra una advertencia y nunca inventa un importe ni convierte tokens
en costo. La función usa timeouts explícitos para Auth, PostgREST y RPC, y
responde sin cache (`Cache-Control: no-store`).

El despliegue de esta fase no modifica migraciones ni el contrato de pagos. El
smoke de Telegram queda pendiente de confirmación manual; no debe considerarse
`PASS` hasta que el propietario lo compruebe.

## Seguridad y alcance

- El navegador recibe únicamente la clave publicable de Supabase.
- `service_role` permanece exclusivamente en la Edge Function `admin-metrics`.
- La función valida el JWT de Supabase y busca una coincidencia única por el
  correo autenticado en `dentistas` con `rol_acceso = 'admin'`.
- El dashboard no consulta tablas sensibles directamente y no muestra pacientes,
  audios, textos clínicos ni JSON de cotizaciones.
- El dashboard muestra los tokens consumidos por usuario como telemetría
  administrativa protegida; nunca calcula costos a partir de ellos.
- El costo de IA visible es únicamente el importe real reportado por OpenAI
  mediante `GET /v1/organization/costs`. Si el período no tiene una fila de
  Costs sincronizada, la interfaz muestra `No disponible`, nunca un estimado o
  `USD 0.00`.
- La sincronización de Usage/Costs está preparada en el workflow protegido
  `.github/workflows/sync-openai-usage.yml`; una vez configurados sus secrets,
  conserva una ventana móvil de 30 días y también puede lanzarse manualmente
  con otra ventana de 1 a 180 días.
- La tabla principal agrupa hoy por `tenant_id` (usuario/consultorio). El
  contrato deja `centro_id` y `centro_nombre` reservados para una futura entidad
  de centros dentales; no se infiere un centro desde el nombre de la clínica.

## Variables de Vercel

Configurar en el proyecto Vercel separado, para Preview y Production:

- `SUPABASE_URL`: URL del proyecto Supabase.
- `SUPABASE_PUBLISHABLE_KEY`: clave publicable del proyecto; nunca `service_role`.
- `ADMIN_METRICS_URL`: URL de `admin-metrics`, por ejemplo
  `https://<project-ref>.supabase.co/functions/v1/admin-metrics`.

En Supabase Functions Secrets configurar:

- `ADMIN_DASHBOARD_ORIGINS`: origen exacto del dashboard, por ejemplo
  `https://panel.example.com`.

No guardar secretos en este repositorio. `public/config.js` se genera durante
el build y está ignorado por Git.

## Configuración de Google

1. Crear un OAuth Client de tipo Web en Google Cloud.
2. Añadir como origen autorizado `https://panel.example.com` y los
   dominios de Preview que se vayan a usar.
3. Añadir como redirect URI la callback de Supabase:
   `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Activar Google en Authentication → Providers de Supabase e introducir allí
   el Client ID y el Client Secret.
5. Añadir `https://panel.example.com/admin` a la lista de Redirect URLs
   de Supabase Auth.

La cuenta administrativa debe existir en `public.dentistas` con
`rol_acceso = 'admin'` y el mismo correo que devuelve Google. El proveedor
Google, el redirect y la asociación del tenant administrativo fueron validados
en producción el 14/09/2026.

La configuración del proveedor y las credenciales no se inventan ni se
comitean. Sin ellas el build puede existir, pero el botón de Google no podrá
completar el inicio de sesión.

## Desarrollo local

El build necesita las tres variables anteriores; hay una plantilla segura en
`.env.example`. Después se puede servir la carpeta `public/` con un servidor
estático en `http://localhost:4173` y añadir ese origen a
`ADMIN_DASHBOARD_ORIGINS` durante las pruebas.
