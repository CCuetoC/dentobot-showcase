export const MAX_TELEGRAM_UPDATE_ATTEMPTS = 3;

export type TelegramUpdateStatus = 'processing' | 'processed' | 'failed' | 'dead_letter';

export function puedeReclamarUpdate(status: TelegramUpdateStatus, intentos: number): boolean {
  return status === 'failed' && Number.isInteger(intentos) && intentos >= 1 && intentos < MAX_TELEGRAM_UPDATE_ATTEMPTS;
}

export function estadoTrasFalloTelegram(intentos: number): 'failed' | 'dead_letter' {
  return intentos >= MAX_TELEGRAM_UPDATE_ATTEMPTS ? 'dead_letter' : 'failed';
}
