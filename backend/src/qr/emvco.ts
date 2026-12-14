/**
 * EMVCo Merchant-Presented Mode (MPM) QR codec, used for Bangla QR.
 *
 * Bangla QR is EMVCo MPM-based. The merchant-account template (tag 26–51 slot, GUID and sub-tags)
 * is assigned by Bangladesh Bank / NPSB to each acquirer: values here are CONFIGURABLE placeholders
 * until the acquirer supplies the official Bangla QR specification (see docs/MPOC_INTEGRATION_GUIDE.md).
 *
 * Format: ID(2 digits) + LENGTH(2 digits) + VALUE, root tag 63 = CRC-16/CCITT-FALSE over everything
 * up to and including "6304".
 */
import { BDT_NUMERIC_CODE, toDecimalString, type Poisha } from '@northpay/shared-types';

export class QrError extends Error {}

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no xorout. */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(input, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Length counts characters (code points), per EMVCo. */
const charLen = (s: string) => [...s].length;

export function tlv(id: string, value: string): string {
  if (!/^\d{2}$/.test(id)) throw new QrError(`Invalid tag id ${id}`);
  const len = charLen(value);
  if (len === 0 || len > 99) throw new QrError(`Tag ${id} value length ${len} out of range 1..99`);
  return `${id}${len.toString().padStart(2, '0')}${value}`;
}

export interface BanglaQrTemplateConfig {
  /** Root tag that carries the Bangla QR merchant account template (26..51). */
  templateTag: string;
  /** Globally unique identifier of the Bangla QR scheme (sub-tag 00). */
  guid: string;
  /** Acquirer institution identifier (sub-tag 01). */
  acquirerId: string;
}

export interface MerchantQrInput {
  template: BanglaQrTemplateConfig;
  mid: string;
  tid?: string;
  mcc: string;
  /** Tag 59, max 25 ASCII characters. */
  merchantName: string;
  /** Tag 60, max 15 ASCII characters. */
  merchantCity: string;
  postalCode?: string;
  /** Present => dynamic QR (point of initiation 12); absent => static (11). */
  amount?: Poisha;
  /** Tag 62.01 bill number / 62.05 reference label (dynamic QR reference used for TSI). */
  reference?: string;
  /** Optional Bangla alternate-language template (tag 64). */
  banglaName?: string;
  banglaCity?: string;
}

const ASCII = /^[\x20-\x7E]+$/;

export function buildMerchantQr(input: MerchantQrInput): string {
  const { template } = input;
  const tagNum = Number(template.templateTag);
  if (!(tagNum >= 26 && tagNum <= 51)) throw new QrError('templateTag must be 26..51');
  if (!ASCII.test(input.merchantName) || input.merchantName.length > 25) throw new QrError('merchantName must be ASCII, max 25');
  if (!ASCII.test(input.merchantCity) || input.merchantCity.length > 15) throw new QrError('merchantCity must be ASCII, max 15');
  if (!/^\d{4}$/.test(input.mcc)) throw new QrError('mcc must be 4 digits');
  if (input.amount !== undefined && input.amount <= 0) throw new QrError('amount must be positive');

  const dynamic = input.amount !== undefined;
  const mai = tlv('00', template.guid) + tlv('01', template.acquirerId) + tlv('02', input.mid);

  let payload =
    tlv('00', '01') +
    tlv('01', dynamic ? '12' : '11') +
    tlv(template.templateTag, mai) +
    tlv('52', input.mcc) +
    tlv('53', BDT_NUMERIC_CODE) +
    (dynamic ? tlv('54', toDecimalString(input.amount!)) : '') +
    tlv('58', 'BD') +
    tlv('59', input.merchantName) +
    tlv('60', input.merchantCity) +
    (input.postalCode ? tlv('61', input.postalCode) : '');

  const additional =
    (input.reference ? tlv('01', input.reference) + tlv('05', input.reference) : '') + (input.tid ? tlv('07', input.tid) : '');
  if (additional) payload += tlv('62', additional);

  if (input.banglaName) {
    payload += tlv('64', tlv('00', 'bn') + tlv('01', input.banglaName) + (input.banglaCity ? tlv('02', input.banglaCity) : ''));
  }

  payload += '6304';
  return payload + crc16CcittFalse(payload);
}

export type TlvMap = Map<string, string>;

export function parseTlv(data: string): TlvMap {
  const out: TlvMap = new Map();
  const chars = [...data];
  let i = 0;
  while (i < chars.length) {
    const id = chars.slice(i, i + 2).join('');
    const lenStr = chars.slice(i + 2, i + 4).join('');
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) throw new QrError(`Malformed TLV at ${i}`);
    const len = Number(lenStr);
    const value = chars.slice(i + 4, i + 4 + len).join('');
    if ([...value].length !== len) throw new QrError(`Truncated value for tag ${id}`);
    if (out.has(id)) throw new QrError(`Duplicate tag ${id}`);
    out.set(id, value);
    i += 4 + len;
  }
  return out;
}

export interface ParsedMerchantQr {
  dynamic: boolean;
  mcc: string;
  currency: string;
  amount?: string;
  country: string;
  merchantName: string;
  merchantCity: string;
  reference?: string;
  tid?: string;
  root: TlvMap;
}

/** Parses and validates CRC. Throws QrError on any structural problem. */
export function parseMerchantQr(payload: string): ParsedMerchantQr {
  if (!payload.startsWith('000201')) throw new QrError('Payload must start with format indicator 000201');
  const crcIdx = payload.lastIndexOf('6304');
  if (crcIdx < 0 || crcIdx !== payload.length - 8) throw new QrError('CRC tag 63 must be last');
  const expected = crc16CcittFalse(payload.slice(0, crcIdx + 4));
  if (payload.slice(crcIdx + 4).toUpperCase() !== expected) throw new QrError('CRC mismatch');
  const root = parseTlv(payload);
  const add = root.has('62') ? parseTlv(root.get('62')!) : new Map<string, string>();
  const req = (k: string) => {
    const v = root.get(k);
    if (!v) throw new QrError(`Missing mandatory tag ${k}`);
    return v;
  };
  return {
    dynamic: root.get('01') === '12',
    mcc: req('52'),
    currency: req('53'),
    amount: root.get('54'),
    country: req('58'),
    merchantName: req('59'),
    merchantCity: req('60'),
    reference: add.get('05') ?? add.get('01'),
    tid: add.get('07'),
    root,
  };
}
