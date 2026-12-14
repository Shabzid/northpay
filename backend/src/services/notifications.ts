import type { SendReceiptRequest } from '@northpay/shared-types';
import { containsSensitiveCardData } from '@northpay/shared-types';
import { notFound, unprocessable } from '../lib/errors.js';
import { maskRecipient, type OutboundMessage } from '../notifications/notifier.js';
import { buildReceipt, receiptText, ReceiptSigner } from '../notifications/receipts.js';
import type { Deps } from './deps.js';

export class NotificationService {
  readonly signer: ReceiptSigner;
  constructor(private readonly d: Deps) {
    this.signer = new ReceiptSigner(d.config.RECEIPT_SIGNING_KEY, d.config.PUBLIC_RECEIPT_BASE_URL);
  }

  /** Send through the provider and keep a masked dispatch log. Refuses anything that looks like card data. */
  async dispatch(msg: OutboundMessage, refs: { transactionId?: string; merchantId?: string } = {}) {
    if (containsSensitiveCardData(msg.body)) throw new Error('Refusing to send a message containing card data');
    const base = {
      channel: msg.channel,
      template: msg.template,
      recipientMasked: maskRecipient(msg.to),
      provider: this.d.notifier.name,
      ...refs,
    };
    try {
      const { providerRef } = await this.d.notifier.send(msg);
      return this.d.db.notification.create({ data: { ...base, status: 'SENT', providerRef } });
    } catch (e) {
      return this.d.db.notification.create({ data: { ...base, status: 'FAILED', error: (e as Error).message } });
    }
  }

  async receiptFor(txnId: string) {
    const t = await this.d.db.transaction.findUnique({
      where: { id: txnId },
      include: { merchant: { select: { tradeName: true, city: true, mid: true } }, terminal: { select: { tid: true } } },
    });
    if (!t) throw notFound('Transaction');
    return { txn: t, receipt: buildReceipt(t, t.merchant, t.terminal, this.signer) };
  }

  async sendReceipt(txnId: string, scope: { merchantId: string }, req: SendReceiptRequest) {
    const { txn, receipt } = await this.receiptFor(txnId);
    if (txn.merchantId !== scope.merchantId) throw notFound('Transaction');
    if (txn.state === 'INITIATED') throw unprocessable('NOT_FINAL', 'Receipt is available once the transaction completes');
    const body = receiptText(receipt, req.locale);
    const n = await this.dispatch(
      {
        channel: req.channel,
        to: req.to,
        template: `RECEIPT_${txn.type}`,
        subject: req.channel === 'EMAIL' ? `${receipt.merchantName} receipt ${receipt.receiptNo}` : undefined,
        body,
      },
      { transactionId: txn.id, merchantId: txn.merchantId },
    );
    return { notificationId: n.id, status: n.status, channel: n.channel, recipient: n.recipientMasked };
  }

  /** For the Android WhatsApp share intent (client-side share, no server dispatch). */
  async receiptShareText(txnId: string, scope: { merchantId: string }, locale: 'en' | 'bn') {
    const { txn, receipt } = await this.receiptFor(txnId);
    if (txn.merchantId !== scope.merchantId) throw notFound('Transaction');
    return { receipt, text: receiptText(receipt, locale) };
  }
}
