import { PDFDocument } from 'pdf-lib';
import { PDFService } from '../supabase/functions/telegram-bot/services/pdf.service.ts';

const mockDentista = {
  id: '123',
  id_telegram: 100000001,
  nombre: 'Dr. Demo Piloto',
  clinica: 'Consultorio Odontológico Especializado',
  telefono_display: '+51 999 123 456',
  direccion: 'Av. Paseo de la República 123456, Torre Profesional Dental, oficina 1204',
  ciudad: 'Lima',
  distrito: 'Miraflores',
  fecha_registro: new Date().toISOString(),
};

function crearCotizacion(cantidadItems: number) {
  const items = Array.from({ length: cantidadItems }, (_, index) => {
    const precio = 80 + index * 12;
    return {
      nombre_servicio: index % 3 === 0
        ? `Procedimiento odontológico de rehabilitación integral con variante ${index + 1}`
        : `Procedimiento ${index + 1}`,
      pieza_dental: index % 2 === 0 ? null : String(11 + index).padStart(2, '0'),
      cantidad: index % 4 === 0 ? 2 : 1,
      costo_insumos_unitario: 15,
      costo_sillon_unitario: 25,
      margen_aplicado: 0.5,
      precio_unitario_base: precio,
      subtotal_bruto: precio * (index % 4 === 0 ? 2 : 1),
      // Evidencia de compatibilidad histórica: estos campos no deben aparecer.
      observacion_clinica: 'No debe imprimirse en el PDF.',
    };
  });
  const subtotal = items.reduce((total, item) => total + item.subtotal_bruto, 0);
  const descuento = Math.round(subtotal * 0.05 * 100) / 100;

  return {
    paciente: 'María Paz Castro',
    items,
    subtotal_bruto: subtotal,
    descuento_porcentaje: 5,
    monto_descuento: descuento,
    total_neto: subtotal - descuento,
    moneda: 'PEN (S/)',
    // Evidencia de compatibilidad histórica: esta nota tampoco debe aparecer.
    notas: 'No debe imprimirse en el PDF.',
  };
}

async function testPDF() {
  console.log('=== TEST DE COTIZACIÓN PDF ===');
  const outputDir = await Deno.makeTempDir({ prefix: 'dentobot-pdf-' });

  for (const cantidadItems of [1, 2, 10, 40]) {
    const pdfBytes = await PDFService.generarCotizacionPDF(
      crearCotizacion(cantidadItems) as any,
      mockDentista as any,
    );
    const pdf = await PDFDocument.load(pdfBytes);
    const outputPath = `${outputDir}/cotizacion-${cantidadItems}.pdf`;
    await Deno.writeFile(outputPath, pdfBytes);

    if (cantidadItems === 40 && pdf.getPageCount() < 2) {
      throw new Error('La cotización extensa debería ocupar varias páginas.');
    }
    console.log(`✅ ${cantidadItems} item(s): ${pdf.getPageCount()} página(s), ${pdfBytes.length} bytes -> ${outputPath}`);
  }
}

testPDF();
