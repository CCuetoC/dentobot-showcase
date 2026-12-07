import { PDFService } from '../supabase/functions/telegram-bot/services/pdf.service.ts';

const dentista = {
  id: 'test', id_telegram: 1, nombre: 'Dr. Demo Piloto',
  clinica: 'Consultorio Dental de Prueba', fecha_registro: new Date().toISOString(),
};
const filas = Array.from({ length: 18 }, (_, index) => ({
  estado: index % 5 === 0 ? 'confirmado' : index % 5 === 1 ? 'cancelado' : 'pendiente',
  fecha_creacion: new Date(Date.now() - index * 86400000).toISOString(),
  calculo_costos: {
    paciente: `Paciente ${index + 1}`,
    total_neto: 150 + index * 10,
    monto_descuento: index % 3 === 0 ? 10 : 0,
    items: [{ nombre_servicio: index % 2 ? 'Profilaxis Dental Completa' : 'Resina Simple (1 Superficie)' }],
  },
})) as any;

const pdf = await PDFService.generarReporteMensualPDFDetallado(
  filas,
  dentista as any,
  new Date(Date.UTC(2026, 7, 1)),
  new Date(Date.UTC(2026, 8, 1)),
);
await Deno.mkdir('output/pdf', { recursive: true });
await Deno.writeFile('output/pdf/reporte_mensual_prueba.pdf', pdf);
console.log(JSON.stringify({ ok: true, bytes: pdf.length, path: 'output/pdf/reporte_mensual_prueba.pdf' }));
