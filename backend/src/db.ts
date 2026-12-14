import { Prisma, PrismaClient } from '@prisma/client';

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

export function createPrisma(url?: string): PrismaClient {
  return new PrismaClient(url ? { datasourceUrl: url } : undefined);
}

export const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

/** Encrypted columns never leave the service layer. */
export const MERCHANT_SAFE_OMIT = { ownerNidEncrypted: true } as const;
export const SETTLEMENT_ACCOUNT_SAFE_OMIT = { accountNumberEncrypted: true } as const;
