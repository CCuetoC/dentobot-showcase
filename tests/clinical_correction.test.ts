import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fusionarCorreccionClinica } from '../supabase/functions/telegram-bot/services/clinical-correction.ts';
import { ExtraccionClinicaDTO } from '../supabase/functions/telegram-bot/types/clinical.types.ts';

const anterior: ExtraccionClinicaDTO = {
  paciente: 'Renato Campos',
  items: [{ servicio_detectado: 'Profilaxis Dental Completa', cantidad: 1, pieza_dental: null }],
  descuento_porcentaje: 5,
  confianza_extraccion: 0.95,
};

Deno.test('preserva el paciente al corregir solo los items', () => {
  const resultado = fusionarCorreccionClinica(anterior, {
    paciente: null,
    items: [{ servicio_detectado: 'Resina Simple', cantidad: 1, pieza_dental: '24' }],
  });

  assertEquals(resultado.paciente, 'Renato Campos');
  assertEquals(resultado.items[0].servicio_detectado, 'Resina Simple');
  assertEquals(resultado.descuento_porcentaje, 5);
  assertEquals('notas' in resultado, false);
});

Deno.test('preserva los items si la corrección no devuelve una lista útil', () => {
  const resultado = fusionarCorreccionClinica(anterior, { paciente: 'Ana Torres', items: [] });

  assertEquals(resultado.paciente, 'Ana Torres');
  assertEquals(resultado.items, anterior.items);
});
