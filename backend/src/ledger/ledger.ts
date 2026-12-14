import type { JournalKind, LedgerDirection } from '@prisma/client';
import { fromDbBigInt, type Poisha } from '@northpay/shared-types';
import type { Db, Tx } from '../db.js';
import { merchantPayableCode, SYSTEM_ACCOUNTS, type SystemAccountCode } from './accounts.js';

export interface PostingLine {
  account: SystemAccountCode | `MERCHANT_PAYABLE:${string}`;
  direction: LedgerDirection;
  amount: number;
}

export interface JournalInput {
  kind: JournalKind;
  /** Business-event key, e.g. "capture:<txnId>". Posting the same key twice is a no-op. */
  idempotencyKey: string;
  description: string;
  transactionId?: string;
  settlementId?: string;
  lines: PostingLine[];
}

export class LedgerImbalanceError extends Error {}

/**
 * Double-entry posting. Balance is checked here (fast fail with a clear error) AND by the deferred
 * DB constraint trigger at commit (defence in depth). Zero-amount lines (e.g. 0% QR MDR) are dropped.
 */
export async function postJournal(tx: Tx, j: JournalInput): Promise<{ journalId: string; created: boolean }> {
  const lines = j.lines.filter((l) => l.amount !== 0);
  for (const l of lines) {
    if (!Number.isSafeInteger(l.amount) || l.amount < 0) throw new LedgerImbalanceError(`Invalid line amount ${l.amount}`);
  }
  const dr = lines.filter((l) => l.direction === 'DEBIT').reduce((s, l) => s + l.amount, 0);
  const cr = lines.filter((l) => l.direction === 'CREDIT').reduce((s, l) => s + l.amount, 0);
  if (dr !== cr || lines.length < 2) throw new LedgerImbalanceError(`Journal ${j.idempotencyKey} unbalanced: Dr ${dr} != Cr ${cr}`);

  const existing = await tx.journal.findUnique({ where: { idempotencyKey: j.idempotencyKey }, select: { id: true } });
  if (existing) return { journalId: existing.id, created: false };

  const codes = [...new Set(lines.map((l) => l.account))];
  const accounts = await tx.ledgerAccount.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } });
  const idByCode = new Map(accounts.map((a) => [a.code, a.id]));
  for (const c of codes) if (!idByCode.has(c)) throw new Error(`Ledger account ${c} does not exist`);

  const journal = await tx.journal.create({
    data: {
      kind: j.kind,
      idempotencyKey: j.idempotencyKey,
      description: j.description,
      transactionId: j.transactionId,
      settlementId: j.settlementId,
      entries: {
        create: lines.map((l) => ({ accountId: idByCode.get(l.account)!, direction: l.direction, amountPoisha: BigInt(l.amount) })),
      },
    },
  });
  return { journalId: journal.id, created: true };
}

/** Lines of an existing journal with directions swapped (for voids / corrections). */
export async function reversalLines(tx: Tx, journalKey: string): Promise<PostingLine[]> {
  const j = await tx.journal.findUniqueOrThrow({
    where: { idempotencyKey: journalKey },
    include: { entries: { include: { account: { select: { code: true } } } } },
  });
  return j.entries.map((e) => ({
    account: e.account.code as PostingLine['account'],
    direction: e.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
    amount: fromDbBigInt(e.amountPoisha),
  }));
}

export async function ensureMerchantPayable(tx: Tx | Db, merchant: { id: string; mid: string; tradeName: string }) {
  const code = merchantPayableCode(merchant.mid);
  await tx.ledgerAccount.upsert({
    where: { code },
    update: {},
    create: { code, name: `Payable to ${merchant.tradeName}`, type: 'LIABILITY', merchantId: merchant.id },
  });
}

export async function ensureSystemAccounts(db: Db) {
  for (const [code, def] of Object.entries(SYSTEM_ACCOUNTS)) {
    await db.ledgerAccount.upsert({ where: { code }, update: {}, create: { code, name: def.name, type: def.type } });
  }
}

/**
 * Balance in the account's natural direction: debit-normal for ASSET/EXPENSE, credit-normal otherwise.
 * e.g. MERCHANT_PAYABLE (liability) balance = credits - debits = amount owed to the merchant.
 */
export async function accountBalance(db: Db | Tx, code: string): Promise<Poisha> {
  const acct = await db.ledgerAccount.findUniqueOrThrow({ where: { code } });
  const rows = await db.ledgerEntry.groupBy({ by: ['direction'], where: { accountId: acct.id }, _sum: { amountPoisha: true } });
  const sum = (d: LedgerDirection) => rows.find((r) => r.direction === d)?._sum.amountPoisha ?? 0n;
  const debitNormal = acct.type === 'ASSET' || acct.type === 'EXPENSE';
  return fromDbBigInt(debitNormal ? sum('DEBIT') - sum('CREDIT') : sum('CREDIT') - sum('DEBIT'));
}

export async function trialBalance(db: Db): Promise<{ debits: Poisha; credits: Poisha; balanced: boolean }> {
  const rows = await db.ledgerEntry.groupBy({ by: ['direction'], _sum: { amountPoisha: true } });
  const d = rows.find((r) => r.direction === 'DEBIT')?._sum.amountPoisha ?? 0n;
  const c = rows.find((r) => r.direction === 'CREDIT')?._sum.amountPoisha ?? 0n;
  return { debits: fromDbBigInt(d), credits: fromDbBigInt(c), balanced: d === c };
}
