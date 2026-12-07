import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { PricingService } from '../supabase/functions/telegram-bot/services/pricing.service.ts';
import { CatalogoServicioRow } from '../supabase/functions/telegram-bot/types/database.types.ts';
import { AliasServicioRow } from '../supabase/functions/telegram-bot/types/database.types.ts';
import { ExtraccionClinicaDTO } from '../supabase/functions/telegram-bot/types/clinical.types.ts';

function servicio(overrides: Partial<CatalogoServicioRow> = {}): CatalogoServicioRow {
  return {
    id: 'service-1',
    codigo: 'TEST_001',
    nombre_servicio: 'Profilaxis Dental Completa',
    categoria: 'Prevencion',
    costo_insumos_base: 10,
    costo_fijo_sillon: 20,
    margen_ganancia_sugerido: 0.5,
    precio_venta_base: 100,
    activo: true,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function extraccion(overrides: Partial<ExtraccionClinicaDTO> = {}): ExtraccionClinicaDTO {
  return {
    paciente: 'Paciente de prueba',
    items: [{ servicio_detectado: 'Profilaxis Dental Completa', pieza_dental: null, cantidad: 1 }],
    descuento_porcentaje: 0,
    confianza_extraccion: 1,
    ...overrides,
  };
}

function alias(overrides: Partial<AliasServicioRow> = {}): AliasServicioRow {
  return {
    id: 'alias-1',
    dentista_id: 'tenant-1',
    servicio_id: 'profilaxis',
    alias: 'profilaxis',
    alias_normalizado: 'profilaxis',
    activo: true,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

Deno.test('usa el precio oficial explícito y calcula el descuento', () => {
  const result = PricingService.calcularCotizacion(
    extraccion({ descuento_porcentaje: 10 }),
    [servicio({ precio_venta_base: 250 })],
  );

  assertEquals(result.subtotal_bruto, 250);
  assertEquals(result.monto_descuento, 25);
  assertEquals(result.total_neto, 225);
});

Deno.test('calcula precio cuando no existe precio de venta explícito', () => {
  const result = PricingService.calcularCotizacion(
    extraccion(),
    [servicio({ precio_venta_base: 0, costo_insumos_base: 10, costo_fijo_sillon: 20, margen_ganancia_sugerido: 0.5 })],
  );

  assertEquals(result.items[0].precio_unitario_base, 45);
});

Deno.test('limita el descuento al rango 0 a 100', () => {
  const catalogo = [servicio({ precio_venta_base: 100 })];
  assertEquals(PricingService.calcularCotizacion(extraccion({ descuento_porcentaje: 150 }), catalogo).total_neto, 0);
  assertEquals(PricingService.calcularCotizacion(extraccion({ descuento_porcentaje: -10 }), catalogo).total_neto, 100);
});

Deno.test('aplica cantidad mínima de una unidad', () => {
  const result = PricingService.calcularCotizacion(
    extraccion({ items: [{ servicio_detectado: 'Profilaxis Dental Completa', pieza_dental: null, cantidad: 0 }] }),
    [servicio({ precio_venta_base: 100 })],
  );

  assertEquals(result.items[0].cantidad, 1);
  assertEquals(result.total_neto, 100);
});

Deno.test('rechaza un servicio que no existe en el catálogo', () => {
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion({ items: [{ servicio_detectado: 'Servicio inexistente', cantidad: 1 }] }), [servicio()]),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});

Deno.test('distingue procedimientos similares mediante el nombre canónico', () => {
  const catalogo = [
    servicio({ nombre_servicio: 'Resina Simple (1 Superficie)', id: 'resina-1' }),
    servicio({ nombre_servicio: 'Resina Simple (3 Superficies)', id: 'resina-3' }),
  ];
  const result = PricingService.calcularCotizacion(extraccion({
    items: [{ servicio_detectado: 'resína simple (3 superficies)', cantidad: 1 }],
  }), catalogo);
  assertEquals(result.items[0].servicio_id, 'resina-3');
});

Deno.test('resuelve procedimientos complejos y personalizados sin heurísticas', () => {
  const catalogo = [
    servicio({ nombre_servicio: 'Endodoncia pieza molar', id: 'endo-molar' }),
    servicio({ nombre_servicio: 'Carilla de porcelana personalizada', id: 'carilla' }),
  ];
  const result = PricingService.calcularCotizacion(extraccion({
    items: [
      { servicio_detectado: 'Endodoncia pieza molar', cantidad: 1 },
      { servicio_detectado: 'Carilla de porcelana personalizada', cantidad: 1 },
    ],
  }), catalogo);
  assertEquals(result.items.map((item) => item.servicio_id), ['endo-molar', 'carilla']);
});

Deno.test('no resuelve una abreviación sin alias explícito', () => {
  const catalogo = [
    servicio({ nombre_servicio: 'Cirugía Ortognática Mandibular', id: 'ortognatica' }),
    servicio({ nombre_servicio: 'Profilaxis Dental Completa', id: 'profilaxis' }),
  ];
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion({
      items: [{ servicio_detectado: 'cirugia ortognatica', cantidad: 1 }],
    }), catalogo),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});

Deno.test('resuelve un alias explícito del tenant', () => {
  const catalogo = [
    servicio({ nombre_servicio: 'Profilaxis Dental Completa', id: 'profilaxis' }),
    servicio({ nombre_servicio: 'Profilaxis Pediátrica', id: 'profilaxis-pediatrica' }),
  ];
  const result = PricingService.calcularCotizacion(extraccion({
    items: [{ servicio_detectado: 'limpieza', cantidad: 1 }],
  }), catalogo, 'PEN', [alias({ servicio_id: 'profilaxis', alias: 'limpieza', alias_normalizado: 'limpieza' })]);
  assertEquals(result.items[0].servicio_id, 'profilaxis');
});

Deno.test('no resuelve un alias que apunta a un servicio fuera del catálogo activo', () => {
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion({
      items: [{ servicio_detectado: 'limpieza', cantidad: 1 }],
    }), [servicio({ id: 'profilaxis' })], 'PEN', [alias({ servicio_id: 'otro-servicio', alias: 'limpieza', alias_normalizado: 'limpieza' })]),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});

Deno.test('rechaza aliases explícitos ambiguos incluso si el catálogo tiene coincidencias', () => {
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion({
      items: [{ servicio_detectado: 'limpieza', cantidad: 1 }],
    }), [
      servicio({ id: 'profilaxis' }),
      servicio({ id: 'profilaxis-2', nombre_servicio: 'Profilaxis Pediátrica' }),
    ], 'PEN', [
      alias({ servicio_id: 'profilaxis', alias: 'limpieza', alias_normalizado: 'limpieza' }),
      alias({ id: 'alias-2', servicio_id: 'profilaxis-2', alias: 'limpieza', alias_normalizado: 'limpieza' }),
    ]),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});

Deno.test('no resuelve una abreviación si hay varias variantes compatibles', () => {
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion({
      items: [{ servicio_detectado: 'resina', cantidad: 1 }],
    }), [
      servicio({ nombre_servicio: 'Resina Simple (1 Superficie)', id: 'resina-1' }),
      servicio({ nombre_servicio: 'Resina Simple (3 Superficies)', id: 'resina-3' }),
    ]),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});

Deno.test('rechaza coincidencias ambiguas en el catálogo', () => {
  assertThrows(
    () => PricingService.calcularCotizacion(extraccion(), [
      servicio({ nombre_servicio: 'Profilaxis Dental Completa', id: 'one' }),
      servicio({ nombre_servicio: 'Profilaxis Dental Completa', id: 'two' }),
    ]),
    Error,
    'SERVICIO_NO_ENCONTRADO',
  );
});
