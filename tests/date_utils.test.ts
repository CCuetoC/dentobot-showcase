import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { formatLimaDate, formatLimaMonthStart } from "../public/date-utils.js";

Deno.test("formatea la fecha calendario de Lima sin desfase UTC", () => {
  const lateInLima = new Date("2026-08-30T00:30:00.000Z");
  assertEquals(formatLimaDate(lateInLima), "2026-08-29");
  assertEquals(formatLimaMonthStart(lateInLima), "2026-08-01");
});

Deno.test("mantiene el día siguiente cuando ya corresponde en Lima", () => {
  const morningInLima = new Date("2026-08-30T15:00:00.000Z");
  assertEquals(formatLimaDate(morningInLima), "2026-08-30");
});
