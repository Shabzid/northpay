import type { LedgerAccountType } from '@northpay/shared-types';

/**
 * Chart of accounts (acquirer's books). All balances in BDT poisha.
 *
 * Card sale capture (৳1,000, 1.3% MDR, 15% VAT on fee):
 *   Dr SCHEME_RECEIVABLE        1,000.00
 *     Cr MERCHANT_PAYABLE:<mid>     985.05
 *     Cr MDR_FEE_INCOME              13.00
 *     Cr VAT_PAYABLE                  1.95
 * Payout (T+1 card / immediate Bangla QR):
 *   Dr MERCHANT_PAYABLE:<mid>  985.05
 *     Cr SETTLEMENT_BANK            985.05
 */
export const SYSTEM_ACCOUNTS = {
  SCHEME_RECEIVABLE: { name: 'Card scheme settlement receivable', type: 'ASSET' },
  NPSB_QR_RECEIVABLE: { name: 'NPSB Bangla QR settlement receivable', type: 'ASSET' },
  SETTLEMENT_BANK: { name: 'Acquirer settlement (nostro) bank account', type: 'ASSET' },
  MDR_FEE_INCOME: { name: 'Merchant discount rate fee income', type: 'REVENUE' },
  VAT_PAYABLE: { name: 'VAT payable to NBR on MDR fees', type: 'LIABILITY' },
} as const satisfies Record<string, { name: string; type: LedgerAccountType }>;

export type SystemAccountCode = keyof typeof SYSTEM_ACCOUNTS;

export const merchantPayableCode = (mid: string) => `MERCHANT_PAYABLE:${mid}`;
