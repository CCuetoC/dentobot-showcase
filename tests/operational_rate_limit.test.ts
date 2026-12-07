import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { parseOperationalRateLimitResult } from "../supabase/functions/_shared/operational-rate-limit.ts";

Deno.test("normaliza la respuesta permitida del RPC de límite operativo", () => {
  assertEquals(
    parseOperationalRateLimitResult([{
      allowed: true,
      reason: null,
      window_remaining: 4,
      daily_remaining: 19,
    }]),
    {
      allowed: true,
      reason: null,
      windowRemaining: 4,
      dailyRemaining: 19,
    },
  );
});

Deno.test("conserva el motivo de bloqueo y evita remanentes negativos", () => {
  assertEquals(
    parseOperationalRateLimitResult({
      allowed: false,
      reason: "daily_limit",
      window_remaining: -1,
      daily_remaining: 0,
    }),
    {
      allowed: false,
      reason: "daily_limit",
      windowRemaining: 0,
      dailyRemaining: 0,
    },
  );
});

Deno.test("falla cerrado ante una respuesta incompleta", () => {
  assertEquals(parseOperationalRateLimitResult(null), {
    allowed: false,
    reason: "unknown",
    windowRemaining: 0,
    dailyRemaining: 0,
  });
});
