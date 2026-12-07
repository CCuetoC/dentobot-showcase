import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { ClinicalExtractionSchemaError, validarExtraccionClinica } from '../supabase/functions/telegram-bot/services/clinical-validator.ts';

const valido = {
  paciente: 'Ana Torres',
  items: [{ servicio_detectado: 'Profilaxis', pieza_dental: null, cantidad: 1 }],
  descuento_porcentaje: 10,
  confianza_extraccion: 0.9,
};

Deno.test('valida y normaliza un DTO clínico válido', () => {
  const result = validarExtraccionClinica(valido);
  assertEquals(result.paciente, 'Ana Torres');
  assertEquals(result.items[0].cantidad, 1);
});

Deno.test('rechaza cantidad no numérica', () => {
  assertThrows(() => validarExtraccionClinica({ ...valido, items: [{ ...valido.items[0], cantidad: 'dos' }] }), ClinicalExtractionSchemaError);
});

Deno.test('rechaza descuento fuera de rango', () => {
  assertThrows(() => validarExtraccionClinica({ ...valido, descuento_porcentaje: '10%' }), ClinicalExtractionSchemaError);
});

Deno.test('ignora campos históricos de observaciones en el DTO activo', () => {
  const result = validarExtraccionClinica({
    ...valido,
    notas: 'No debe pasar al flujo activo',
    items: [{ ...valido.items[0], observacion: 'No debe pasar al flujo activo' }],
  });

  assertEquals('notas' in result, false);
  assertEquals('observacion' in result.items[0], false);
});
