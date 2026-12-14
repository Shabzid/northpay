/**
 * Digital receipts. Content is PCI-safe by construction: masked PAN only, plus RRN, auth code, AID,
 * TVR, MID and TID. Customers can get the receipt via SMS / WhatsApp / Email or by scanning a QR on
 * the terminal screen that opens the signed public receipt URL.
 */
import type { Merchant, Terminal, Transaction } from '@prisma/client';
import { formatBdt, fromDbBigInt } from '@northpay/shared-types';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { formatDhaka } from '../lib/time.js';

export interface ReceiptData {
  receiptNo: string;
  type: Transaction['type'];
  status: Transaction['state'];
  merchantName: string;
  merchantCity: string;
  mid: string;
  tid: string;
  dateTime: string;
  amount: string;
  amountPoisha: number;
  rail: Transaction['rail'];
  scheme: string | null;
  walletType: string | null;
  maskedPan: string | null;
  aid: string | null;
  applicationLabel: string | null;
  tvr: string | null;
  cvm: string | null;
  rrn: string | null;
  authCode: string | null;
  stan: string | null;
  batchNumber: number | null;
  payerInstitution: string | null;
  publicUrl: string;
}

const LABELS = {
  en: {
    SALE: 'SALE',
    REFUND: 'REFUND',
    approved: 'APPROVED',
    declined: 'DECLINED',
    voided: 'VOIDED',
    pending: 'PENDING',
    amount: 'Amount',
    card: 'Card',
    date: 'Date',
    thanks: 'Thank you for shopping with us',
    view: 'View receipt',
    payer: 'Paid via',
  },
  bn: {
    SALE: 'বিক্রয়',
    REFUND: 'ফেরত',
    approved: 'অনুমোদিত',
    declined: 'প্রত্যাখ্যাত',
    voided: 'বাতিল',
    pending: 'অপেক্ষমান',
    amount: 'পরিমাণ',
    card: 'কার্ড',
    date: 'তারিখ',
    thanks: 'আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ',
    view: 'রসিদ দেখুন',
    payer: 'পরিশোধ মাধ্যম',
  },
} as const;

export class ReceiptSigner {
  constructor(
    private readonly key: string,
    private readonly baseUrl: string,
  ) {}
  private mac(txnId: string): string {
    return createHmac('sha256', this.key).update(`receipt:${txnId}`).digest('base64url').slice(0, 22);
  }
  sign(txnId: string): string {
    return `${txnId}.${this.mac(txnId)}`;
  }
  /** Returns the txn id if the token is authentic, else null. */
  verify(token: string): string | null {
    const [id, sig] = token.split('.');
    if (!id || !sig || sig.length !== 22) return null;
    return timingSafeEqual(Buffer.from(sig), Buffer.from(this.mac(id))) ? id : null;
  }
  url(txnId: string): string {
    return `${this.baseUrl}/${this.sign(txnId)}`;
  }
}

export function buildReceipt(t: Transaction, m: Pick<Merchant, 'tradeName' | 'city' | 'mid'>, term: Pick<Terminal, 'tid'>, signer: ReceiptSigner): ReceiptData {
  return {
    receiptNo: `${term.tid}-${t.batchNumber ?? 0}-${t.stan ?? '000000'}`,
    type: t.type,
    status: t.state,
    merchantName: m.tradeName,
    merchantCity: m.city,
    mid: m.mid,
    tid: term.tid,
    dateTime: formatDhaka(t.capturedAt ?? t.initiatedAt),
    amount: formatBdt(fromDbBigInt(t.amountPoisha)),
    amountPoisha: fromDbBigInt(t.amountPoisha),
    rail: t.rail,
    scheme: t.scheme,
    walletType: t.walletType,
    maskedPan: t.maskedPan,
    aid: t.aid,
    applicationLabel: t.applicationLabel,
    tvr: t.tvr,
    cvm: t.cvm,
    rrn: t.rrn,
    authCode: t.authCode,
    stan: t.stan,
    batchNumber: t.batchNumber,
    payerInstitution: t.qrPayerInstitution,
    publicUrl: signer.url(t.id),
  };
}

function statusLabel(r: ReceiptData, l: (typeof LABELS)['en' | 'bn']) {
  if (r.status === 'CAPTURED' || r.status === 'AUTHORIZED' || r.status === 'REFUNDED') return l.approved;
  if (r.status === 'VOIDED') return l.voided;
  if (r.status === 'FAILED') return l.declined;
  return l.pending;
}

/** Plain-text receipt for SMS / WhatsApp / email bodies. */
export function receiptText(r: ReceiptData, locale: 'en' | 'bn' = 'en'): string {
  const l = LABELS[locale];
  const amount = locale === 'bn' ? formatBdt(r.amountPoisha, { locale: 'bn' }) : r.amount;
  const lines = [
    `${r.merchantName}, ${r.merchantCity}`,
    `MID ${r.mid}  TID ${r.tid}`,
    `${l[r.type]} - ${statusLabel(r, l)}`,
    `${l.amount}: ${amount}`,
    `${l.date}: ${r.dateTime}`,
  ];
  if (r.rail === 'CONTACTLESS') {
    lines.push(`${l.card}: ${r.walletType ?? r.scheme ?? ''} ${r.maskedPan ?? ''}`.trim());
    lines.push(`AID ${r.aid ?? '-'}  TVR ${r.tvr ?? '-'}`);
  } else {
    lines.push(`Bangla QR${r.payerInstitution ? ` - ${l.payer}: ${r.payerInstitution}` : ''}`);
  }
  lines.push(`RRN ${r.rrn ?? '-'}  AUTH ${r.authCode ?? '-'}`);
  lines.push(`${l.view}: ${r.publicUrl}`);
  lines.push(l.thanks);
  return lines.join('\n');
}
