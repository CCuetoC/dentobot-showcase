export type OperationalRateLimitOperation =
  | "checkout_preference"
  | "quotation_pdf"
  | "custom_catalog_write";

export interface OperationalRateLimitResult {
  allowed: boolean;
  reason: "window_limit" | "daily_limit" | "unknown" | null;
  windowRemaining: number;
  dailyRemaining: number;
}

function nonNegativeInteger(value: unknown): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function parseOperationalRateLimitResult(
  payload: unknown,
): OperationalRateLimitResult {
  const row = Array.isArray(payload) ? payload[0] : payload;
  if (!row || typeof row !== "object") {
    return {
      allowed: false,
      reason: "unknown",
      windowRemaining: 0,
      dailyRemaining: 0,
    };
  }

  const value = row as Record<string, unknown>;
  const reason =
    value.reason === "window_limit" || value.reason === "daily_limit"
      ? value.reason
      : value.allowed === true
      ? null
      : "unknown";

  return {
    allowed: value.allowed === true,
    reason,
    windowRemaining: nonNegativeInteger(value.window_remaining),
    dailyRemaining: nonNegativeInteger(value.daily_remaining),
  };
}
