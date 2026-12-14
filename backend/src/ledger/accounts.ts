import type { LedgerAccountType } from '@northpay/shared-types';

/**
 * Chart of accounts (acquirer's books). All balances in BDT poisha.
 *
 * Card sale capture (৳1,000 Visa, 1.3% MDR, 0.80% interchange, 0.15% scheme fee, 15% VAT on MDR):
 *   Dr SCHEME_RECEIVABLE        1,000.00     (spec: ISSUER_RECEIVABLE)
 *     Cr MERCHANT_PAYABLE:<mid>     985.05
 *     Cr INTERCHANGE_PAYABLE          8.00
 *     Cr SCHEME_FEE_PAYABLE           1.50
 *     Cr MDR_FEE_INCOME               3.50   (MDR - interchange - scheme; debited if negative)
 *     Cr VAT_PAYABLE                  1.95
 * Payout (T+1 card / immediate Bangla QR):
 *   Dr MERCHANT_PAYABLE:<mid>  985.05
 *     Cr SETTLEMENT_BANK            985.05
 */
export const SYSTEM_ACCOUNTS = {
  SCHEME_RECEIVABLE: { name: 'Card scheme settlement receivable', type: 'ASSET' },
  NPSB_QR_RECEIVABLE: { name: 'NPSB Bangla QR settlement receivable', type: 'ASSET' },
  SETTLEMENT_BANK: { name: 'Acquirer settlement (nostro) bank account', type: 'ASSET' },
  MDR_FEE_INCOME: { name: 'Acquirer MDR revenue (net of interchange and scheme fees)', type: 'REVENUE' },
  INTERCHANGE_PAYABLE: { name: 'Interchange payable to issuers', type: 'LIABILITY' },
  SCHEME_FEE_PAYABLE: { name: 'Scheme / NPSB switch fees payable', type: 'LIABILITY' },
  VAT_PAYABLE: { name: 'VAT payable to NBR on MDR fees', type: 'LIABILITY' },
} as const satisfies Record<string, { name: string; type: LedgerAccountType }>;

export type SystemAccountCode = keyof typeof SYSTEM_ACCOUNTS;

export const merchantPayableCode = (mid: string) => `MERCHANT_PAYABLE:${mid}`;
