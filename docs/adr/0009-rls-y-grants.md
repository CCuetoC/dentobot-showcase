# 0009. RLS y grants como defensa en profundidad
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

Las tablas sensibles viven en el esquema `public`, que puede estar asociado a
la Data API de Supabase. El backend previsto usa `service_role`, pero depender
solo de que ningún cliente consulte directamente deja el esquema sin una
defensa explícita. Las RPC internas también deben tener permisos acotados.

En ese momento el proyecto usaba una base Supabase compartida con Edge Functions
como único backend de confianza; no había una capa de API privada separada ni
tiempo para migrar las tablas a otro esquema. La protección debía poder
aplicarse con migraciones pequeñas, sin romper el acceso server-side existente
ni exigir infraestructura adicional al presupuesto del MVP.

Se evaluó confiar únicamente en el backend, dejar privilegios de lectura para
`anon` y `authenticated`, o mantener RLS junto con grants mínimos y políticas
de denegación. Se eligió la defensa por capas.

## Decisión

Las tablas sensibles mantienen RLS activo, políticas de denegación para clientes
públicos y privilegios Data API revocados para `anon` y `authenticated`. El
backend usa `service_role` solo en servidor. Las RPC internas críticas tienen
`EXECUTE` exclusivo para `service_role` y `search_path` controlado.

## Consecuencias

- Una exposición accidental de la Data API no concede lectura o escritura por
  defecto a clientes públicos.
- Las funciones administrativas tienen un límite de ejecución explícito.
- El backend debe proteger `service_role` y nunca enviarlo al navegador.
- Las políticas duplicadas pueden generar avisos de rendimiento y deben
  mantenerse simples.
- Las migraciones y verificaciones de permisos forman parte de la entrega,
  además del código TypeScript.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el asesor de seguridad reporta un lint de severidad alta o crítica,
o si una prueba de acceso reproduce siquiera una lectura o escritura no
autorizada por `anon` o `authenticated`; cualquiera de esas condiciones exige
revisar las políticas, grants o la separación de la API.
