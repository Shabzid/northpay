import type { Transaction } from '@prisma/client';
import type { z } from 'zod';

export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => schema.parse(data);

/** Public shape of a transaction: no request hash, no PAN token. */
export function txnDto(t: Transaction) {
  const { requestHash: _h, panToken: _p, ...rest } = t;
  return rest;
}
