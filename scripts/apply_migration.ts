import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

async function applyMigration() {
  console.log('=== APLICANDO MIGRACIÓN AUTOMÁTICA EN SUPABASE ===\n');

  const envText = await Deno.readTextFile('.env');
  const env = parse(envText);

  const url = env.SUPABASE_URL;
  const accessToken = env.SUPABASE_ACCESS_TOKEN;
  const sql = await Deno.readTextFile('supabase/migrations/20260820000000_init_schema.sql');

  if (!url) {
    console.error('❌ SUPABASE_URL no encontrada en .env');
    return;
  }
  if (!accessToken || !accessToken.startsWith('sbp_')) {
    console.error('❌ SUPABASE_ACCESS_TOKEN no encontrado o no tiene el formato correcto (debe empezar con sbp_)');
    return;
  }

  const projectRef = url.replace('https://', '').split('.')[0];
  console.log(`📡 Conectando a Supabase Management API para el proyecto: [${projectRef}]...`);

  try {
    const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ query: sql }),
    });

    if (res.ok) {
      console.log('✅ ¡MIGRACIÓN SQL APLICADA CON ÉXITO!');
      console.log('✓ Extensiones creadas');
      console.log('✓ Tablas: dentistas, catalogo_servicios, cotizaciones_tracker creadas');
      console.log('✓ Índices y Triggers configurados');
      console.log('✓ Catálogo dental de referencia insertado');
    } else {
      const err = await res.text();
      console.error(`❌ Error en Supabase API (${res.status}):`, err);
    }
  } catch (err) {
    console.error('❌ Error de conexión:', err.message);
  }
}

applyMigration();
