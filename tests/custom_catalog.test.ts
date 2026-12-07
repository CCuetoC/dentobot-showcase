import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { catalogServiceTenantPath, validarServicioPersonalizado } from '../supabase/functions/_shared/custom-catalog.ts';

const valid = { name: 'Blanqueamiento clínico', category: 'Estética', price: 450, description: '' };

Deno.test('acepta un procedimiento personalizado válido', () => {
  assertEquals(validarServicioPersonalizado(valid), null);
});

Deno.test('rechaza campos de texto inválidos', () => {
  assertEquals(validarServicioPersonalizado({ ...valid, name: '' }), 'El nombre debe tener entre 1 y 160 caracteres.');
  assertEquals(validarServicioPersonalizado({ ...valid, category: '' }), 'Selecciona una categoría válida.');
  assertEquals(validarServicioPersonalizado({ ...valid, description: 'x'.repeat(241) }), 'La descripción no puede superar 240 caracteres.');
});

Deno.test('rechaza precios fuera de rango o no numéricos', () => {
  assertEquals(validarServicioPersonalizado({ ...valid, price: 0 }), 'El precio debe estar entre 0.01 y 100,000.');
  assertEquals(validarServicioPersonalizado({ ...valid, price: Number.NaN }), 'El precio debe estar entre 0.01 y 100,000.');
  assertEquals(validarServicioPersonalizado({ ...valid, price: 100001 }), 'El precio debe estar entre 0.01 y 100,000.');
});

Deno.test('contrato PATCH rechaza precio inválido antes de persistir', () => {
  assertEquals(validarServicioPersonalizado({ ...valid, price: 0 }), 'El precio debe estar entre 0.01 y 100,000.');
  assertEquals(validarServicioPersonalizado({ ...valid, price: -1 }), 'El precio debe estar entre 0.01 y 100,000.');
  assertEquals(validarServicioPersonalizado({ ...valid, price: Number.NaN }), 'El precio debe estar entre 0.01 y 100,000.');
});

Deno.test('contrato PATCH limita la consulta al servicio y tenant autenticados', () => {
  assertEquals(
    catalogServiceTenantPath('service-id', 'tenant-id'),
    'catalogo_servicios?id=eq.service-id&dentista_id=eq.tenant-id',
  );
  assertEquals(
    catalogServiceTenantPath('otro servicio', 'tenant/a'),
    'catalogo_servicios?id=eq.otro%20servicio&dentista_id=eq.tenant%2Fa',
  );
});
