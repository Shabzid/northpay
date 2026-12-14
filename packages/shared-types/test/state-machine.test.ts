import { describe, expect, it } from 'vitest';
import {
  assertTransition,
  canTransition,
  IllegalTransitionError,
  isTerminalState,
  TXN_TRANSITIONS,
  TxnState,
} from '../src/index.js';

describe('transaction state machine', () => {
  it.each([
    ['INITIATED', 'AUTHORIZED'],
    ['INITIATED', 'FAILED'],
    ['AUTHORIZED', 'CAPTURED'],
    ['AUTHORIZED', 'VOIDED'],
    ['AUTHORIZED', 'FAILED'],
    ['CAPTURED', 'VOIDED'],
    ['CAPTURED', 'REFUNDED'],
  ] as const)('allows %s -> %s', (from, to) => expect(canTransition(from, to)).toBe(true));

  it.each([
    ['INITIATED', 'CAPTURED'],
    ['INITIATED', 'REFUNDED'],
    ['AUTHORIZED', 'REFUNDED'],
    ['CAPTURED', 'AUTHORIZED'],
    ['CAPTURED', 'FAILED'],
    ['VOIDED', 'CAPTURED'],
    ['REFUNDED', 'CAPTURED'],
    ['FAILED', 'AUTHORIZED'],
  ] as const)('forbids %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(IllegalTransitionError);
  });

  it('has no self-loops and covers every state', () => {
    for (const s of TxnState) {
      expect(TXN_TRANSITIONS[s]).toBeDefined();
      expect(TXN_TRANSITIONS[s]).not.toContain(s);
    }
  });

  it('terminal states are exactly VOIDED, REFUNDED, FAILED', () => {
    expect(TxnState.filter(isTerminalState).sort()).toEqual(['FAILED', 'REFUNDED', 'VOIDED']);
  });

  it('transition table is immutable', () => {
    expect(Object.isFrozen(TXN_TRANSITIONS)).toBe(true);
  });
});
