export interface PrepaidStatePersistenceInput {
  intentState: string;
  intentPaymentId?: string | null;
  incomingPaymentId: string;
}

/**
 * Non-approved provider events are attempts, not terminal business state.
 * The database predicate remains the final race-safe guard for approvals.
 */
export function shouldPersistNonApprovedPrepaidState(
  input: PrepaidStatePersistenceInput,
): boolean {
  void input.intentPaymentId;
  void input.incomingPaymentId;
  return !['aprobado', 'reembolsado'].includes(input.intentState);
}
