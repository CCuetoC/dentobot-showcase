import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  MAX_TELEGRAM_UPDATE_ATTEMPTS,
  puedeReclamarUpdate,
  estadoTrasFalloTelegram,
} from '../supabase/functions/telegram-bot/utils/telegram-retry.ts';

Deno.test('permite reclamar solo fallos por debajo del máximo', () => {
  assertEquals(MAX_TELEGRAM_UPDATE_ATTEMPTS, 3);
  assertEquals(puedeReclamarUpdate('failed', 1), true);
  assertEquals(puedeReclamarUpdate('failed', 2), true);
  assertEquals(puedeReclamarUpdate('failed', 3), false);
  assertEquals(puedeReclamarUpdate('processing', 1), false);
  assertEquals(puedeReclamarUpdate('processed', 1), false);
  assertEquals(puedeReclamarUpdate('dead_letter', 3), false);
});

Deno.test('el tercer fallo termina en dead_letter', () => {
  assertEquals(estadoTrasFalloTelegram(1), 'failed');
  assertEquals(estadoTrasFalloTelegram(2), 'failed');
  assertEquals(estadoTrasFalloTelegram(3), 'dead_letter');
});
