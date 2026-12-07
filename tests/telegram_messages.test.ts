import {
  construirCaptionCotizacionPlano,
  construirResumenCotizacionPlano,
} from "../supabase/functions/telegram-bot/utils/telegram-messages.ts";
import {
  debeMarcarEntregaIncierta,
  esRechazoTelegramAntesDeEnviar,
} from "../supabase/functions/telegram-bot/utils/telegram-delivery.ts";
import type { CotizacionCalculadaDTO } from "../supabase/functions/telegram-bot/types/clinical.types.ts";

const calculoConCaracteresEspeciales: CotizacionCalculadaDTO = {
  paciente: "Ana _Salazar* [prueba]",
  items: [{
    nombre_servicio: "Resina [posterior] (premium)",
    pieza_dental: "24",
    cantidad: 1,
    costo_insumos_unitario: 10,
    costo_sillon_unitario: 10,
    margen_aplicado: 0,
    precio_unitario_base: 80,
    subtotal_bruto: 80,
  }],
  subtotal_bruto: 80,
  descuento_porcentaje: 5,
  monto_descuento: 4,
  total_neto: 76,
  moneda: "PEN",
};

Deno.test("los captions dinámicos se envían como texto plano", () => {
  const caption = construirCaptionCotizacionPlano(
    calculoConCaracteresEspeciales,
  );
  if (!caption.includes("Ana _Salazar* [prueba]")) {
    throw new Error("Debe conservar el nombre visible");
  }
  if (caption.includes("**") || caption.includes("_Puedes")) {
    throw new Error("El caption no debe contener marcado Markdown");
  }
});

Deno.test("el resumen conserva piezas y tratamientos sin interpretar Markdown", () => {
  const resumen = construirResumenCotizacionPlano(
    calculoConCaracteresEspeciales,
    "15/09/2026",
  );
  if (!resumen.includes("Resina [posterior] (premium) [Pieza #24]")) {
    throw new Error("Debe conservar el tratamiento y la pieza");
  }
  if (!resumen.includes("Ana _Salazar* [prueba]")) {
    throw new Error("Debe conservar el paciente");
  }
  if (resumen.includes("**")) {
    throw new Error("El resumen no debe contener marcado Markdown");
  }
});

Deno.test("un rechazo HTTP definitivo permite liberar la emisión", () => {
  if (!esRechazoTelegramAntesDeEnviar({ error_code: 400 })) {
    throw new Error("400 debe tratarse como rechazo conocido");
  }
  if (debeMarcarEntregaIncierta({ error_code: 400 }, null)) {
    throw new Error("400 no debe quedar como entrega incierta");
  }
});

Deno.test("un timeout o un message_id conservan la incertidumbre", () => {
  if (!debeMarcarEntregaIncierta(new Error("network timeout"), null)) {
    throw new Error(
      "Un error de red no confirma que Telegram rechazó el archivo",
    );
  }
  if (!debeMarcarEntregaIncierta({ error_code: 400 }, 123)) {
    throw new Error("Un message_id obliga a conservar la trazabilidad");
  }
});
