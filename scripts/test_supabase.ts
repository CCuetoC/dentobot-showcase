import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

async function testSupabase() {
  console.log('=== TEST DE CONEXIÓN Y BASE DE DATOS SUPABASE ===\n');

  const envText = await Deno.readTextFile('.env');
  const env = parse(envText);

  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;

  if (!url || url.includes('your-project-ref')) {
    console.error('❌ SUPABASE_URL no configurada correctamente en .env');
    return;
  }
  if (!key || key.includes('<SUPABASE_KEY_PLACEHOLDER>')) {
    console.error('❌ SUPABASE_SERVICE_ROLE_KEY no configurada en .env');
    return;
  }

  console.log(`📡 URL Proyecto: ${url.replace(/(https:\/\/[^.]+).*/, '$1.supabase.co')}`);

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  // 1. Probar tabla catalogo_servicios
  console.log('\n🔍 Verificando tabla [catalogo_servicios]...');
  const { data: catalogo, error: errCatalogo } = await supabase
    .from('catalogo_servicios')
    .select('codigo, nombre_servicio, precio_venta_base');

  if (errCatalogo) {
    console.log(`❌ Error al consultar 'catalogo_servicios': ${errCatalogo.message} (Código: ${errCatalogo.code})`);
    if (errCatalogo.code === '42P01' || errCatalogo.message.includes('relation "public.catalogo_servicios" does not exist') || errCatalogo.code === 'PGRST204') {
      console.log('👉 Diagnóstico: La tabla aún no existe. Falta ejecutar la migración en el SQL Editor de Supabase.');
    }
  } else {
    console.log(`✓ Tabla 'catalogo_servicios' OK. ${catalogo.length} procedimientos encontrados:`);
    catalogo.forEach((c) => {
      console.log(`   • [${c.codigo}] ${c.nombre_servicio} -> S/ ${c.precio_venta_base}`);
    });
  }

  // 2. Probar tabla dentistas
  console.log('\n🔍 Verificando tabla [dentistas]...');
  const { data: dentistas, error: errDentistas } = await supabase
    .from('dentistas')
    .select('id, nombre, id_telegram')
    .limit(3);

  if (errDentistas) {
    console.log(`❌ Error al consultar 'dentistas': ${errDentistas.message}`);
  } else {
    console.log(`✓ Tabla 'dentistas' OK. Registros existentes: ${dentistas.length}`);
  }

  // 3. Probar tabla cotizaciones_tracker
  console.log('\n🔍 Verificando tabla [cotizaciones_tracker]...');
  const { data: cotizaciones, error: errCotizaciones } = await supabase
    .from('cotizaciones_tracker')
    .select('id, estado')
    .limit(3);

  if (errCotizaciones) {
    console.log(`❌ Error al consultar 'cotizaciones_tracker': ${errCotizaciones.message}`);
  } else {
    console.log(`✓ Tabla 'cotizaciones_tracker' OK. Registros existentes: ${cotizaciones.length}`);
  }

  console.log('\n================================================');
}

testSupabase();
