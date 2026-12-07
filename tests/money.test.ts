import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { formatMoney, parsePrecioInput } from "../public/money.js";

Deno.test("parsea precios decimales y con miles sin perder precisión", () => {
  assertEquals(parsePrecioInput("1800"), 1800);
  assertEquals(parsePrecioInput("124.50"), 124.5);
  assertEquals(parsePrecioInput("1489"), 1489);
  assertEquals(parsePrecioInput("0.01"), 0.01);
  assertEquals(parsePrecioInput("100000"), 100000);
});

Deno.test("rechaza precios inválidos o ambiguos", () => {
  for (const value of ["", "0", "-1", "NaN", "abc", "1,800", "100000.01"]) {
    assertEquals(parsePrecioInput(value), null, value);
  }
});

Deno.test("formatea importes usando el locale oficial", () => {
  const formatter = new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  assertEquals(formatMoney(1800, "PEN"), `S/ ${formatter.format(1800)}`);
  assertEquals(formatMoney(124.5, "PEN"), `S/ ${formatter.format(124.5)}`);
  assertEquals(formatMoney(1489, "PEN"), `S/ ${formatter.format(1489)}`);
});

Deno.test("conserva los símbolos configurados para USD y EUR", () => {
  assertEquals(formatMoney(1800, "USD").startsWith("$ "), true);
  assertEquals(formatMoney(1800, "EUR").startsWith("€ "), true);
});
