import {
  mensajeResultadoReclamo,
  normalizarResultadoReclamo,
} from "../supabase/functions/_shared/emission-claim.ts";

Deno.test("normaliza la respuesta tabular de una reclamación exitosa", () => {
  const result = normalizarResultadoReclamo([{
    resultado: "reclamada",
    cotizaciones_confirmadas: "2",
    emisiones_reservadas: "1",
    limite_prueba: 30,
    estado_suscripcion: "trial",
  }]);

  if (result.resultado !== "reclamada") {
    throw new Error("Debe conservar reclamada");
  }
  if (result.cotizaciones_confirmadas !== 2) {
    throw new Error("Debe normalizar confirmadas");
  }
  if (result.emisiones_reservadas !== 1) {
    throw new Error("Debe normalizar reservas");
  }
  if (result.estado_suscripcion !== "trial") {
    throw new Error("Debe conservar el estado");
  }
});

Deno.test("una respuesta desconocida falla cerrada y conserva el límite seguro", () => {
  const result = normalizarResultadoReclamo({
    resultado: "otro_estado",
    limite_prueba: "no-numérico",
  });

  if (result.resultado !== "error_acceso") {
    throw new Error("Un estado desconocido debe fallar cerrado");
  }
  if (result.limite_prueba !== 30) {
    throw new Error("El límite inválido debe usar el valor seguro");
  }
  if (mensajeResultadoReclamo(result).includes("otro_estado")) {
    throw new Error("No debe mostrar estados técnicos al usuario");
  }
});

Deno.test("los bloqueos del trial tienen mensajes controlados", () => {
  const cases = [
    { resultado: "ya_en_proceso" as const, expected: "ya se está procesando" },
    { resultado: "prueba_agotada" as const, expected: "prueba gratuita" },
    { resultado: "sin_acceso" as const, expected: "suscripción" },
    { resultado: "error_acceso" as const, expected: "temporalmente" },
  ];

  for (const item of cases) {
    const message = mensajeResultadoReclamo({
      resultado: item.resultado,
      cotizaciones_confirmadas: 0,
      emisiones_reservadas: 0,
      limite_prueba: 30,
      estado_suscripcion: null,
    });
    if (!message.toLowerCase().includes(item.expected)) {
      throw new Error(`Falta mensaje controlado para ${item.resultado}`);
    }
  }
});
