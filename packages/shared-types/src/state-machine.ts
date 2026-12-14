import type { TxnState } from './enums.js';

/**
 * Transaction lifecycle. Single source of truth for backend enforcement and portal UI affordances.
 *
 *   INITIATED ──► AUTHORIZED ──► CAPTURED ──► REFUNDED (full refund)
 *       │             │              │
 *       ▼             ├──► VOIDED    └──► VOIDED   (same batch, before settlement — checked by backend)
 *     FAILED          └──► FAILED  (auth reversal / timeout)
 *
 * Terminal states: VOIDED, REFUNDED, FAILED. Partial refunds keep the sale CAPTURED and are
 * tracked as separate REFUND transactions linked via originalTransactionId.
 */
export const TXN_TRANSITIONS: Readonly<Record<TxnState, readonly TxnState[]>> = Object.freeze({
  INITIATED: ['AUTHORIZED', 'FAILED'],
  AUTHORIZED: ['CAPTURED', 'VOIDED', 'FAILED'],
  CAPTURED: ['VOIDED', 'REFUNDED'],
  VOIDED: [],
  REFUNDED: [],
  FAILED: [],
});

export function canTransition(from: TxnState, to: TxnState): boolean {
  return TXN_TRANSITIONS[from].includes(to);
}

export function isTerminalState(state: TxnState): boolean {
  return TXN_TRANSITIONS[state].length === 0;
}

export class IllegalTransitionError extends Error {
  constructor(
    public readonly from: TxnState,
    public readonly to: TxnState,
  ) {
    super(`Illegal transaction state transition ${from} -> ${to}`);
  }
}

export function assertTransition(from: TxnState, to: TxnState): void {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
}
