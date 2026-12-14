/**
 * Merchant payout rail. Production adapters: BEFTN / NPSB / RTGS via the acquiring bank's CBS for
 * bank accounts, and bKash / Nagad / Rocket disbursement APIs for MFS wallets.
 */
import type { SettlementAccountType } from '@prisma/client';

export interface PayoutInstruction {
  settlementId: string;
  amount: number;
  accountType: SettlementAccountType;
  /** Decrypted only inside the payout adapter, never logged. */
  accountNumber: string;
  routingNumber?: string | null;
  mfsProvider?: string | null;
  immediate: boolean;
}

export interface PayoutAdapter {
  readonly name: string;
  disburse(p: PayoutInstruction): Promise<{ reference: string }>;
}

export class SandboxPayoutAdapter implements PayoutAdapter {
  readonly name = 'sandbox';
  readonly paid: PayoutInstruction[] = [];
  failNext = false;

  async disburse(p: PayoutInstruction) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Sandbox payout rail rejected the instruction');
    }
    this.paid.push(p);
    const rail = p.accountType === 'MFS' ? `MFS-${p.mfsProvider}` : p.immediate ? 'NPSB' : 'BEFTN';
    return { reference: `${rail}-SBX-${p.settlementId.slice(0, 8).toUpperCase()}` };
  }
}
