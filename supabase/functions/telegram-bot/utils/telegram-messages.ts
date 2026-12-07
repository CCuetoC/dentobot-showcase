import type { CotizacionCalculadaDTO } from "../types/clinical.types.ts";
import { formatMoney } from "./currency.ts";

/**
 * Los nombres de pacientes, tratamientos y piezas provienen del usuario o
 * del catálogo del tenant. Estos mensajes se envían deliberadamente sin
 * parse_mode para que caracteres como _, *, [, ] o paréntesis no rompan
 * Telegram ni cambien el significado visible.
 */
export function construirCaptionCotizacionPlano(
  calculo: CotizacionCalculadaDTO,
): string {
  const paciente = calculo.paciente.trim() || "Paciente general";
  return [
    "✅ Presupuesto formal generado con éxito.",
    "",
    `👤 Paciente: ${paciente}`,
    `💰 Total: ${formatMoney(calculo.total_neto, calculo.moneda)}`,
    "",
    "Puedes reenviar este archivo directamente a tu paciente vía WhatsApp.",
  ].join("\n");
}

export function construirResumenCotizacionPlano(
  calculo: CotizacionCalculadaDTO,
  fecha: string,
): string {
  const lineas = [
    "📋 RESUMEN DE COTIZACIÓN 🦷",
    "━━━━━━━━━━━━━━━━━━━━━",
    `👤 Paciente: ${calculo.paciente.trim() || "Paciente general"}`,
    `📅 Fecha: ${fecha}`,
    "",
    "🩺 Tratamientos identificados:",
  ];

  for (const item of calculo.items) {
    const pieza = item.pieza_dental ? ` [Pieza #${item.pieza_dental}]` : "";
    lineas.push(`• ${item.nombre_servicio}${pieza}`);
    lineas.push(
      `  Cantidad: ${item.cantidad} × ${
        formatMoney(item.precio_unitario_base, calculo.moneda)
      } = ${formatMoney(item.subtotal_bruto, calculo.moneda)}`,
    );
  }

  lineas.push(
    "",
    "━━━━━━━━━━━━━━━━━━━━━",
    `💵 Subtotal: ${formatMoney(calculo.subtotal_bruto, calculo.moneda)}`,
  );
  if (calculo.descuento_porcentaje > 0) {
    lineas.push(
      `🏷 Descuento (${calculo.descuento_porcentaje}%): - ${
        formatMoney(calculo.monto_descuento, calculo.moneda)
      }`,
    );
  }
  lineas.push(
    `💰 TOTAL A PAGAR: ${formatMoney(calculo.total_neto, calculo.moneda)}`,
  );
  return lineas.join("\n");
}
