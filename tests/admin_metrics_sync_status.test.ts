import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { calcularEstadoSincronizacionOpenAI } from "../supabase/functions/admin-metrics/sync-status.ts";

const now = new Date("2026-09-15T12:00:00.000Z");

Deno.test("marca la sincronización reciente como actualizada", () => {
  assertEquals(
    calcularEstadoSincronizacionOpenAI("2026-09-14T12:00:00.000Z", now),
    {
      estado: "actualizado",
      ultimaSincronizacionAt: "2026-09-14T12:00:00.000Z",
      edadHoras: 24,
    },
  );
});

Deno.test("marca como atrasada una sincronización de más de 36 horas", () => {
  assertEquals(
    calcularEstadoSincronizacionOpenAI("2026-09-13T23:59:59.000Z", now).estado,
    "atrasado",
  );
});

Deno.test("marca como fallida la ausencia o invalidez del timestamp", () => {
  assertEquals(calcularEstadoSincronizacionOpenAI(null, now).estado, "fallido");
  assertEquals(
    calcularEstadoSincronizacionOpenAI("fecha-invalida", now).edadHoras,
    null,
  );
});
