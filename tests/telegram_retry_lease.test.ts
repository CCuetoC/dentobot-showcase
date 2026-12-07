import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  leaseProcesamientoTelegramExpirado,
  TELEGRAM_PROCESSING_LEASE_MS,
} from '../supabase/functions/telegram-bot/utils/telegram-retry-lease.ts';

Deno.test('un lease vigente no se puede reclamar', () => {
  const now = new Date('2026-09-15T01:00:00.000Z');
  const startedAt = new Date(now.getTime() - TELEGRAM_PROCESSING_LEASE_MS + 1_000).toISOString();

  assertEquals(leaseProcesamientoTelegramExpirado(startedAt, now), false);
});

Deno.test('un lease vencido sí se puede reclamar', () => {
  const now = new Date('2026-09-15T01:00:00.000Z');
  const startedAt = new Date(now.getTime() - TELEGRAM_PROCESSING_LEASE_MS).toISOString();

  assertEquals(leaseProcesamientoTelegramExpirado(startedAt, now), true);
});

Deno.test('un lease ausente o inválido no se reclama por heurística', () => {
  const now = new Date('2026-09-15T01:00:00.000Z');

  assertEquals(leaseProcesamientoTelegramExpirado(null, now), false);
  assertEquals(leaseProcesamientoTelegramExpirado('fecha inválida', now), false);
});
