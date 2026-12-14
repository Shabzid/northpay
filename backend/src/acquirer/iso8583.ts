/**
 * ISO 8583 (1987) field mapping used by bank-host adapters. Kept here so the mapping is reviewed
 * and unit-tested once, independent of any transport. Data elements that would carry cardholder
 * data in the clear (DE 2 PAN, DE 35 Track 2, DE 45 Track 1, DE 52 PIN block) are deliberately
 * NEVER produced by NorthPay: the certified MPoC kernel/HSM injects them, encrypted, downstream.
 */
import { BDT_NUMERIC_CODE, toDecimalString } from '@northpay/shared-types';
import type { CardAuthRequest, RefundSwitchRequest, ReversalRequest } from './types.js';

export type IsoFields = Record<number, string>;

export const FORBIDDEN_DATA_ELEMENTS = [2, 14, 35, 45, 52] as const;

function dhakaParts(d: Date) {
  const t = new Date(d.getTime() + 6 * 3600_000); // Asia/Dhaka = UTC+6, no DST
  const p = (n: number) => n.toString().padStart(2, '0');
  return {
    mmdd: p(t.getUTCMonth() + 1) + p(t.getUTCDate()),
    hhmmss: p(t.getUTCHours()) + p(t.getUTCMinutes()) + p(t.getUTCSeconds()),
  };
}

const amount12 = (poisha: number) => poisha.toString().padStart(12, '0');

function common(req: { stan: string; tid: string; mid: string; mcc: string; transmittedAt: Date }): IsoFields {
  const utc = req.transmittedAt;
  const p = (n: number) => n.toString().padStart(2, '0');
  const local = dhakaParts(utc);
  return {
    7: p(utc.getUTCMonth() + 1) + p(utc.getUTCDate()) + p(utc.getUTCHours()) + p(utc.getUTCMinutes()) + p(utc.getUTCSeconds()),
    11: req.stan,
    12: local.hhmmss,
    13: local.mmdd,
    18: req.mcc,
    41: req.tid.padEnd(8, ' '),
    42: req.mid.padEnd(15, ' '),
    49: BDT_NUMERIC_CODE,
  };
}

/** 0200 purchase, contactless chip (DE 22 = 071: contactless EMV, PIN capability per CVM). */
export function toAuthorizationMessage(req: CardAuthRequest): { mti: '0200'; fields: IsoFields } {
  return {
    mti: '0200',
    fields: {
      ...common(req),
      3: '000000',
      4: amount12(req.amount),
      22: req.cvm === 'ONLINE_PIN' ? '071' : '072',
      25: '00',
      55: req.encryptedEmvBlob,
    },
  };
}

export function toReversalMessage(req: ReversalRequest): { mti: '0400'; fields: IsoFields } {
  const fields: IsoFields = {
    ...common(req),
    3: '000000',
    4: amount12(req.amount),
    // DE 90 original data elements: MTI + original STAN (rest zero-filled)
    90: `0200${req.originalStan}`.padEnd(42, '0'),
  };
  if (req.originalRrn) fields[37] = req.originalRrn;
  return { mti: '0400', fields };
}

export function toRefundMessage(req: RefundSwitchRequest): { mti: '0200'; fields: IsoFields } {
  return {
    mti: '0200',
    fields: { ...common(req), 3: '200000', 4: amount12(req.amount), 37: req.originalRrn },
  };
}

/** Human-readable amount for logs/receipts from DE 4. */
export const de4ToDecimal = (de4: string) => toDecimalString(Number(de4));
