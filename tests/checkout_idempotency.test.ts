import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  CHECKOUT_IDEMPOTENCY_KEY_MAX_LENGTH,
  parseCheckoutIdempotencyKey,
} from "../supabase/functions/_shared/checkout-idempotency.ts";

Deno.test("permite una clave opaca normalizada y conserva el valor para reintentos", () => {
  assertEquals(parseCheckoutIdempotencyKey("  checkout-123:abc  "), {
    valid: true,
    key: "checkout-123:abc",
  });
});

Deno.test("acepta ausencia de clave durante la transición de clientes antiguos", () => {
  assertEquals(parseCheckoutIdempotencyKey(null), { valid: true, key: null });
  assertEquals(parseCheckoutIdempotencyKey("   "), { valid: true, key: null });
});

Deno.test("rechaza caracteres inseguros y claves demasiado largas", () => {
  assertEquals(parseCheckoutIdempotencyKey("checkout key"), {
    valid: false,
    key: null,
  });
  assertEquals(
    parseCheckoutIdempotencyKey(
      "x".repeat(CHECKOUT_IDEMPOTENCY_KEY_MAX_LENGTH + 1),
    ),
    {
      valid: false,
      key: null,
    },
  );
});
