import { describe, expect, it } from 'vitest';
import { poisha } from '@northpay/shared-types';
import { SandboxAcquirerAdapter } from '../src/acquirer/sandbox.js';
import { AcquirerTimeoutError, AcquirerUnavailableError } from '../src/acquirer/types.js';

const ctx = { mid: 'NP0000000000001', tid: 'NP000001', mcc: '5411', stan: '000001', transmittedAt: new Date() };
const card = { scheme: 'VISA' as const, maskedPan: '411111******1111', panToken: 't', aid: 'A0000000031010', tvr: '0000000000', cvm: 'NO_CVM' as const, encryptedEmvBlob: 'x' };

describe('SandboxAcquirerAdapter', () => {
  const acq = new SandboxAcquirerAdapter();

  it('approves normal amounts with RRN and auth code', async () => {
    const r = await acq.authorize({ ...ctx, ...card, amount: poisha(150_000) });
    expect(r).toMatchObject({ approved: true, responseCode: '00' });
    if (r.approved) {
      expect(r.rrn).toMatch(/^\d{12}$/);
      expect(r.authCode).toMatch(/^[A-Z0-9]{6}$/);
    }
  });

  it.each([
    [150_005, '05'],
    [150_051, '51'],
    [150_054, '54'],
    [150_055, '55'],
  ])('declines magic amount %i with %s', async (amount, code) => {
    expect(await acq.authorize({ ...ctx, ...card, amount: poisha(amount) })).toMatchObject({ approved: false, responseCode: code });
  });

  it('honours a response code forced by a sandbox kernel envelope', async () => {
    const env = (o: object) => 'sandbox.' + Buffer.from(JSON.stringify(o)).toString('base64url');
    expect(await acq.authorize({ ...ctx, ...card, encryptedEmvBlob: env({ v: 1, sbxRc: '51' }), amount: poisha(150_000) })).toMatchObject({ approved: false, responseCode: '51' });
    // Unknown codes and non-sandbox blobs are ignored.
    expect(await acq.authorize({ ...ctx, ...card, encryptedEmvBlob: env({ v: 1, sbxRc: '00x' }), amount: poisha(150_000) })).toMatchObject({ approved: true });
    expect(await acq.authorize({ ...ctx, ...card, encryptedEmvBlob: 'sandbox.!!notjson', amount: poisha(150_000) })).toMatchObject({ approved: true });
  });

  it('simulates timeouts and outages', async () => {
    await expect(acq.authorize({ ...ctx, ...card, amount: poisha(100_091) })).rejects.toBeInstanceOf(AcquirerTimeoutError);
    await expect(acq.authorize({ ...ctx, ...card, amount: poisha(100_096) })).rejects.toBeInstanceOf(AcquirerUnavailableError);
  });

  it('records the ISO 8583 message without clear card data', async () => {
    await acq.authorize({ ...ctx, ...card, amount: poisha(100) });
    expect(acq.sent.at(-1)!.mti).toBe('0200');
    expect(acq.sent.at(-1)!.fields[2]).toBeUndefined();
  });

  it('implements Bangla QR register -> TSI pending -> pay -> TSI paid', async () => {
    await acq.registerQr({ ...ctx, reference: 'REF1', amount: poisha(50_000) });
    expect(await acq.qrStatusInquiry({ reference: 'REF1', mid: ctx.mid })).toMatchObject({ status: 'PENDING' });
    acq.simulateQrPayment('REF1', { payerInstitution: 'bKash' });
    expect(await acq.qrStatusInquiry({ reference: 'REF1', mid: ctx.mid })).toMatchObject({ status: 'PAID', paidAmount: 50_000, payerInstitution: 'bKash' });
    expect(await acq.qrStatusInquiry({ reference: 'REF1', mid: 'OTHER' })).toMatchObject({ status: 'NOT_FOUND' });
  });
});
